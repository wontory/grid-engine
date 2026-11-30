/** Stable identity of a row, independent from its position in any array. */
export type RowId = string | number;

/** Identity of a column. */
export type ColumnId = string;

/** Index structures the engine can maintain for a column. */
export type IndexKind = "hash" | "sorted" | "block";

export type BuiltInSortingFn = "auto" | "basic" | "text" | "alphanumeric" | "datetime";

export type SortingFn = BuiltInSortingFn | ((a: unknown, b: unknown) => number);

export type BuiltInAggregationFn =
  | "sum"
  | "min"
  | "max"
  | "extent"
  | "mean"
  | "median"
  | "count"
  | "unique"
  | "uniqueCount"
  | "first"
  | "last";

export interface CustomAggregationFn {
  /** Stable key used for cache identity. */
  key: string;
  aggregate: (values: unknown[]) => unknown;
}

export type AggregationFn = BuiltInAggregationFn | CustomAggregationFn;

export type FilterOperator =
  | "equals"
  | "notEquals"
  | "contains"
  | "notContains"
  | "startsWith"
  | "endsWith"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "in"
  | "notIn"
  | "isEmpty"
  | "isNotEmpty"
  | "arrIncludes";

/**
 * Engine-side column definition.
 *
 * Column definitions for rendering stay in the table library. The engine only needs to know how to
 * read a value, which fields that value depends on, and which indexes are worth maintaining.
 */
export interface EngineColumn<TData = unknown> {
  id: ColumnId;
  /** Property key (dot-separated paths are supported) used to read the value. */
  accessorKey?: string;
  /** Derived value. Prefer `accessorKey` when possible: it enables precise invalidation and worker execution. */
  accessorFn?: (row: TData) => unknown;
  /**
   * Top-level fields read by `accessorFn`. Without it, every update of the row is treated as a
   * change of this column.
   */
  dependsOn?: readonly string[];
  index?: IndexKind | readonly IndexKind[];
  sortingFn?: SortingFn;
  /** Where `null`/`undefined` go when sorting. Defaults to `"last"`. */
  sortUndefined?: "first" | "last";
  /** Custom predicate used when a filter for this column has no operator. */
  filterFn?: (value: unknown, filterValue: unknown, row: TData) => boolean;
  aggregationFn?: AggregationFn;
  /** Include this column in the global filter. Defaults to `true` for columns with an accessor. */
  globalFilter?: boolean;
  size?: number;
  minSize?: number;
  maxSize?: number;
  meta?: Readonly<Record<string, unknown>>;
}

export interface ColumnFilter {
  columnId: ColumnId;
  operator?: FilterOperator;
  value?: unknown;
  caseSensitive?: boolean;
}

export interface CustomFilter<TData = unknown> {
  /** Stable key used for cache identity. Change it when the predicate semantics change. */
  key: string;
  predicate: (row: TData) => boolean;
  /** Columns read by the predicate. Without it, any update invalidates the filter result. */
  dependsOn?: readonly ColumnId[];
}

export interface GlobalFilter {
  value: string;
  columns?: readonly ColumnId[];
  caseSensitive?: boolean;
}

export interface SortRule {
  columnId: ColumnId;
  desc?: boolean;
}

export interface PaginationQuery {
  pageIndex: number;
  pageSize: number;
}

/** Same shape as TanStack Table's `ExpandedState`. */
export type ExpandedState = true | Readonly<Record<string, boolean>>;

export type ExecutionLocation = "auto" | "main" | "worker";

export type RemoteStage = "filtering" | "globalFilter" | "sorting" | "pagination" | "aggregation";

export interface EngineQuery<TData = unknown> {
  filters?: readonly ColumnFilter[];
  customFilters?: readonly CustomFilter<TData>[];
  globalFilter?: string | GlobalFilter;
  sorting?: readonly SortRule[];
  grouping?: readonly ColumnId[];
  /** Overrides each column's `aggregationFn` for this query. */
  aggregations?: Readonly<Record<ColumnId, AggregationFn>>;
  expanded?: ExpandedState;
  /** Emit a detail row after every expanded data row. */
  includeDetailRows?: boolean;
  pagination?: PaginationQuery;
  /** Columns the consumer needs. Used for remote requests and worker replicas. */
  projection?: readonly ColumnId[];
  /** How filters behave on tree data. Defaults to `"includeAncestors"`. */
  treeFilterMode?: "includeAncestors" | "matchedOnly";
  execution?: {
    location?: ExecutionLocation;
    /** Force stages to run remotely (`true`) or locally (`false`). Defaults to the data source capabilities. */
    remote?: Partial<Record<RemoteStage, boolean>>;
  };
}

/** Plain-data view of a query, sent to data sources. Functions are stripped. */
export interface RemoteQuery {
  filters: ColumnFilter[];
  globalFilter: GlobalFilter | undefined;
  sorting: SortRule[];
  grouping: ColumnId[];
  pagination: PaginationQuery | undefined;
  projection: ColumnId[] | undefined;
}

export type RowKind = "data" | "group" | "detail" | "placeholder";

export interface RowView<TData = unknown> {
  readonly id: RowId;
  /** Position in the current (paginated) result, or `-1` when the row is not visible. */
  readonly index: number;
  readonly kind: RowKind;
  readonly depth: number;
  readonly parentId: RowId | null;
  /** Original data for data rows. */
  readonly data: TData | undefined;
  /** Row version: changes whenever the row data changes. */
  readonly version: number;
  readonly groupingColumnId: ColumnId | undefined;
  readonly groupingValue: unknown;
  readonly leafCount: number;
  readonly leafIds: readonly RowId[];
  readonly aggregates: Readonly<Record<ColumnId, unknown>> | undefined;
  readonly canExpand: boolean;
  readonly isExpanded: boolean;
  getValue(columnId: ColumnId): unknown;
}

export interface ColumnView<TData = unknown> {
  readonly id: ColumnId;
  /** Position among visible columns (left pinned, center, right pinned). */
  readonly index: number;
  /** Position inside its pinning region. */
  readonly regionIndex: number;
  readonly pinned: "left" | "right" | false;
  readonly size: number;
  /** Offset from the start of its pinning region. */
  readonly start: number;
  readonly column: EngineColumn<TData>;
}

export interface ColumnLayout {
  order?: readonly ColumnId[];
  visibility?: Readonly<Record<ColumnId, boolean>>;
  pinning?: { left?: readonly ColumnId[]; right?: readonly ColumnId[] };
  sizing?: Readonly<Record<ColumnId, number>>;
}

export type LoadStatus = "idle" | "loading" | "success" | "error";

export interface LoadState<TValue = unknown> {
  readonly status: LoadStatus;
  readonly data: TValue | undefined;
  readonly error: unknown;
  readonly attempts: number;
  readonly updatedAt: number;
}

export interface QueryState {
  readonly status: "idle" | "running" | "error";
  readonly requestId: string | undefined;
  readonly location: "main" | "worker" | "remote" | undefined;
  readonly error: unknown;
}

export interface EngineVersion {
  /** Increments on every committed data change. */
  readonly data: number;
  /** Increments when rows are inserted, deleted or reordered. */
  readonly structure: number;
  /** Increments whenever the visible result changes. */
  readonly result: number;
  /** Increments when column definitions or layout change. */
  readonly columns: number;
}

export type ChangeReason = "data" | "query" | "columns" | "loading" | "remote";

export interface ChangeEvent {
  readonly reasons: ReadonlySet<ChangeReason>;
  readonly version: EngineVersion;
}
