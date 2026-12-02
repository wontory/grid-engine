import type {
  ColumnFilter,
  EngineQuery,
  ExpandedState,
  FilterOperator,
  GridEngine,
} from "@grid-engine/core";

import type { ColumnDefLike, TableOptionsLike } from "./columns";
import { columnIdOf, engineMeta, hasAccessor, resolvedLeafColumns } from "./columns";
import type { EngineExtensionHooks } from "./extension";

/** Structural subset of TanStack table state (identical in v8 and v9). */
export interface TableStateLike {
  sorting?: ReadonlyArray<{ id: string; desc: boolean }>;
  columnFilters?: ReadonlyArray<{ id: string; value: unknown }>;
  globalFilter?: unknown;
  grouping?: readonly string[];
  expanded?: ExpandedState;
  pagination?: { pageIndex: number; pageSize: number };
}

/** Which processing stages the engine owns (the table runs the others, if any). */
export interface EngineProcessing {
  filtering?: boolean;
  sorting?: boolean;
  grouping?: boolean;
  expanding?: boolean;
  pagination?: boolean;
}

/**
 * v8 always carries pagination state (page size 10) even when the table does not paginate, so the
 * engine paginates only when `processing.pagination` is set.
 */
export const ENGINE_OWNS_ALL: Required<EngineProcessing> = {
  filtering: true,
  sorting: true,
  grouping: true,
  expanding: true,
  pagination: false,
};

export const FILTER_OPERATORS: Record<
  string,
  { operator: FilterOperator; caseSensitive?: boolean }
> = {
  includesString: { operator: "contains" },
  includesStringSensitive: { operator: "contains", caseSensitive: true },
  equalsString: { operator: "equals" },
  equalsStringSensitive: { operator: "equals", caseSensitive: true },
  equals: { operator: "equals" },
  weakEquals: { operator: "equals" },
  arrIncludes: { operator: "arrIncludes" },
  inNumberRange: { operator: "between" },
  between: { operator: "between" },
  betweenInclusive: { operator: "between" },
  greaterThan: { operator: "gt" },
  greaterThanOrEqualTo: { operator: "gte" },
  lessThan: { operator: "lt" },
  lessThanOrEqualTo: { operator: "lte" },
  startsWith: { operator: "startsWith" },
  endsWith: { operator: "endsWith" },
  empty: { operator: "isEmpty" },
  notEmpty: { operator: "isNotEmpty" },
};

export function filterFor(
  def: ColumnDefLike<unknown> | undefined,
  id: string,
  value: unknown,
): ColumnFilter {
  const meta = engineMeta(def?.meta);
  if (meta?.filterOperator) return { columnId: id, operator: meta.filterOperator, value };
  const mapped = typeof def?.filterFn === "string" ? FILTER_OPERATORS[def.filterFn] : undefined;
  if (!mapped) return { columnId: id, value };
  return {
    columnId: id,
    operator: mapped.operator,
    value,
    caseSensitive: mapped.caseSensitive ?? false,
  };
}

export interface ToEngineQueryOptions<TData = unknown> {
  /**
   * The table's column definitions. With them, filter and sort entries for columns that do not
   * exist (or cannot sort) are left out, as TanStack's row models do.
   */
  columns?: readonly ColumnDefLike<unknown>[];
  /** The table options (`defaultColumn`, `enableSorting`, `enableGlobalFilter`, `enableFilters`). */
  table?: TableOptionsLike<unknown>;
  processing?: EngineProcessing;
  includeDetailRows?: boolean;
  /** Hooks of the wiring's extensions (see `EngineExtension.setup`); they rewrite the query in order. */
  hooks?: readonly EngineExtensionHooks<TData>[];
}

/** Maps TanStack table state to an engine query, for the stages the engine owns. */
export function toEngineQuery<TData>(
  state: TableStateLike,
  options: ToEngineQueryOptions<TData> = {},
): EngineQuery<TData> {
  const processing = { ...ENGINE_OWNS_ALL, ...options.processing };
  const table = options.table ?? {};
  const known = options.columns !== undefined;
  const defs = new Map<string, ColumnDefLike<unknown>>();
  for (const def of resolvedLeafColumns(options.columns ?? [], table.defaultColumn)) {
    const id = columnIdOf(def);
    if (id !== undefined) defs.set(id, def);
  }
  // As in TanStack's row models: filter entries apply to existing columns (with an accessor in
  // the engine), sort entries to columns that can sort; other entries are ignored.
  const canFilter = (id: string) => {
    if (!known) return true;
    const def = defs.get(id);
    return def !== undefined && hasAccessor(def);
  };
  const canSort = (id: string) => {
    if (!known) return true;
    const def = defs.get(id);
    return (
      def !== undefined &&
      hasAccessor(def) &&
      (def.enableSorting ?? true) &&
      (table.enableSorting ?? true)
    );
  };
  const query: EngineQuery<TData> = {};
  if (processing.filtering) {
    query.filters = (state.columnFilters ?? [])
      .filter((filter) => canFilter(filter.id))
      .map((filter) => filterFor(defs.get(filter.id), filter.id, filter.value));
    if (typeof state.globalFilter === "string" && state.globalFilter !== "") {
      if (!known) {
        query.globalFilter = state.globalFilter;
      } else if ((table.enableGlobalFilter ?? true) && (table.enableFilters ?? true)) {
        const columns = [...defs.entries()]
          .filter(([, def]) => hasAccessor(def) && def.enableGlobalFilter !== false)
          .map(([id]) => id);
        if (columns.length > 0) query.globalFilter = { value: state.globalFilter, columns };
      }
    }
  }
  if (processing.sorting) {
    // `invertSorting` flips the whole comparison, nil placement included.
    query.sorting = (state.sorting ?? [])
      .filter((rule) => canSort(rule.id))
      .map((rule) => ({
        columnId: rule.id,
        desc: defs.get(rule.id)?.invertSorting === true ? !rule.desc : rule.desc,
      }));
  }
  if (processing.grouping && state.grouping) query.grouping = [...state.grouping];
  if (processing.expanding && state.expanded !== undefined) query.expanded = state.expanded;
  if (processing.pagination && state.pagination) query.pagination = { ...state.pagination };
  if (options.includeDetailRows) query.includeDetailRows = true;
  let out = query;
  for (const hook of options.hooks ?? []) if (hook.query) out = hook.query(out, state);
  return out;
}

/**
 * Returns a function that pushes table state into the engine, skipping the call when the resulting
 * query did not change (cheap to call on every render or state notification).
 */
export function createQuerySync<TData>(
  engine: GridEngine<TData>,
): (state: TableStateLike, options?: ToEngineQueryOptions<TData>) => void {
  let last: string | undefined;
  return (state, options) => {
    const query = toEngineQuery<TData>(state, options);
    // A context is identified by its key; its value can be large.
    const key = JSON.stringify(query.context ? { ...query, context: query.context.key } : query);
    if (key === last) return;
    last = key;
    engine.query.set(query);
  };
}
