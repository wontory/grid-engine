import type { ColumnId, EngineColumn, IndexKind } from '../types';
import { createKeyAccessor, rootField } from '../utils/path';
import { stableSignature } from '../utils/signature';
import type { RowRecord } from './record';

export interface CompiledColumn<TData> {
  readonly id: ColumnId;
  readonly def: EngineColumn<TData>;
  readonly read: (data: TData) => unknown;
  /** Top-level fields the value depends on, or `null` when unknown. */
  readonly deps: ReadonlySet<string> | null;
  /** True for plain `accessorKey` columns: cheap to read, serializable for workers. */
  readonly keyed: boolean;
  readonly indexes: ReadonlySet<IndexKind>;
  readonly implicit: boolean;
  /** Increments when the column's values, or the results computed from them, may have changed. */
  version: number;
}

function sameAccessor<TData>(a: EngineColumn<TData>, b: EngineColumn<TData>): boolean {
  return (
    a.accessorKey === b.accessorKey &&
    a.accessorFn === b.accessorFn &&
    String(a.dependsOn ?? '') === String(b.dependsOn ?? '')
  );
}

/** Whether both definitions sort, filter and aggregate alike. Functions compare by identity. */
function sameProcessing<TData>(a: EngineColumn<TData>, b: EngineColumn<TData>): boolean {
  const signature = (def: EngineColumn<TData>) =>
    stableSignature([
      def.sortingFn,
      def.workerSort,
      def.sortUndefined,
      def.filterFn,
      def.aggregationFn,
      def.globalFilter,
    ]);
  return signature(a) === signature(b);
}

function compile<TData>(
  def: EngineColumn<TData>,
  version: number,
  implicit: boolean,
): CompiledColumn<TData> {
  let read: (data: TData) => unknown;
  let deps: Set<string> | null;
  let keyed = false;
  if (def.accessorFn) {
    read = def.accessorFn;
    deps = def.dependsOn ? new Set(def.dependsOn) : null;
  } else {
    const key = def.accessorKey ?? def.id;
    read = createKeyAccessor(key);
    deps = new Set([rootField(key)]);
    keyed = true;
  }
  const indexKinds =
    def.index === undefined ? [] : typeof def.index === 'string' ? [def.index] : def.index;
  return { id: def.id, def, read, deps, keyed, indexes: new Set(indexKinds), implicit, version };
}

/**
 * Engine-side column definitions plus per-column versions and a value cache for derived columns.
 *
 * Columns that are queried but never defined are created implicitly as `accessorKey: id`, so the
 * engine works without any column setup.
 */
export class ColumnRegistry<TData> {
  private readonly byId = new Map<ColumnId, CompiledColumn<TData>>();
  private ordered: CompiledColumn<TData>[] = [];
  /** Derived values keyed by row data object. A new object (an update) naturally misses. */
  private valueCache = new WeakMap<object, Map<ColumnId, unknown>>();
  /** Increments when the set of definitions changes. */
  definitionVersion = 0;
  private versionCounter = 1;

  constructor(defs: readonly EngineColumn<TData>[] = []) {
    this.define(defs);
  }

  /**
   * Replaces the definitions. Returns the ids whose values or results may have changed (added,
   * removed, or read, sorted, filtered or aggregated differently), so dependent caches can be
   * invalidated.
   */
  define(defs: readonly EngineColumn<TData>[]): Set<ColumnId> {
    const changed = new Set<ColumnId>();
    const next = new Map<ColumnId, CompiledColumn<TData>>();
    const ordered: CompiledColumn<TData>[] = [];
    for (const def of defs) {
      if (next.has(def.id)) continue;
      const previous = this.byId.get(def.id);
      let compiled: CompiledColumn<TData>;
      if (
        previous &&
        !previous.implicit &&
        sameAccessor(previous.def, def) &&
        sameProcessing(previous.def, def)
      ) {
        compiled = { ...compile(def, previous.version, false) };
      } else {
        compiled = compile(def, this.nextVersion(), false);
        changed.add(def.id);
      }
      next.set(def.id, compiled);
      ordered.push(compiled);
    }
    for (const [id, previous] of this.byId) {
      if (next.has(id)) continue;
      if (previous.implicit) next.set(id, previous);
      else changed.add(id);
    }
    this.byId.clear();
    for (const [id, column] of next) this.byId.set(id, column);
    this.ordered = ordered;
    if (changed.size > 0) this.valueCache = new WeakMap();
    this.definitionVersion += 1;
    return changed;
  }

  /** Explicitly defined columns, in definition order. */
  list(): readonly CompiledColumn<TData>[] {
    return this.ordered;
  }

  has(id: ColumnId): boolean {
    return this.byId.has(id);
  }

  get(id: ColumnId): CompiledColumn<TData> {
    let column = this.byId.get(id);
    if (!column) {
      column = compile({ id, accessorKey: id }, this.nextVersion(), true);
      this.byId.set(id, column);
    }
    return column;
  }

  /**
   * Internal column that reads nothing and depends on `fields`, so a stage can depend on fields
   * besides its columns. Kept across `define` like implicit columns.
   */
  fieldsColumn(fields: readonly string[]): CompiledColumn<TData> {
    const id = `\u0000fields:${[...fields].sort().join(',')}`;
    let column = this.byId.get(id);
    if (!column) {
      column = compile(
        { id, accessorFn: readNothing, dependsOn: fields },
        this.nextVersion(),
        true,
      );
      this.byId.set(id, column);
    }
    return column;
  }

  /** Reads a cell value. Derived (function) columns are memoized per row object. */
  getValue(record: RowRecord<TData>, columnId: ColumnId): unknown {
    const column = this.get(columnId);
    return this.readValue(column, record.data);
  }

  readValue(column: CompiledColumn<TData>, data: TData): unknown {
    if (column.keyed || data === null || typeof data !== 'object') return column.read(data);
    let values = this.valueCache.get(data);
    if (!values) {
      values = new Map();
      this.valueCache.set(data, values);
    } else if (values.has(column.id)) {
      return values.get(column.id);
    }
    const value = column.read(data);
    values.set(column.id, value);
    return value;
  }

  /** Columns whose value may depend on any of `fields` (`null` = unknown fields = every column). */
  affectedBy(fields: ReadonlySet<string> | null): CompiledColumn<TData>[] {
    const out: CompiledColumn<TData>[] = [];
    for (const column of this.byId.values()) {
      if (dependsOnAny(column, fields)) out.push(column);
    }
    return out;
  }

  /** Bumps the version of every column affected by `fields`. */
  bump(fields: ReadonlySet<string> | null): void {
    for (const column of this.byId.values()) {
      if (dependsOnAny(column, fields)) column.version = this.nextVersion();
    }
  }

  bumpAll(): void {
    for (const column of this.byId.values()) column.version = this.nextVersion();
  }

  versionOf(id: ColumnId): number {
    return this.get(id).version;
  }

  private nextVersion(): number {
    this.versionCounter += 1;
    return this.versionCounter;
  }
}

function readNothing(): undefined {
  return undefined;
}

export function dependsOnAny<TData>(
  column: CompiledColumn<TData>,
  fields: ReadonlySet<string> | null,
): boolean {
  if (fields === null || column.deps === null) return true;
  for (const field of column.deps) if (fields.has(field)) return true;
  return false;
}
