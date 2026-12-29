import type { ChangeSet } from '../data/changes';
import { dependsOnAny } from '../data/columns';
import type { ColumnRegistry, CompiledColumn } from '../data/columns';
import type { RowRecord } from '../data/record';
import type { EngineContext } from '../engine/context';
import type { ColumnId, FilterOperator, RowId, WorkerFunctionSpec } from '../types';
import { lowerBound, without } from '../utils/search';
import type { NormalizedFilter, NormalizedQuery } from './normalize';
import { inferOperator, matchGlobal, matchPrepared, prepareFilter } from './operators';
import type { PreparedFilter } from './operators';

export const CHUNK_SIZE = 8192;

export interface FilterPart<TData> {
  readonly kind: 'column' | 'global' | 'custom';
  readonly label: string;
  /** Columns read by this part; `null` when unknown (custom filter without `dependsOn`). */
  readonly deps: readonly ColumnId[] | null;
  /** Can run inside the worker (plain accessor keys and built-in operators only). */
  readonly serializable: boolean;
  readonly columnId?: ColumnId;
  readonly operator?: FilterOperator;
  readonly prepared?: PreparedFilter;
  /** The filter this part was compiled from (column parts). */
  readonly source?: NormalizedFilter;
  /** Worker form of a custom part. */
  readonly worker?: WorkerFunctionSpec;
  test(record: RowRecord<TData>): boolean;
}

export interface CompiledFilter<TData> {
  readonly parts: readonly FilterPart<TData>[];
  readonly empty: boolean;
  /** Union of part dependencies; `null` when any part depends on everything. */
  readonly deps: ReadonlySet<ColumnId> | null;
  readonly serializable: boolean;
  test(record: RowRecord<TData>): boolean;
}

/** Global filter columns: explicit list, else defined columns, else every own property. */
function globalColumns<TData>(
  columns: ColumnRegistry<TData>,
  explicit: readonly ColumnId[] | undefined,
): CompiledColumn<TData>[] | null {
  if (explicit) return explicit.map((id) => columns.get(id));
  const defined = columns.list().filter((column) => column.def.globalFilter !== false);
  return defined.length > 0 ? defined : null;
}

/** Turns the filters of a query into parts that test records; a row must pass all of them. */
export function compileFilter<TData>(
  query: NormalizedQuery<TData>,
  columns: ColumnRegistry<TData>,
): CompiledFilter<TData> {
  const parts: FilterPart<TData>[] = [];

  for (const filter of query.filters) {
    const column = columns.get(filter.columnId);
    const customFn = filter.operator === undefined ? column.def.filterFn : undefined;
    if (customFn) {
      parts.push({
        kind: 'column',
        label: `${filter.columnId}:filterFn`,
        deps: customFilterDeps(column, columns),
        serializable: false,
        columnId: column.id,
        test: (record) =>
          customFn(columns.readValue(column, record.data), filter.value, record.data),
      });
      continue;
    }
    const operator = filter.operator ?? inferOperator(filter.value);
    const prepared = prepareFilter(operator, filter.value, filter.caseSensitive);
    parts.push({
      kind: 'column',
      label: `${filter.columnId}:${operator}`,
      deps: [column.id],
      serializable: column.keyed,
      columnId: column.id,
      operator,
      prepared,
      source: filter,
      test: (record) => matchPrepared(prepared, columns.readValue(column, record.data)),
    });
  }

  if (query.globalFilter) {
    const { value, caseSensitive = false } = query.globalFilter;
    const needle = caseSensitive ? value : value.toLowerCase();
    const targets = globalColumns(columns, query.globalFilter.columns);
    if (targets) {
      parts.push({
        kind: 'global',
        label: 'global',
        deps: targets.map((column) => column.id),
        serializable: targets.every((column) => column.keyed),
        test: (record) =>
          matchGlobal(
            targets.map((column) => columns.readValue(column, record.data)),
            needle,
            caseSensitive,
          ),
      });
    } else {
      parts.push({
        kind: 'global',
        label: 'global:*',
        deps: null,
        serializable: false,
        test: (record) => {
          const data = record.data;
          return matchGlobal(
            data !== null && typeof data === 'object' ? Object.values(data) : [data],
            needle,
            caseSensitive,
          );
        },
      });
    }
  }

  for (const custom of query.customFilters) {
    const part: FilterPart<TData> = {
      kind: 'custom',
      label: `custom:${custom.key}`,
      deps: custom.dependsOn ? [...custom.dependsOn] : null,
      serializable: custom.worker !== undefined,
      test: (record) => custom.predicate(record.data),
    };
    parts.push(custom.worker ? { ...part, worker: custom.worker } : part);
  }

  let deps: Set<ColumnId> | null = new Set();
  for (const part of parts) {
    if (part.deps === null) {
      deps = null;
      break;
    }
    for (const id of part.deps) deps.add(id);
  }

  const only = parts.length === 1 ? parts[0] : undefined;
  const test =
    parts.length === 0
      ? () => true
      : only !== undefined
        ? only.test
        : (record: RowRecord<TData>) => {
            for (let i = 0; i < parts.length; i++) {
              const part = parts[i];
              if (part !== undefined && !part.test(record)) return false;
            }
            return true;
          };

  return {
    parts,
    empty: parts.length === 0,
    deps,
    serializable: parts.every((part) => part.serializable),
    test,
  };
}

/**
 * A column `filterFn` receives the whole row, so it depends on every field unless the column
 * declares `dependsOn`: an accessorFn column through its own dependencies, an accessorKey column
 * through its key plus the declared fields.
 */
function customFilterDeps<TData>(
  column: CompiledColumn<TData>,
  columns: ColumnRegistry<TData>,
): ColumnId[] | null {
  const { dependsOn } = column.def;
  if (!column.keyed) return [column.id];
  if (dependsOn === undefined) return null;
  return dependsOn.length === 0 ? [column.id] : [column.id, columns.fieldsColumn(dependsOn).id];
}

/** True when an update of `fields` can change the filter outcome. */
export function filterTouched<TData>(
  filter: CompiledFilter<TData>,
  columns: ColumnRegistry<TData>,
  fields: ReadonlySet<string> | null,
): boolean {
  if (filter.empty) return false;
  if (filter.deps === null || fields === null) return true;
  for (const id of filter.deps) if (dependsOnAny(columns.get(id), fields)) return true;
  return false;
}

// ---------- access path planning ----------

export type AccessPath =
  | { type: 'scan' }
  | { type: 'hash'; columnId: ColumnId; estimate: number; candidates: () => RowId[] }
  | { type: 'sorted-range'; columnId: ColumnId; estimate: number; candidates: () => RowId[] }
  | { type: 'block'; columnId: ColumnId; estimate: number; candidates: () => RowId[] };

/** Picks the cheapest access path among the available indexes. Flat (non-tree) data only. */
export function planAccess<TData>(
  ctx: EngineContext<TData>,
  filter: CompiledFilter<TData>,
): AccessPath {
  const { store, indexes } = ctx;
  if (filter.empty || store.hasTree) return { type: 'scan' };
  const total = store.size;
  let best: AccessPath = { type: 'scan' };
  // Index candidates must be put back in base order (k log k); a plain scan wins above ~1/8.
  let bestEstimate = total / 8;

  for (const part of filter.parts) {
    if (part.kind !== 'column' || !part.columnId || !part.operator || !part.prepared) continue;
    const { columnId, operator, prepared } = part;

    const hash = indexes.hash(columnId);
    if (hash && (operator === 'equals' || operator === 'in')) {
      const values = operator === 'in' && prepared.set ? [...prepared.set] : [prepared.value];
      let estimate = 0;
      for (const value of values) estimate += hash.lookup(value)?.size ?? 0;
      if (estimate < bestEstimate) {
        bestEstimate = estimate;
        best = {
          type: 'hash',
          columnId,
          estimate,
          candidates: () => {
            const out: RowId[] = [];
            for (const value of values) {
              const bucket = hash.lookup(value);
              if (bucket) for (const id of bucket) out.push(id);
            }
            return out;
          },
        };
      }
      continue;
    }

    const bounds = rangeBounds(operator, prepared);
    if (!bounds) continue;

    const sorted = indexes.sorted(columnId);
    if (sorted) {
      // Building the index is O(n log n) once; the range itself is O(log n).
      const ordered = sorted.ordered();
      if (sorted.numeric) {
        const ids = sorted.range(bounds.min, bounds.minInclusive, bounds.max, bounds.maxInclusive);
        if (ids.length < bestEstimate || ordered.length === 0) {
          bestEstimate = ids.length;
          best = { type: 'sorted-range', columnId, estimate: ids.length, candidates: () => ids };
        }
        continue;
      }
    }

    const block = indexes.block(columnId);
    if (block) {
      const ids = block.candidates(bounds.min, bounds.max, true);
      if (ids.length < bestEstimate) {
        bestEstimate = ids.length;
        best = { type: 'block', columnId, estimate: ids.length, candidates: () => ids };
      }
    }
  }
  return best;
}

function rangeBounds(
  operator: FilterOperator,
  prepared: PreparedFilter,
):
  | {
      min: number | undefined;
      minInclusive: boolean;
      max: number | undefined;
      maxInclusive: boolean;
    }
  | undefined {
  switch (operator) {
    case 'gt':
      return prepared.number === undefined
        ? undefined
        : { min: prepared.number, minInclusive: false, max: undefined, maxInclusive: true };
    case 'gte':
      return prepared.number === undefined
        ? undefined
        : { min: prepared.number, minInclusive: true, max: undefined, maxInclusive: true };
    case 'lt':
      return prepared.number === undefined
        ? undefined
        : { min: undefined, minInclusive: true, max: prepared.number, maxInclusive: false };
    case 'lte':
      return prepared.number === undefined
        ? undefined
        : { min: undefined, minInclusive: true, max: prepared.number, maxInclusive: true };
    case 'between':
      return { min: prepared.min, minInclusive: true, max: prepared.max, maxInclusive: true };
    default:
      return undefined;
  }
}

/** Access path as shown in metrics and `explain`, e.g. `hash(status)~120` (estimated rows). */
export function describePath(path: AccessPath): string {
  return path.type === 'scan' ? 'scan' : `${path.type}(${path.columnId})~${path.estimate}`;
}

// ---------- execution ----------

export interface FilterResult {
  /** Root row ids that pass (or have passing descendants), in base order. */
  readonly ids: readonly RowId[];
  /** Tree data: every visible row at any level. `null` when there is no filter or no tree. */
  readonly visible: ReadonlySet<RowId> | null;
}

/** Full filter evaluation. A generator so long scans can be time-sliced. */
export function* runFilter<TData>(
  ctx: EngineContext<TData>,
  query: NormalizedQuery<TData>,
  filter: CompiledFilter<TData>,
  path: AccessPath,
): Generator<void, FilterResult> {
  const { store } = ctx;
  if (filter.empty) return { ids: store.rootIds(), visible: null };

  if (store.hasTree) return yield* runTreeFilter(ctx, query, filter);

  if (path.type !== 'scan') {
    let candidates = path.candidates();
    if (path.type !== 'block') {
      // Candidates from hash/sorted indexes are not in base order.
      candidates = candidates.slice().sort((a, b) => store.position(a) - store.position(b));
    }
    const ids: RowId[] = [];
    let seen = 0;
    for (const id of candidates) {
      const record = store.get(id);
      if (record && filter.test(record)) ids.push(record.id);
      seen++;
      if (seen % CHUNK_SIZE === 0) yield;
    }
    return { ids, visible: null };
  }

  const ids: RowId[] = [];
  const slots = store.slotCount;
  const test = filter.test;
  for (let start = 0; start < slots; start += CHUNK_SIZE) {
    const end = Math.min(start + CHUNK_SIZE, slots);
    for (let slot = start; slot < end; slot++) {
      const record = store.recordAtSlot(slot);
      if (record !== undefined && test(record)) ids.push(record.id);
    }
    if (end < slots) yield;
  }
  return { ids, visible: null };
}

function* runTreeFilter<TData>(
  ctx: EngineContext<TData>,
  query: NormalizedQuery<TData>,
  filter: CompiledFilter<TData>,
): Generator<void, FilterResult> {
  const { store } = ctx;
  const matched = new Set<RowId>();
  let seen = 0;
  for (const id of store.allIds()) {
    const record = store.get(id);
    if (record && filter.test(record)) matched.add(record.id);
    seen++;
    if (seen % CHUNK_SIZE === 0) yield;
  }
  let visible: Set<RowId>;
  if (query.treeFilterMode === 'matchedOnly') {
    visible = matched;
  } else {
    // A row stays visible when it matches or any descendant matches: walk ancestors of matches.
    visible = new Set(matched);
    for (const id of matched) {
      let parent = store.get(id)?.parentId ?? null;
      while (parent !== null && !visible.has(parent)) {
        visible.add(parent);
        parent = store.get(parent)?.parentId ?? null;
      }
    }
  }
  const ids = store.rootIds().filter((id) => visible.has(id));
  return { ids, visible };
}

/**
 * Applies a change set to a previous flat filter result. Returns `undefined` when the change cannot
 * be applied incrementally (the caller falls back to a full run).
 */
export function patchFilter<TData>(
  ctx: EngineContext<TData>,
  filter: CompiledFilter<TData>,
  previous: FilterResult,
  changes: ChangeSet<TData>,
): FilterResult | undefined {
  const { store, columns } = ctx;
  if (changes.reset || changes.reordered) return undefined;
  if (store.hasTree && !filter.empty) return undefined;

  const remove = new Set<RowId>();
  const candidates: RowId[] = [];
  for (const id of changes.deleted.keys()) remove.add(id);
  for (const id of changes.inserted) {
    remove.add(id);
    candidates.push(id);
  }
  if (!filter.empty) {
    for (const [id, update] of changes.updated) {
      if (!filterTouched(filter, columns, update.fields)) continue;
      remove.add(id);
      candidates.push(id);
    }
  }
  if (remove.size === 0 && candidates.length === 0) return previous;

  let ids = remove.size > 0 ? without(previous.ids, (id) => remove.has(id)) : previous.ids.slice();
  const passing: RowId[] = [];
  for (const id of candidates) {
    const record = store.get(id);
    if (!record || record.parentId !== null) continue;
    if (filter.test(record)) passing.push(id);
  }
  if (passing.length > 0) {
    passing.sort((a, b) => store.position(a) - store.position(b));
    ids = mergeByPosition(ids, passing, (id) => store.position(id));
  }
  return { ids, visible: null };
}

function mergeByPosition(
  target: RowId[],
  items: RowId[],
  position: (id: RowId) => number,
): RowId[] {
  if (items.length <= 32) {
    for (const item of items) {
      const itemPosition = position(item);
      const at = lowerBound(0, target.length, (index) => {
        const id = target[index];
        return id !== undefined && position(id) > itemPosition;
      });
      target.splice(at, 0, item);
    }
    return target;
  }
  const out: RowId[] = [];
  let i = 0;
  let j = 0;
  for (;;) {
    const a = target[i];
    const b = items[j];
    if (a !== undefined && (b === undefined || position(a) < position(b))) {
      out.push(a);
      i++;
    } else if (b !== undefined) {
      out.push(b);
      j++;
    } else {
      break;
    }
  }
  return out;
}

/** Narrowing: the new filter is the old one plus more parts, so only the old matches need checking. */
export function isNarrowing<TData>(
  previous: NormalizedQuery<TData>,
  next: NormalizedQuery<TData>,
  columns: ColumnRegistry<TData>,
): boolean {
  if (previous.treeFilterMode !== next.treeFilterMode) return false;
  // Custom functions read the context, so another one can let other rows pass.
  if (previous.context?.key !== next.context?.key) return false;
  if (previous.globalFilter && !next.globalFilter) return false;
  if (previous.globalFilter && next.globalFilter) {
    const a = previous.globalFilter;
    const b = next.globalFilter;
    if (
      String(a.columns ?? '') !== String(b.columns ?? '') ||
      (a.caseSensitive ?? false) !== (b.caseSensitive ?? false)
    )
      return false;
    const needleA = a.caseSensitive ? a.value : a.value.toLowerCase();
    const needleB = b.caseSensitive ? b.value : b.value.toLowerCase();
    if (!needleB.includes(needleA)) return false;
  }
  const nextFilters = new Set(next.filters.map((filter) => JSON.stringify(filter)));
  for (const filter of previous.filters) {
    if (nextFilters.has(JSON.stringify(filter))) continue;
    // A column's own `filterFn` may let any row pass for another value.
    if (filter.operator === undefined && columns.get(filter.columnId).def.filterFn) return false;
    // "contains abc" → "contains abcd" narrows as well.
    const replacement = next.filters.find(
      (candidate) =>
        candidate.columnId === filter.columnId &&
        candidate.operator === filter.operator &&
        candidate.caseSensitive === filter.caseSensitive,
    );
    const operator = filter.operator ?? inferOperator(filter.value);
    if (
      !replacement ||
      operator !== 'contains' ||
      typeof filter.value !== 'string' ||
      typeof replacement.value !== 'string' ||
      !(filter.caseSensitive ? replacement.value : replacement.value.toLowerCase()).includes(
        filter.caseSensitive ? filter.value : filter.value.toLowerCase(),
      )
    )
      return false;
  }
  const nextCustom = new Set(next.customFilters);
  for (const custom of previous.customFilters) if (!nextCustom.has(custom)) return false;
  return true;
}

/** Re-filters a previous (wider) result with the new filter. */
export function narrowFilter<TData>(
  ctx: EngineContext<TData>,
  filter: CompiledFilter<TData>,
  previous: FilterResult,
): FilterResult {
  const ids: RowId[] = [];
  for (const id of previous.ids) {
    const record = ctx.store.get(id);
    if (record && filter.test(record)) ids.push(id);
  }
  return { ids, visible: null };
}
