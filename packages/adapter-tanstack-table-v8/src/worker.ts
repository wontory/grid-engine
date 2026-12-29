import { GridEngineError } from '@grid-engine/core';
import { startWorkerRuntime } from '@grid-engine/core/worker';
import type {
  WorkerComparator,
  WorkerExtension,
  WorkerRows,
  WorkerScopeLike,
} from '@grid-engine/core/worker';
import { filterFns as builtInFilterFns } from '@tanstack/table-core';

import { columnIdOf, leafColumns } from './columns';
import type { ColumnDefLike } from './columns';
import { createEngineRow, createEngineRowSource } from './engine-row';
import type { EngineRow, EngineRowSource } from './engine-row';
import { isFilterFnLike, isSortFnLike } from './fns';
import type { FilterFnLike, SortFnLike } from './fns';

export { getEngineContext } from './engine-row';
export type { EngineRow } from './engine-row';

/**
 * The table pieces the worker needs to run registered functions. Import them from the module the
 * app's table uses as well, so both sides run the same code.
 */
export interface TableWorkerOptions<TData> {
  /** The table's column definitions (accessors are read in the worker). */
  columns: readonly ColumnDefLike<TData>[];
  /** The registered filter functions (`filterFns`), global filter function included. */
  filterFns?: Readonly<Record<string, unknown>>;
  /** The registered sort functions (`sortingFns`). */
  sortingFns?: Readonly<Record<string, unknown>>;
  /** The table option `globalFilterFn`, as a registered name. */
  globalFilterFn?: string;
  /**
   * Row id from the replicated fields. Defaults to the storage slot. Functions that read `row.id`
   * need it (and the id field among the fields they read).
   */
  getRowId?: (row: Record<string, unknown>) => string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function fieldOf(spec: unknown, key: string): unknown {
  return isRecord(spec) ? spec[key] : undefined;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/**
 * Worker runtime extension that runs a table's registered filter, sort and global filter
 * functions on engine rows rebuilt from the replicated fields.
 */
export function createTableWorkerExtension<TData>(
  options: TableWorkerOptions<TData>,
): WorkerExtension {
  const defs = new Map<string, ColumnDefLike<TData>>();
  for (const def of leafColumns(options.columns)) {
    const id = columnIdOf(def);
    if (id !== undefined) defs.set(id, def);
  }
  const source: EngineRowSource<TData> = createEngineRowSource(defs);
  const rowsByRecord = new WeakMap<object, EngineRow<TData>>();

  const rowAt = (rows: WorkerRows, slot: number): EngineRow<TData> => {
    const record = rows.record(slot);
    let row = rowsByRecord.get(record);
    if (row === undefined) {
      if (!isRowData<TData>(record))
        throw new GridEngineError('WORKER', 'A row in the worker must be an object.');
      const id = options.getRowId ? options.getRowId(record) : String(slot);
      row = createEngineRow<TData>(id, slot, record, source);
      rowsByRecord.set(record, row);
    }
    return row;
  };

  const filterFn = (name: unknown): FilterFnLike => {
    const fn = registered(options.filterFns, name) ?? registered(builtInFilterFns, name);
    if (!isFilterFnLike(fn))
      throw new GridEngineError(
        'WORKER',
        `filterFn '${String(name)}' is not registered in the worker.`,
      );
    return fn;
  };

  return {
    setContext: (context) => {
      source.context = context;
    },
    filter: (spec, rows) => {
      const value = fieldOf(spec, 'value');
      if (fieldOf(spec, 'kind') === 'global') {
        const fn = filterFn(options.globalFilterFn);
        const resolved = fn.resolveFilterValue?.(value) ?? value;
        const columns = stringList(fieldOf(spec, 'columns'));
        return (slot) => {
          const row = rowAt(rows, slot);
          for (const id of columns) if (fn(row, id, resolved, noop)) return true;
          return false;
        };
      }
      const columnId = String(fieldOf(spec, 'columnId'));
      // The spec names the function; the worker's columns only provide accessors.
      const fn = filterFn(fieldOf(spec, 'name') ?? defs.get(columnId)?.filterFn);
      const resolved = fn.resolveFilterValue?.(value) ?? value;
      return (slot) => fn(rowAt(rows, slot), columnId, resolved, noop) !== false;
    },
    sort: (spec, rows, context): WorkerComparator => {
      const columnId = String(fieldOf(spec, 'columnId'));
      const fn: unknown = registered(
        options.sortingFns,
        fieldOf(spec, 'name') ?? defs.get(columnId)?.sortingFn,
      );
      if (!isSortFnLike(fn))
        throw new GridEngineError(
          'WORKER',
          `sortingFn for column '${columnId}' is not registered in the worker.`,
        );
      const sortFn: SortFnLike = fn;
      const nil = fieldOf(spec, 'nil') === true;
      return {
        key: (slot) => {
          const row = rowAt(rows, slot);
          if (!nil) return row;
          const value = row.getValue(columnId);
          return value === null || value === undefined ? value : row;
        },
        compare: (a, b) => sortFn(a, b, columnId, context),
        ...(sortFn.handlesDirection === true ? { handlesDirection: true } : {}),
      };
    },
  };
}

// The replicated fields stand in for the row data: accessors and registered functions may only
// read those fields (accessorKey roots or `meta.engine.dependsOn`).
function isRowData<TData>(
  _record: Record<string, unknown>,
): _record is Record<string, unknown> & TData {
  return true;
}

function noop(): void {}

function registered(
  registry: Readonly<Record<string, unknown>> | undefined,
  name: unknown,
): unknown {
  return typeof name === 'string' && registry ? registry[name] : undefined;
}

/**
 * Starts the engine worker runtime with a table extension. Call it in the worker entry, with the
 * same column definitions and registered functions as the app.
 */
export function startTableWorkerRuntime<TData>(
  options: TableWorkerOptions<TData> & { scope?: WorkerScopeLike },
): void {
  const { scope, ...table } = options;
  startWorkerRuntime({ ...(scope ? { scope } : {}), extension: createTableWorkerExtension(table) });
}
