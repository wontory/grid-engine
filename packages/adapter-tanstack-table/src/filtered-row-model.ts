import type {
  CustomFilter,
  EngineColumn,
  EngineQuery,
  GridEngine,
  SortRule,
} from "@grid-engine/core";
import type {
  Column,
  FilterFn,
  Row,
  RowData,
  RowModel,
  SortFn,
  Table,
  TableFeatures,
} from "@tanstack/table-core";
import {
  makeObjectMap,
  reSplitAlphaNumeric,
  skipFirstRun,
  sortFn_basic,
  tableMemo,
} from "@tanstack/table-core";
import {
  column_getCanGlobalFilter,
  column_getCanSort,
  column_getFilterFn,
  column_getSortFn,
  table_autoResetPageIndex,
  table_getGlobalFilterFn,
  table_getPreFilteredRowModel,
} from "@tanstack/table-core/static-functions";

/** Keeps a row in the filtered result. */
export type RowFilter<TFeatures extends TableFeatures, TData extends RowData> = (
  row: Row<TFeatures, TData>,
) => boolean;

/** Compares two rows for one sorting entry. The result already includes the direction. */
export type RowComparator<TFeatures extends TableFeatures, TData extends RowData> = (
  rowA: Row<TFeatures, TData>,
  rowB: Row<TFeatures, TData>,
) => number;

/** One active sorting entry, as passed to `createRowComparator`. */
export interface EngineSortEntry<TFeatures extends TableFeatures, TData extends RowData> {
  column: Column<TFeatures, TData>;
  columnId: string;
  desc: boolean;
  /** The column's sort function, with `"auto"` resolved. */
  sortFn: SortFn<TFeatures, TData>;
}

export interface EngineFilteredRowModelOptions<
  TFeatures extends TableFeatures,
  TData extends RowData,
> {
  /**
   * Replaces the row predicate built from column filters and the global filter. Return `null` when
   * nothing filters. Called once per compute.
   */
  createRowFilter?: (table: Table<TFeatures, TData>) => RowFilter<TFeatures, TData> | null;
  /**
   * Extra values whose identity change means the filter semantics changed (for example meta read
   * by `createRowFilter`, or column visibility). A change recomputes the row model; engine filter
   * and sort caches are reused while these, the filter state and the columns keep their identity.
   */
  filterDeps?: (table: Table<TFeatures, TData>) => readonly unknown[];
  /**
   * Replaces how one sorting entry compares two rows. Called once per entry and compute; the
   * returned comparator's result already includes the direction, and `0` means "tie, next entry".
   * Values it reads besides the entry belong in `filterDeps`.
   */
  createRowComparator?: (
    entry: EngineSortEntry<TFeatures, TData>,
  ) => RowComparator<TFeatures, TData>;
}

/**
 * Filter-stage row model for the `filteredRowModel` slot of `tableFeatures()`: the engine filters
 * and sorts the table's own rows, and the table keeps its default core row model over the
 * consumer's `data`.
 *
 * Register it with `columnFilteringFeature` (and `rowSortingFeature` / `globalFilteringFeature` as
 * needed) and without a `sortedRowModel` (TanStack then passes this result through as the sorted
 * row model). Filtering and sorting run the table's own functions on the TanStack rows (function
 * `filterFn` / `sortFn`, `globalFilterFn`, `resolveFilterValue`, `sortUndefined`,
 * `invertSorting`), while the engine keeps their results cached across data changes: an update of
 * one row object only re-filters and re-positions that row.
 *
 * Requirements:
 * - Create the engine with `execution: { mode: "sync" }`: the row model is computed synchronously
 *   inside the table's memo, so an engine that runs the query asynchronously throws here.
 * - Engine row ids must equal the table's row ids: pass the same `getRowId` to both, and do not
 *   derive the id from the row index (the engine reads ids from row objects alone).
 * - The engine is dedicated to this row model: its data, columns and query are set from here.
 * - Rows are flat: `subRows` are ignored for filtering and sorting, and top-level rows are
 *   returned.
 * - Columns, the global filter function and filter functions are compared by identity: keep them
 *   stable (memoized), or every change refilters and resorts all rows.
 * - `"auto"` sort functions are inferred from the first 10 pre-filtered rows (TanStack samples the
 *   filtered rows, which is this stage's own output) and looked up in the registered `sortFns`.
 */
export function engineFilteredRowModel<TFeatures extends TableFeatures, TData extends RowData>(
  engine: GridEngine<TData>,
  options: EngineFilteredRowModelOptions<TFeatures, TData> = {},
): (table: Table<TFeatures, TData>) => () => RowModel<TFeatures, TData> {
  return (table) => {
    const stage = createFilterStage<TData, Row<TFeatures, TData>>(engine);
    const warned = new Set<string>();
    let extraDeps: readonly unknown[] = [];
    return tableMemo({
      table,
      fnName: "table.getFilteredRowModel",
      memoDeps: () => {
        extraDeps = options.filterDeps?.(table) ?? [];
        return [
          table_getPreFilteredRowModel(table),
          readAtom(table, "columnFilters"),
          readAtom(table, "globalFilter"),
          readAtom(table, "sorting"),
          ...extraDeps,
        ];
      },
      fn: () => {
        const rowModel = table_getPreFilteredRowModel(table);
        const rowFilter = options.createRowFilter
          ? options.createRowFilter(table)
          : createDefaultRowFilter(table);
        const leafColumns = table.getAllLeafColumns();
        const filterDeps = [
          readAtom(table, "columnFilters"),
          readAtom(table, "globalFilter"),
          leafColumns,
          hasAtom(table, "globalFilter") ? table_getGlobalFilterFn(table) : undefined,
          ...extraDeps,
        ];
        const entries: StageSortEntry<Row<TFeatures, TData>>[] = [];
        for (const sort of readSorting(table)) {
          const column = table.getColumn(sort.id);
          if (!column || !column_getCanSort(column)) continue;
          const entry: EngineSortEntry<TFeatures, TData> = {
            column,
            columnId: sort.id,
            desc: sort.desc,
            sortFn: resolveSortFn(column, rowModel.flatRows, warned),
          };
          entries.push({
            columnId: entry.columnId,
            desc: entry.desc,
            columnDef: column.columnDef,
            sortingFn: entry.sortFn,
            compare: options.createRowComparator
              ? options.createRowComparator(entry)
              : createDefaultRowComparator(entry),
          });
        }
        const defs = new Map<string, unknown>();
        for (const column of leafColumns) defs.set(column.id, column.columnDef);
        return stage({
          rowModel,
          rowFilter,
          filterDeps,
          sorting: entries,
          getColumnDef: (id) => defs.get(id),
        });
      },
      onAfterUpdate: skipFirstRun(() => table_autoResetPageIndex(table)),
    });
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// Feature state lives in `table.atoms.<slice>`, typed only for registered features. The slices
// are read the way TanStack's own row models read them: present when the feature is registered.
function hasAtom(table: { atoms: object }, slice: string): boolean {
  return Reflect.get(table.atoms, slice) !== undefined;
}

function readAtom(table: { atoms: object }, slice: string): unknown {
  const atom: unknown = Reflect.get(table.atoms, slice);
  if (!isRecord(atom) || typeof atom.get !== "function") return undefined;
  const value: unknown = atom.get();
  return value;
}

function isEntryList(value: unknown): value is ReadonlyArray<Record<string, unknown>> {
  return Array.isArray(value) && value.every(isRecord);
}

function readColumnFilters(table: { atoms: object }): Array<{ id: string; value: unknown }> {
  const value = readAtom(table, "columnFilters");
  if (!isEntryList(value)) return [];
  const out: Array<{ id: string; value: unknown }> = [];
  for (const item of value)
    if (typeof item.id === "string") out.push({ id: item.id, value: item.value });
  return out;
}

function readSorting(table: { atoms: object }): Array<{ id: string; desc: boolean }> {
  const value = readAtom(table, "sorting");
  if (!isEntryList(value)) return [];
  const out: Array<{ id: string; desc: boolean }> = [];
  for (const item of value)
    if (typeof item.id === "string") out.push({ id: item.id, desc: item.desc === true });
  return out;
}

/** Writes filter meta the way TanStack's filtered row model does. */
function addFilterMeta(row: object, columnId: string, meta: unknown): void {
  let metaById: unknown = Reflect.get(row, "columnFiltersMeta");
  if (!isRecord(metaById)) {
    metaById = makeObjectMap();
    Reflect.set(row, "columnFiltersMeta", metaById);
  }
  if (isRecord(metaById)) metaById[columnId] = meta;
}

/**
 * The row predicate TanStack's own filtered row model applies: every column filter (its
 * `filterFn` with `resolveFilterValue`) and, when set, the global filter on any globally
 * filterable column. Returns `null` when nothing filters.
 */
export function createDefaultRowFilter<TFeatures extends TableFeatures, TData extends RowData>(
  table: Table<TFeatures, TData>,
): RowFilter<TFeatures, TData> | null {
  const columnFilters = readColumnFilters(table);
  const globalFilter = readAtom(table, "globalFilter");
  const resolved: Array<{ id: string; filterFn: FilterFn<TFeatures, TData>; value: unknown }> = [];
  for (const filter of columnFilters) {
    const column = table.getColumn(filter.id);
    if (!column) continue;
    const filterFn = column_getFilterFn(column);
    if (!filterFn) continue;
    resolved.push({
      id: filter.id,
      filterFn,
      value: filterFn.resolveFilterValue?.(filter.value) ?? filter.value,
    });
  }
  const hasGlobalFilter =
    globalFilter !== undefined && globalFilter !== null && globalFilter !== "";
  const globalFilterFn = hasGlobalFilter ? table_getGlobalFilterFn(table) : undefined;
  const globalIds: string[] = [];
  let globalValue: unknown;
  if (globalFilterFn) {
    for (const column of table.getAllLeafColumns()) {
      if (column_getCanGlobalFilter(column)) globalIds.push(column.id);
    }
    globalValue = globalFilterFn.resolveFilterValue?.(globalFilter) ?? globalFilter;
  }
  if (resolved.length === 0 && globalIds.length === 0) return null;

  return (row) => {
    for (const filter of resolved) {
      const { id } = filter;
      // As in TanStack, only an explicit `false` removes the row.
      const pass = filter.filterFn(row, id, filter.value, (meta) => addFilterMeta(row, id, meta));
      if (pass === false) return false;
    }
    if (globalFilterFn && globalIds.length > 0) {
      return globalIds.some((id) =>
        globalFilterFn(row, id, globalValue, (meta) => addFilterMeta(row, id, meta)),
      );
    }
    return true;
  };
}

type SortUndefined = false | -1 | 1 | "first" | "last" | undefined;

function isSortUndefined(value: unknown): value is SortUndefined {
  return (
    value === undefined ||
    value === false ||
    value === -1 ||
    value === 1 ||
    value === "first" ||
    value === "last"
  );
}

/**
 * The comparison TanStack's own sorted row model applies for one entry: `sortUndefined`
 * (`"first"` / `"last"` regardless of direction, `-1` / `1` flipped with it), then the sort
 * function, flipped for `desc` and again for `invertSorting`. Two undefined values tie.
 */
export function createDefaultRowComparator<TFeatures extends TableFeatures, TData extends RowData>(
  entry: EngineSortEntry<TFeatures, TData>,
): RowComparator<TFeatures, TData> {
  const { columnId, desc, sortFn } = entry;
  const option: unknown = Reflect.get(entry.column.columnDef, "sortUndefined");
  const sortUndefined = isSortUndefined(option) ? option : undefined;
  const invertSorting = Reflect.get(entry.column.columnDef, "invertSorting") === true;
  return (rowA, rowB) => {
    let result = 0;
    if (sortUndefined) {
      const aUndefined = rowA.getValue(columnId) === undefined;
      const bUndefined = rowB.getValue(columnId) === undefined;
      if (aUndefined && bUndefined) return 0;
      if (aUndefined || bUndefined) {
        if (sortUndefined === "first") return aUndefined ? -1 : 1;
        if (sortUndefined === "last") return aUndefined ? 1 : -1;
        result = aUndefined ? sortUndefined : -sortUndefined;
      }
    }
    if (result === 0) result = sortFn(rowA, rowB, columnId);
    if (desc) result = -result;
    if (invertSorting) result = -result;
    return result;
  };
}

function isSortFn<TFeatures extends TableFeatures, TData extends RowData>(
  value: unknown,
): value is SortFn<TFeatures, TData> {
  return typeof value === "function";
}

/**
 * `column_getSortFn(column)`, except that `"auto"` is resolved here: TanStack's resolution reads
 * the filtered row model, which is the row model being computed.
 */
function resolveSortFn<TFeatures extends TableFeatures, TData extends RowData>(
  column: Column<TFeatures, TData>,
  rows: readonly Row<TFeatures, TData>[],
  warned: Set<string>,
): SortFn<TFeatures, TData> {
  const option: unknown = Reflect.get(column.columnDef, "sortFn");
  if (option !== undefined && option !== "auto") return column_getSortFn(column);
  // Same rules as `column_getAutoSortFn`: the first 10 rows, registered `sortFns` only.
  let name: string | undefined;
  let isString = false;
  for (const row of rows.slice(0, 10)) {
    const value = row.getValue(column.id);
    if (Object.prototype.toString.call(value) === "[object Date]") {
      name = "datetime";
      break;
    }
    if (typeof value === "string") {
      isString = true;
      if (value.split(reSplitAlphaNumeric).length > 1) {
        name = "alphanumeric";
        break;
      }
    }
  }
  if (name === undefined && isString) name = "text";
  if (name !== undefined) {
    const rowModelFns: unknown = Reflect.get(column.table, "_rowModelFns");
    const registry: unknown = isRecord(rowModelFns) ? rowModelFns.sortFns : undefined;
    const registered = (key: string): SortFn<TFeatures, TData> | undefined => {
      const fn = isRecord(registry) ? registry[key] : undefined;
      return isSortFn<TFeatures, TData>(fn) ? fn : undefined;
    };
    let sortFn = registered(name);
    if (!sortFn) {
      const key = `${column.id}:${name}`;
      if (!warned.has(key)) {
        warned.add(key);
        console.warn(`sortFn '${name}' (auto) for column '${column.id}' is not registered`);
      }
      if (name === "alphanumeric") sortFn = registered("text");
    }
    if (sortFn) return sortFn;
  }
  return sortFn_basic;
}

// ---------------------------------------------------------------------------------------------
// Version-independent stage (kept in step with the v8 adapter)
// ---------------------------------------------------------------------------------------------

interface StageRow<TData> {
  readonly id: string;
  readonly original: TData;
}

interface StageRowModel<TRow> {
  rows: TRow[];
  flatRows: TRow[];
  rowsById: Record<string, TRow>;
}

interface StageSortEntry<TRow> {
  columnId: string;
  desc: boolean;
  columnDef: unknown;
  sortingFn: unknown;
  compare: (rowA: TRow, rowB: TRow) => number;
}

interface StageInput<TRow> {
  rowModel: StageRowModel<TRow>;
  rowFilter: ((row: TRow) => boolean) | null;
  /** Identity changes of any of these start a new filter generation (new engine cache key). */
  filterDeps: readonly unknown[];
  sorting: readonly StageSortEntry<TRow>[];
  getColumnDef: (columnId: string) => unknown;
}

interface SortSlot<TData, TRow> {
  columnId: string;
  columnDef: unknown;
  sortingFn: unknown;
  compare: (rowA: TRow, rowB: TRow) => number;
  engineColumn: EngineColumn<TData>;
}

function sameItems(a: readonly unknown[], b: readonly unknown[] | undefined): boolean {
  if (b === undefined || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

function createFilterStage<TData, TRow extends StageRow<TData>>(
  engine: GridEngine<TData>,
): (input: StageInput<TRow>) => StageRowModel<TRow> {
  // Read by the engine's predicate and comparators at call time, so cached engine state stays
  // valid across computes: only the rows they look up change.
  let rowsById: Record<string, TRow> = Object.create(null);
  let rowFilter: ((row: TRow) => boolean) | null = null;
  const keyOf = (original: TData): string => String(engine.getRowId(original));

  let generation = 0;
  let lastFilterDeps: readonly unknown[] | undefined;
  let customFilter: CustomFilter<TData> | undefined;
  const predicate = (original: TData): boolean => {
    const row = rowsById[keyOf(original)];
    return row !== undefined && rowFilter !== null && rowFilter(row);
  };

  const slots = new Map<string, SortSlot<TData, TRow>>();
  let ownColumnIds = new Set<string>();
  let lastQueryKey: string | undefined;
  let lastResult: { version: number; rowsById: unknown; model: StageRowModel<TRow> } | undefined;

  const createSlot = (entry: StageSortEntry<TRow>, id: string): SortSlot<TData, TRow> => {
    const slot: SortSlot<TData, TRow> = {
      columnId: entry.columnId,
      columnDef: entry.columnDef,
      sortingFn: entry.sortingFn,
      compare: entry.compare,
      engineColumn: {
        id,
        // The row id is the sort value; the comparator looks the table rows up by it.
        accessorFn: keyOf,
        sortingFn: (a, b) => {
          const rowA = typeof a === "string" ? rowsById[a] : undefined;
          const rowB = typeof b === "string" ? rowsById[b] : undefined;
          return rowA === undefined || rowB === undefined ? 0 : slot.compare(rowA, rowB);
        },
      },
    };
    return slot;
  };

  return (input) => {
    const { rowModel } = input;
    rowsById = rowModel.rowsById;
    rowFilter = input.rowFilter;
    if (!sameItems(input.filterDeps, lastFilterDeps)) {
      lastFilterDeps = input.filterDeps;
      generation += 1;
      customFilter = undefined;
    }

    if (rowModel.rows.length === 0 || (rowFilter === null && input.sorting.length === 0)) {
      lastResult = undefined;
      return rowModel;
    }

    // Engine sort columns are kept per column and direction while their definition and sorting
    // function stay the same: re-setting columns throws away every engine cache.
    let columnsChanged = false;
    const rules: SortRule[] = [];
    for (const entry of input.sorting) {
      const id = `sort:${entry.desc ? "desc" : "asc"}:${entry.columnId}`;
      const slot = slots.get(id);
      if (slot && slot.columnDef === entry.columnDef && slot.sortingFn === entry.sortingFn) {
        slot.compare = entry.compare;
      } else {
        slots.set(id, createSlot(entry, id));
        columnsChanged = true;
      }
      // The comparator includes the direction, so every rule is ascending.
      rules.push({ columnId: id });
    }
    if (columnsChanged) {
      for (const [id, slot] of slots) {
        if (input.getColumnDef(slot.columnId) !== slot.columnDef) slots.delete(id);
      }
      const columns: EngineColumn<TData>[] = engine.access.columns
        .getColumns()
        .filter((column) => !ownColumnIds.has(column.id));
      for (const slot of slots.values()) columns.push(slot.engineColumn);
      ownColumnIds = new Set(slots.keys());
      engine.access.columns.setColumns(columns);
    }

    engine.data.replace(
      rowModel.rows.map((row) => row.original),
      { diff: true },
    );

    if (rowFilter !== null && customFilter === undefined) {
      customFilter = { key: `table-filter:${generation}`, predicate };
    }
    const filter = rowFilter === null ? undefined : customFilter;
    const queryKey = `${filter?.key ?? ""}|${rules.map((rule) => rule.columnId).join("|")}`;
    if (queryKey !== lastQueryKey) {
      lastQueryKey = queryKey;
      const query: EngineQuery<TData> = { sorting: rules };
      if (filter) query.customFilters = [filter];
      engine.query.set(query);
    }

    const state = engine.query.getState();
    if (state.status === "error") throw state.error;
    if (state.status === "running") {
      throw new Error(
        'engineFilteredRowModel needs a synchronous engine: create it with execution: { mode: "sync" }.',
      );
    }

    const version = engine.getVersion().result;
    if (lastResult && lastResult.version === version && lastResult.rowsById === rowsById) {
      return lastResult.model;
    }
    const access = engine.access.rows;
    const count = access.getCount();
    const rows: TRow[] = [];
    const resultById: Record<string, TRow> = Object.create(null);
    for (let i = 0; i < count; i += 1) {
      const id = access.getIdAt(i);
      const row = id === undefined ? undefined : rowsById[String(id)];
      if (row === undefined) {
        throw new Error(
          `Engine row ${String(id)} has no table row: pass the same getRowId to the engine and the table.`,
        );
      }
      rows.push(row);
      resultById[row.id] = row;
    }
    const model = { rows, flatRows: rows, rowsById: resultById };
    lastResult = { version, rowsById, model };
    return model;
  };
}
