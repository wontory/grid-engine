import type {
  AggregationFn,
  BuiltInAggregationFn,
  BuiltInSortingFn,
  EngineColumn,
  FilterOperator,
  GridEngine,
  IndexKind,
} from '@grid-engine/core';
import type { CellData, RowData, TableFeatures } from '@tanstack/table-core';

import { engineViewOf, isEngineOriginal } from './markers';
import type { EngineRowData } from './markers';

/**
 * The column definition fields the adapter reads, for rows of type `TData`. TanStack v9 column
 * definitions satisfy it.
 */
export interface ColumnDefLike<TData> {
  id?: string;
  sortDescFirst?: boolean;
  accessorKey?: unknown;
  // Method syntax keeps the parameter bivariant, so definitions typed for a concrete row type
  // still match when `TData` cannot be inferred (e.g. `withEngineAccessors(columns)`).
  accessorFn?(originalRow: TData, index: number): unknown;
  getUniqueValues?(originalRow: TData, index: number): readonly unknown[];
  header?: unknown;
  columns?: readonly ColumnDefLike<TData>[];
  sortFn?: unknown;
  sortUndefined?: unknown;
  invertSorting?: boolean;
  filterFn?: unknown;
  aggregationFn?: unknown;
  enableGlobalFilter?: boolean;
  enableSorting?: boolean;
  size?: number;
  minSize?: number;
  maxSize?: number;
  meta?: unknown;
}

/** Engine options that can be set on a column through `meta.engine`. */
export interface EngineColumnMeta {
  index?: IndexKind | readonly IndexKind[];
  /**
   * Top-level fields read by `accessorFn`, and the fields the column's filter and sort functions
   * read besides its value (`[]` for the value only). Without it, a function stage depends on the
   * whole row and runs on the main thread. The worker replicates these fields (plus an
   * accessorKey's own field).
   */
  dependsOn?: readonly string[];
  /** Engine aggregation, when the table's own aggregation feature is not registered. */
  aggregationFn?: AggregationFn;
  /** Operator for this column's filter state, when `filterFn` is a custom function. */
  filterOperator?: FilterOperator;
}

declare module '@tanstack/table-core' {
  // Declaration merging: `columnDef.meta.engine` is typed for every table, no casts needed.
  interface ColumnMeta<
    in out TFeatures extends TableFeatures,
    in out TData extends RowData,
    TValue extends CellData = CellData,
  > {
    /** Engine options for this column: indexes, dependencies, aggregation, filter operator. */
    engine?: EngineColumnMeta;
  }
}

/** The table options the adapter reads. TanStack table options satisfy it. */
export interface TableOptionsLike<TData = unknown> {
  defaultColumn?: Partial<ColumnDefLike<TData>>;
  sortDescFirst?: boolean;
  enableFilters?: boolean;
  enableGlobalFilter?: boolean;
  enableSorting?: boolean;
}

/** Column id exactly as TanStack derives it. */
export function columnIdOf<TData>(def: ColumnDefLike<TData>): string | undefined {
  if (def.id !== undefined) return def.id;
  if (def.accessorKey !== undefined) return String(def.accessorKey).replaceAll('.', '_');
  return typeof def.header === 'string' ? def.header : undefined;
}

export function leafColumns<TData>(defs: readonly ColumnDefLike<TData>[]): ColumnDefLike<TData>[] {
  const out: ColumnDefLike<TData>[] = [];
  const visit = (list: readonly ColumnDefLike<TData>[]) => {
    for (const def of list) {
      if (def.columns && def.columns.length > 0) visit(def.columns);
      else out.push(def);
    }
  };
  visit(defs);
  return out;
}

/** Whether the column has an accessor (TanStack requires one to sort or search a column). */
export function hasAccessor<TData>(def: ColumnDefLike<TData>): boolean {
  return def.accessorKey !== undefined || def.accessorFn !== undefined;
}

/**
 * A leaf definition as TanStack resolves it: the table's `defaultColumn` under the definition as
 * written (before `withEngineAccessors`).
 */
export function resolveColumnDef<TData>(
  def: ColumnDefLike<TData>,
  defaultColumn?: Partial<ColumnDefLike<TData>>,
): ColumnDefLike<TData> {
  const source = sourceDefOf(def);
  return defaultColumn ? { ...defaultColumn, ...source } : source;
}

/** Leaf definitions as TanStack resolves them (see `resolveColumnDef`). */
export function resolvedLeafColumns<TData>(
  defs: readonly ColumnDefLike<TData>[],
  defaultColumn?: Partial<ColumnDefLike<TData>>,
): ColumnDefLike<TData>[] {
  return leafColumns(defs).map((def) => resolveColumnDef(def, defaultColumn));
}

export const SORTING_FNS: Record<string, BuiltInSortingFn> = {
  auto: 'auto',
  basic: 'basic',
  text: 'text',
  textCaseSensitive: 'basic',
  alphanumeric: 'alphanumeric',
  alphanumericCaseSensitive: 'alphanumeric',
  datetime: 'datetime',
};

const AGGREGATION_FNS: Record<string, BuiltInAggregationFn> = {
  sum: 'sum',
  min: 'min',
  max: 'max',
  extent: 'extent',
  mean: 'mean',
  median: 'median',
  unique: 'unique',
  uniqueCount: 'uniqueCount',
  count: 'count',
  first: 'first',
  last: 'last',
};

// Every field of `EngineColumnMeta` is optional, so any object is a (possibly empty) one.
function isEngineColumnMeta(value: unknown): value is EngineColumnMeta {
  return typeof value === 'object' && value !== null;
}

/** `meta.engine` of a column definition. */
export function engineMeta(meta: unknown): EngineColumnMeta | undefined {
  if (typeof meta !== 'object' || meta === null || !('engine' in meta)) return undefined;
  return isEngineColumnMeta(meta.engine) ? meta.engine : undefined;
}

/**
 * Engine nil placement for a TanStack `sortUndefined`. TanStack's default (`1`) places undefined
 * values like the highest values: last when ascending, first when descending.
 */
function engineSortUndefined(value: unknown): EngineColumn['sortUndefined'] {
  if (value === undefined || value === 1) return 'high';
  if (value === -1) return 'low';
  if (value === 'first' || value === 'last' || value === false) return value;
  return undefined;
}

export function rootField(key: string): string {
  return key.split('.')[0] ?? key;
}

/**
 * Engine column definitions derived from TanStack column definitions, with the table's
 * `defaultColumn` applied.
 */
export function toEngineColumns<TData>(
  defs: readonly ColumnDefLike<TData>[],
  table: TableOptionsLike<TData> = {},
): EngineColumn<TData>[] {
  const out: EngineColumn<TData>[] = [];
  for (const def of resolvedLeafColumns(defs, table.defaultColumn)) {
    const id = columnIdOf(def);
    if (id === undefined || !hasAccessor(def)) continue;
    const meta = engineMeta(def.meta);
    const column: EngineColumn<TData> = { id };
    const { accessorFn } = def;
    if (accessorFn) {
      column.accessorFn = (row) => accessorFn(row, -1);
      if (meta?.dependsOn) column.dependsOn = meta.dependsOn;
    } else {
      column.accessorKey = String(def.accessorKey);
    }
    if (meta?.index) column.index = meta.index;
    const sortingFn = typeof def.sortFn === 'string' ? SORTING_FNS[def.sortFn] : undefined;
    if (sortingFn) column.sortingFn = sortingFn;
    const sortUndefined = engineSortUndefined(def.sortUndefined);
    if (sortUndefined !== undefined && sortUndefined !== 'last')
      column.sortUndefined = sortUndefined;
    const aggregationFn =
      meta?.aggregationFn ??
      (typeof def.aggregationFn === 'string' ? AGGREGATION_FNS[def.aggregationFn] : undefined);
    if (aggregationFn) column.aggregationFn = aggregationFn;
    if (def.enableGlobalFilter === false) column.globalFilter = false;
    if (def.size !== undefined) column.size = def.size;
    if (def.minSize !== undefined) column.minSize = def.minSize;
    if (def.maxSize !== undefined) column.maxSize = def.maxSize;
    out.push(column);
  }
  return out;
}

/**
 * Wraps accessors so synthetic engine rows (groups) read their aggregated or grouping value through
 * the regular column accessor, while data rows use the original accessor unchanged.
 *
 * With `engine`, pass the table options (`defaultColumn`, `sortDescFirst`) so the defaults below
 * only fill what neither the column, `defaultColumn` nor the table sets:
 * - columns without a `filterFn` accept every row (the engine filters; TanStack would otherwise
 *   infer a filter function from the first row);
 * - columns without a first sort direction get the one TanStack would infer (first non-null value
 *   among the first 10 rows: strings sort ascending first, anything else descending). TanStack
 *   infers it by reading the filtered row model, which in engine mode would build a row object for
 *   every row in the result on each sort click.
 */
export function withEngineAccessors<TData, TDef extends ColumnDefLike<TData>>(
  defs: readonly TDef[],
  engine?: GridEngine<TData>,
  table: TableOptionsLike<TData> = {},
): TDef[] {
  return defs.map((def) => {
    if (def.columns) return { ...def, columns: withEngineAccessors(def.columns, engine, table) };
    const id = columnIdOf(def);
    if (id === undefined || !hasAccessor(def)) return def;
    const read: (row: TData, index: number) => unknown =
      def.accessorFn ?? readPath(String(def.accessorKey));
    const wrapped = { ...def };
    sourceDefs.set(wrapped, def);
    delete wrapped.accessorKey;
    wrapped.id = id;
    wrapped.accessorFn = (original: EngineRowData<TData>, index: number) =>
      isEngineOriginal(original) ? engineViewOf(original).getValue(id) : read(original, index);
    const resolved = resolveColumnDef(def, table.defaultColumn);
    if (engine && resolved.filterFn === undefined) wrapped.filterFn = acceptAll;
    // TanStack's order: the column's `sortDescFirst`, then the table's, then the inferred one.
    if (engine && resolved.sortDescFirst === undefined && table.sortDescFirst === undefined) {
      const sample = firstValue(engine, (row) => read(row, -1), 10);
      wrapped.sortDescFirst = typeof sample !== 'string';
    }
    return wrapped;
  });
}

const sourceDefs = new WeakMap<object, ColumnDefLike<never>>();

/** The definition `withEngineAccessors` wrapped, or the definition itself. */
export function sourceDefOf<TData>(def: ColumnDefLike<TData>): ColumnDefLike<TData> {
  return sourceDefs.get(def) ?? def;
}

/** Filter function `withEngineAccessors` gives columns without one; not a consumer filter. */
export function acceptAll(): boolean {
  return true;
}

function firstValue<TData>(
  engine: GridEngine<TData>,
  read: (row: TData) => unknown,
  limit: number,
): unknown {
  let checked = 0;
  for (const row of engine.data.getRootData()) {
    if (checked >= limit) break;
    checked++;
    const value = read(row);
    if (value !== null && value !== undefined) return value;
  }
  return undefined;
}

function readPath(key: string): (row: unknown) => unknown {
  const parts = key.split('.');
  return (row) => {
    let current: unknown = row;
    for (const part of parts) {
      if (current === null || current === undefined) return undefined;
      current = Reflect.get(Object(current), part);
    }
    return current;
  };
}
