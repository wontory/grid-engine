import type { GridEngine } from "@grid-engine/core";

import type { ColumnDefLike } from "./columns";
import { columnIdOf, leafColumns, sourceDefOf } from "./columns";
import type { EngineRow, EngineRowSource } from "./engine-row";
import { createEngineRow, createEngineRowSource } from "./engine-row";
import type { FilterFnLike, SortFnLike } from "./fns";
import { isFilterFnLike, isSortFnLike } from "./fns";

/**
 * What custom engine stages need from a table: engine rows for data objects and the filter and
 * sort functions resolved through the table's registries.
 */
export interface TableFunctions<TData> {
  /** The engine row of a data object: one per data object, reused across queries. */
  row(original: TData): EngineRow<TData>;
  /** The column definition as written. */
  def(columnId: string): ColumnDefLike<TData> | undefined;
  /** The column's filter function, when it is a function or a registered name. */
  filterFn(columnId: string): FilterFnLike | undefined;
  /** The column's sort function, when it is a function or a registered name. */
  sortFn(columnId: string): SortFnLike | undefined;
  /** The table's global filter function, when it is a function or a registered name. */
  globalFilterFn(): FilterFnLike | undefined;
  /** The table option `globalFilterFn` as given (a registered name or a function). */
  globalFilterOption(): unknown;
  /** Whether the global filter searches a column. */
  canGlobalFilter(columnId: string): boolean;
  /** The context functions read through `getEngineContext(row)`. */
  setContext(context: unknown): void;
  /** Whether the engine has a worker (main-thread fallbacks are reported in development). */
  readonly hasWorker: boolean;
}

/** Table-side lookups, read when a query is built (never per row). */
export interface TableFunctionResolver {
  /** Registered filter functions. */
  filterFns(): unknown;
  /** Registered sort functions. */
  sortingFns(): unknown;
  /** The table option `globalFilterFn`. */
  globalFilterFn(): unknown;
  /** Table-level switches: `enableGlobalFilter` and `enableFilters`. */
  globalFilterEnabled(): boolean;
  /** The consumer's own `getColumnCanGlobalFilter`, if any. */
  canGlobalFilter?(columnId: string): boolean;
}

function registered(registry: unknown, name: string): unknown {
  return typeof registry === "object" && registry !== null
    ? Reflect.get(registry, name)
    : undefined;
}

function resolve(option: unknown, registry: () => unknown): unknown {
  return typeof option === "string" ? registered(registry(), option) : option;
}

export function createTableFunctions<TData>(
  engine: GridEngine<TData>,
  columns: readonly ColumnDefLike<TData>[],
  resolver: TableFunctionResolver,
): TableFunctions<TData> {
  const defs = new Map<string, ColumnDefLike<TData>>();
  for (const def of leafColumns(columns)) {
    const id = columnIdOf(def);
    if (id !== undefined) defs.set(id, sourceDefOf(def));
  }
  const source: EngineRowSource<TData> = createEngineRowSource(defs);
  const rows = new WeakMap<object, EngineRow<TData>>();
  const create = (original: TData) => {
    const id = engine.getRowId(original);
    return createEngineRow(String(id), engine.data.getPosition(id), original, source);
  };
  return {
    row: (original) => {
      if (typeof original !== "object" || original === null) return create(original);
      let row = rows.get(original);
      if (row === undefined) {
        row = create(original);
        rows.set(original, row);
      }
      return row;
    },
    def: (columnId) => defs.get(columnId),
    filterFn: (columnId) => {
      const fn = resolve(defs.get(columnId)?.filterFn, resolver.filterFns);
      return isFilterFnLike(fn) ? fn : undefined;
    },
    sortFn: (columnId) => {
      const fn = resolve(defs.get(columnId)?.sortingFn, resolver.sortingFns);
      return isSortFnLike(fn) ? fn : undefined;
    },
    globalFilterFn: () => {
      const fn = resolve(resolver.globalFilterFn(), resolver.filterFns);
      return isFilterFnLike(fn) ? fn : undefined;
    },
    globalFilterOption: () => resolver.globalFilterFn(),
    canGlobalFilter: (columnId) => {
      const def = defs.get(columnId);
      if (!def || (def.accessorKey === undefined && def.accessorFn === undefined)) return false;
      return (
        def.enableGlobalFilter !== false &&
        resolver.globalFilterEnabled() &&
        (resolver.canGlobalFilter?.(columnId) ?? true)
      );
    },
    setContext: (context) => {
      source.context = context;
    },
    hasWorker: engine.execution.hasWorker,
  };
}
