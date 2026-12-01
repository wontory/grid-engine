import type {
  ColumnFilter,
  CustomFilter,
  EngineColumn,
  EngineQuery,
  NamedComparator,
} from "@grid-engine/core";

import { filterFns, sortingFns } from "@tanstack/table-core";

import type { ColumnDefLike } from "./columns";
import {
  SORTING_FNS,
  acceptAll,
  columnIdOf,
  engineMeta,
  leafColumns,
  rootField,
  sourceDefOf,
} from "./columns";
import type { EngineExtension, EngineExtensionContext } from "./extension";
import type { FilterFnLike } from "./fns";
import { identityKey, isFilterFnLike, isSortFnLike, valueKey, warnOnce } from "./fns";
import type { TableStateLike } from "./state";
import { FILTER_OPERATORS } from "./state";
import type { TableFunctions } from "./table-functions";
import { createTableFunctions } from "./table-functions";

export { getEngineContext } from "./engine-row";
export type { EngineRow, EngineSortFn } from "./engine-row";

/** Prefix of the hidden engine columns that sort with a custom `sortingFn`. */
export const SORT_COLUMN_PREFIX = "__sort:";

/** Id of the hidden engine column that sorts `columnId` with its custom `sortingFn`. */
export function sortColumnId(columnId: string): string {
  return `${SORT_COLUMN_PREFIX}${columnId}`;
}

function isCustomSortFn(sortFn: unknown): boolean {
  return isSortFnLike(sortFn) || (typeof sortFn === "string" && !(sortFn in SORTING_FNS));
}

function isCustomFilterFn(filterFn: unknown): boolean {
  return (
    (isFilterFnLike(filterFn) && filterFn !== acceptAll) ||
    (typeof filterFn === "string" && filterFn !== "auto" && !(filterFn in FILTER_OPERATORS))
  );
}

/**
 * Top-level row fields a column's functions read, when known (worker replication): the
 * accessorKey root plus `meta.engine.dependsOn`, or `dependsOn` alone for an accessorFn.
 */
function workerFields<TData>(def: ColumnDefLike<TData>): readonly string[] | undefined {
  const dependsOn = engineMeta(def.meta)?.dependsOn;
  if (def.accessorFn) return dependsOn;
  if (def.accessorKey === undefined) return undefined;
  const root = rootField(String(def.accessorKey));
  return dependsOn ? [...new Set([root, ...dependsOn])] : [root];
}

function noop(): void {}

function fnName(option: unknown, fn: object): string {
  return typeof option === "string" ? option : `fn#${identityKey(fn)}`;
}

function fallback(
  functions: TableFunctions<unknown>,
  key: string,
  registered: boolean,
  what: string,
) {
  if (!functions.hasWorker) return;
  warnOnce(
    key,
    registered
      ? `${what} runs on the main thread: its accessor fields are unknown (use accessorKey or meta.engine.dependsOn).`
      : `${what} runs on the main thread: it is an inline function (register it by name in the table's registry, and in the worker entry).`,
  );
}

function customSortColumn<TData>(
  functions: TableFunctions<TData>,
  def: ColumnDefLike<TData>,
  id: string,
): EngineColumn<TData> {
  const fields = workerFields(def);
  const registered = typeof def.sortingFn === "string";
  const placesNil = def.sortUndefined !== false;
  const resolved = functions.sortFn(id);
  const handlesDirection = resolved?.handlesDirection === true;
  // Resolved on use as well: the table may not exist yet when the columns are created.
  let sortFn = resolved;
  const comparator: NamedComparator = {
    name: `${SORT_COLUMN_PREFIX}${id}`,
    compare: (a, b, context) => {
      sortFn ??= functions.sortFn(id);
      return sortFn ? sortFn(a, b, id, context) : 0;
    },
    ...(handlesDirection ? { handlesDirection } : {}),
  };
  const column: EngineColumn<TData> = {
    id: sortColumnId(id),
    // Nil values stay nil so the column's `sortUndefined` places them.
    accessorFn: (original) => {
      const row = functions.row(original);
      if (!placesNil) return row;
      const value = row.getValue(id);
      return value === null || value === undefined ? value : row;
    },
    sortingFn: comparator,
    globalFilter: false,
  };
  if (fields) column.dependsOn = fields;
  const sortUndefined = def.sortUndefined;
  if (sortUndefined === false || sortUndefined === "first") column.sortUndefined = sortUndefined;
  else if (sortUndefined === -1) column.sortUndefined = "low";
  else if (sortUndefined !== "last") column.sortUndefined = "high";
  if (registered && fields) {
    column.workerSort = {
      spec: { kind: "sort", columnId: id, name: def.sortingFn, nil: placesNil },
      fields,
    };
  } else {
    fallback(functions, `sort:${id}`, registered, `Sorting by column "${id}"`);
  }
  return column;
}

function columnFunctionFilter<TData>(
  functions: TableFunctions<TData>,
  def: ColumnDefLike<TData>,
  id: string,
  value: unknown,
): CustomFilter<TData> | undefined {
  const filterFn = functions.filterFn(id);
  if (!filterFn) return undefined;
  const resolved = filterFn.resolveFilterValue?.(value) ?? value;
  const filter: CustomFilter<TData> = {
    key: `filter:${id}:${fnName(def.filterFn, filterFn)}:${valueKey(value)}`,
    // As in TanStack, only an explicit `false` removes the row. Engine rows keep no filter meta.
    predicate: (original) => filterFn(functions.row(original), id, resolved, noop) !== false,
    dependsOn: [id],
  };
  const fields = workerFields(def);
  const registered = typeof def.filterFn === "string";
  if (registered && fields) {
    filter.worker = { spec: { kind: "filter", columnId: id, name: def.filterFn, value }, fields };
  } else {
    fallback(functions, `filter:${id}`, registered, `Filtering column "${id}"`);
  }
  return filter;
}

function globalFunctionFilter<TData>(
  functions: TableFunctions<TData>,
  option: unknown,
  filterFn: FilterFnLike,
  ids: readonly string[],
  value: unknown,
): CustomFilter<TData> | undefined {
  const columns: string[] = [];
  const fields = new Set<string>();
  let fieldsKnown = true;
  for (const id of ids) {
    if (!functions.canGlobalFilter(id)) continue;
    columns.push(id);
    const def = functions.def(id);
    const columnFields = def ? workerFields(def) : undefined;
    if (columnFields) for (const field of columnFields) fields.add(field);
    else fieldsKnown = false;
  }
  if (columns.length === 0) return undefined;
  const resolved = filterFn.resolveFilterValue?.(value) ?? value;
  const filter: CustomFilter<TData> = {
    key: `global:${fnName(option, filterFn)}:${valueKey(value)}:${columns.join(",")}`,
    predicate: (original) => {
      const row = functions.row(original);
      for (const id of columns) if (filterFn(row, id, resolved, noop)) return true;
      return false;
    },
    dependsOn: columns,
  };
  const registered = typeof option === "string";
  if (registered && fieldsKnown) {
    filter.worker = { spec: { kind: "global", value, columns }, fields: [...fields] };
  } else {
    fallback(functions, "global", registered, "The global filter");
  }
  return filter;
}

function contextKey(context: unknown): string {
  return typeof context === "object" && context !== null
    ? `ref#${identityKey(context)}`
    : `value:${valueKey(context)}`;
}

export interface EngineFunctionsOptions {
  /**
   * External state the functions read through `getEngineContext(row)`. Structured-clone data: it
   * is sent to the worker when it changes (by identity), and a new value recomputes custom stages.
   */
  context?: unknown;
  /** Limits the columns a custom global filter searches (TanStack's default check is skipped). */
  getColumnCanGlobalFilter?: (columnId: string) => boolean;
}

/** A v8 registry: the built-in functions, then the table option of the same name. */
function registryOf(table: object | undefined, builtIn: object, name: string): unknown {
  const own = optionOf(table, name);
  return typeof own === "object" && own !== null ? { ...builtIn, ...own } : builtIn;
}

function optionOf(table: object | undefined, name: string): unknown {
  const options: unknown = table ? Reflect.get(table, "options") : undefined;
  return typeof options === "object" && options !== null ? Reflect.get(options, name) : undefined;
}

function functionsFor<TData>(
  context: EngineExtensionContext<TData>,
  options: EngineFunctionsOptions,
): TableFunctions<TData> {
  return createTableFunctions(context.engine, context.columns, {
    filterFns: () => registryOf(context.table(), filterFns, "filterFns"),
    sortingFns: () => registryOf(context.table(), sortingFns, "sortingFns"),
    globalFilterFn: () => optionOf(context.table(), "globalFilterFn"),
    globalFilterEnabled: () =>
      optionOf(context.table(), "enableGlobalFilter") !== false &&
      optionOf(context.table(), "enableFilters") !== false,
    ...(options.getColumnCanGlobalFilter
      ? { canGlobalFilter: options.getColumnCanGlobalFilter }
      : {}),
  });
}

/**
 * Engine-mode support for function and registered (by name, in the table's `filterFns` /
 * `sortingFns`) column `filterFn` / `sortingFn` and the table's `globalFilterFn`. The functions run on
 * engine rows; registered ones run in the worker when it is started with the same registries
 * (`startTableWorkerRuntime` from the `/worker` entry), others on the main thread.
 */
export function engineFunctions<TData>(
  options: EngineFunctionsOptions = {},
): EngineExtension<TData> {
  return {
    setup: (context) => {
      const functions = functionsFor(context, options);
      functions.setContext(options.context);
      const defs = new Map<string, ColumnDefLike<TData>>();
      for (const def of leafColumns(context.columns)) {
        const id = columnIdOf(def);
        if (id !== undefined) defs.set(id, sourceDefOf(def));
      }
      const sorted = [...defs].filter(
        ([, def]) =>
          isCustomSortFn(def.sortingFn) &&
          (def.accessorKey !== undefined || def.accessorFn !== undefined),
      );
      const hidden = sorted.map(([id, def]) => customSortColumn(functions, def, id));
      const hiddenLayout = Object.fromEntries(hidden.map((column) => [column.id, false]));
      return {
        columns: () => hidden,
        layout: (layout) =>
          hidden.length === 0
            ? layout
            : { ...layout, visibility: { ...layout.visibility, ...hiddenLayout } },
        query: (query, state) => rewriteQuery(query, state, functions, defs, options.context),
      };
    },
  };
}

function rewriteQuery<TData>(
  query: EngineQuery<TData>,
  state: TableStateLike,
  functions: TableFunctions<TData>,
  defs: ReadonlyMap<string, ColumnDefLike<TData>>,
  context: unknown,
): EngineQuery<TData> {
  const custom: CustomFilter<TData>[] = [];
  const replaced = new Set<string>();
  if (query.filters) {
    for (const filter of state.columnFilters ?? []) {
      const def = defs.get(filter.id);
      if (!def || engineMeta(def.meta)?.filterOperator || !isCustomFilterFn(def.filterFn)) continue;
      const fnFilter = columnFunctionFilter(functions, def, filter.id, filter.value);
      if (fnFilter) {
        custom.push(fnFilter);
        replaced.add(filter.id);
      }
    }
  }
  let globalFilter = query.globalFilter;
  if (query.filters && state.globalFilter) {
    const fn = functions.globalFilterFn();
    if (fn) {
      const filter = globalFunctionFilter(
        functions,
        functions.globalFilterOption(),
        fn,
        [...defs.keys()],
        state.globalFilter,
      );
      if (filter) {
        custom.push(filter);
        globalFilter = undefined;
      }
    }
  }
  let customSort = false;
  const sorting = query.sorting?.map((rule) => {
    const def = defs.get(rule.columnId);
    if (!def || !isCustomSortFn(def.sortingFn)) return rule;
    customSort = true;
    return { ...rule, columnId: sortColumnId(rule.columnId) };
  });
  if (custom.length === 0 && !customSort) return query;
  const out: EngineQuery<TData> = { ...query };
  if (replaced.size > 0) {
    out.filters = (query.filters ?? []).filter(
      (filter: ColumnFilter) => !replaced.has(filter.columnId),
    );
  }
  if (globalFilter === undefined) delete out.globalFilter;
  if (custom.length > 0) out.customFilters = [...(query.customFilters ?? []), ...custom];
  if (sorting) out.sorting = sorting;
  if (context !== undefined) out.context = { key: contextKey(context), value: context };
  return out;
}

/**
 * Appends engine filters to the query, for rules the table state cannot express (for example an
 * OR across columns). Change a filter's `key` whenever its semantics change.
 */
export function engineCustomFilters<TData>(
  customFilters: (state: TableStateLike) => readonly CustomFilter<TData>[],
): EngineExtension<TData> {
  return {
    setup: () => ({
      query: (query, state) => {
        const extra = customFilters(state);
        return extra.length === 0
          ? query
          : { ...query, customFilters: [...(query.customFilters ?? []), ...extra] };
      },
    }),
  };
}
