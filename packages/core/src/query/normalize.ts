import type {
  AggregationFn,
  ColumnFilter,
  ColumnId,
  CustomFilter,
  EngineQuery,
  ExecutionLocation,
  ExpandedState,
  FilterOperator,
  GlobalFilter,
  PaginationQuery,
  RemoteQuery,
  RemoteStage,
  SortRule,
} from '../types';
import { stableSignature } from '../utils/signature';
import { inferOperator, isNoopFilter } from './operators';

export interface NormalizedFilter {
  readonly columnId: ColumnId;
  /** `undefined` means "use the column's `filterFn`, or infer from the value". */
  readonly operator: FilterOperator | undefined;
  readonly value: unknown;
  readonly caseSensitive: boolean;
}

export interface NormalizedQuery<TData> {
  readonly raw: EngineQuery<TData>;
  readonly filters: readonly NormalizedFilter[];
  readonly customFilters: readonly CustomFilter<TData>[];
  readonly globalFilter: GlobalFilter | undefined;
  readonly sorting: readonly SortRule[];
  readonly grouping: readonly ColumnId[];
  readonly aggregations: Readonly<Record<ColumnId, AggregationFn>>;
  readonly expanded: ExpandedState;
  readonly includeDetailRows: boolean;
  readonly pagination: PaginationQuery | undefined;
  readonly projection: readonly ColumnId[] | undefined;
  readonly treeFilterMode: 'includeAncestors' | 'matchedOnly';
  readonly context: { key: string; value: unknown } | undefined;
  readonly location: ExecutionLocation;
  readonly remoteOverrides: Readonly<Partial<Record<RemoteStage, boolean>>>;
  readonly hasFilter: boolean;
  /** Identity of the filter stage. */
  readonly filterKey: string;
  /** Identity of filter + sort stages. */
  readonly sortKey: string;
  /** Identity of filter + sort + group + aggregation stages. */
  readonly groupKey: string;
  /** Identity of everything that changes the visible rows. */
  readonly key: string;
}

const EMPTY_EXPANDED: ExpandedState = Object.freeze({});

/**
 * Fills in defaults, drops filters that restrict nothing and derives the cache keys of every stage.
 * Filters are ordered by column, so their order in the query does not matter.
 */
export function normalizeQuery<TData>(query: EngineQuery<TData> = {}): NormalizedQuery<TData> {
  const filters: NormalizedFilter[] = [];
  for (const filter of query.filters ?? []) {
    const operator = filter.operator;
    if (isNoopFilter(operator ?? inferOperator(filter.value), filter.value)) continue;
    filters.push({
      columnId: filter.columnId,
      operator,
      value: filter.value,
      caseSensitive: filter.caseSensitive ?? false,
    });
  }
  filters.sort((a, b) => (a.columnId < b.columnId ? -1 : a.columnId > b.columnId ? 1 : 0));

  const customFilters = [...(query.customFilters ?? [])].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0,
  );

  let globalFilter: GlobalFilter | undefined;
  if (typeof query.globalFilter === 'string') {
    globalFilter = query.globalFilter.trim() === '' ? undefined : { value: query.globalFilter };
  } else if (query.globalFilter && query.globalFilter.value.trim() !== '') {
    globalFilter = query.globalFilter;
  }

  const sorting = (query.sorting ?? []).map((rule) => ({
    columnId: rule.columnId,
    desc: rule.desc ?? false,
  }));
  const grouping = [...(query.grouping ?? [])];
  const aggregations = query.aggregations ?? {};

  const filterKey = stableSignature({
    f: filters,
    c: customFilters.map((filter) => [filter.key, filter.predicate]),
    g: globalFilter,
    t: query.treeFilterMode ?? 'includeAncestors',
    x: query.context?.key,
  });
  const sortKey = `${filterKey}|${stableSignature(sorting)}`;
  // Custom comparators may read the context as well; it is already part of `filterKey`.
  const groupKey = `${sortKey}|${stableSignature({ grouping, aggregations })}`;
  const expanded = query.expanded ?? EMPTY_EXPANDED;
  const key = `${groupKey}|${stableSignature({
    e: expanded,
    d: query.includeDetailRows ?? false,
    p: query.pagination,
  })}`;

  return {
    raw: query,
    filters,
    customFilters,
    globalFilter,
    sorting,
    grouping,
    aggregations,
    expanded,
    includeDetailRows: query.includeDetailRows ?? false,
    pagination: query.pagination,
    projection: query.projection,
    treeFilterMode: query.treeFilterMode ?? 'includeAncestors',
    context: query.context,
    location: query.execution?.location ?? 'auto',
    remoteOverrides: query.execution?.remote ?? {},
    hasFilter: filters.length > 0 || customFilters.length > 0 || globalFilter !== undefined,
    filterKey,
    sortKey,
    groupKey,
    key,
  };
}

/** The serializable part of a query; filters without an operator get the inferred one. */
export function toRemoteQuery<TData>(query: NormalizedQuery<TData>): RemoteQuery {
  return {
    filters: query.filters.map((filter): ColumnFilter => ({
      columnId: filter.columnId,
      operator: filter.operator ?? inferOperator(filter.value),
      value: filter.value,
      caseSensitive: filter.caseSensitive,
    })),
    globalFilter: query.globalFilter,
    sorting: query.sorting.map((rule) => ({ ...rule })),
    grouping: [...query.grouping],
    pagination: query.pagination,
    projection: query.projection ? [...query.projection] : undefined,
  };
}

export function isExpanded(expanded: ExpandedState, id: string | number): boolean {
  return expanded === true || expanded[String(id)] === true;
}
