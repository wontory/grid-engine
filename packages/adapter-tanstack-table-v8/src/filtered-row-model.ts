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
  SortingFn,
  Table,
} from "@tanstack/table-core";
import { getMemoOptions, memo, reSplitAlphaNumeric, sortingFns } from "@tanstack/table-core";

/** Keeps a row in the filtered result. */
export type RowFilter<TData extends RowData> = (row: Row<TData>) => boolean;

/** Compares two rows for one sorting entry. The result already includes the direction. */
export type RowComparator<TData extends RowData> = (rowA: Row<TData>, rowB: Row<TData>) => number;

/** One active sorting entry, as passed to `createRowComparator`. */
export interface EngineSortEntry<TData extends RowData> {
  column: Column<TData, unknown>;
  columnId: string;
  desc: boolean;
  /** The column's sorting function, with `"auto"` resolved. */
  sortingFn: SortingFn<TData>;
}

export interface EngineFilteredRowModelOptions<TData extends RowData> {
  /**
   * Replaces the row predicate built from column filters and the global filter. Return `null` when
   * nothing filters. Called once per compute.
   */
  createRowFilter?: (table: Table<TData>) => RowFilter<TData> | null;
  /**
   * Extra values whose identity change means the filter semantics changed (for example meta read
   * by `createRowFilter`, or column visibility). A change recomputes the row model; engine filter
   * and sort caches are reused while these, the filter state and the columns keep their identity.
   */
  filterDeps?: (table: Table<TData>) => readonly unknown[];
  /**
   * Replaces how one sorting entry compares two rows. Called once per entry and compute; the
   * returned comparator's result already includes the direction, and `0` means "tie, next entry".
   * Values it reads besides the entry belong in `filterDeps`.
   */
  createRowComparator?: (entry: EngineSortEntry<TData>) => RowComparator<TData>;
}

/**
 * Filter-stage row model for the `getFilteredRowModel` option: the engine filters and sorts the
 * table's own rows, and the table keeps its default core row model over the consumer's `data`.
 *
 * Use it without `getSortedRowModel` (TanStack then passes this result through as the sorted row
 * model). Filtering and sorting run the table's own functions on the TanStack rows (function
 * `filterFn` / `sortingFn`, `globalFilterFn`, `resolveFilterValue`, `sortUndefined`,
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
 * - `"auto"` sorting functions are inferred from the pre-filtered rows (TanStack samples the
 *   filtered rows, which is this stage's own output). v8 samples rows from index 10 on, as
 *   TanStack does.
 */
export function engineFilteredRowModel<TData extends RowData>(
  engine: GridEngine<TData>,
  options: EngineFilteredRowModelOptions<TData> = {},
): (table: Table<TData>) => () => RowModel<TData> {
  return (table) => {
    const stage = createFilterStage<TData, Row<TData>>(engine);
    let extraDeps: readonly unknown[] = [];
    return memo(
      () => {
        const state = table.getState();
        extraDeps = options.filterDeps?.(table) ?? [];
        return [
          table.getPreFilteredRowModel(),
          state.columnFilters,
          state.globalFilter,
          state.sorting,
          ...extraDeps,
        ];
      },
      (rowModel) => {
        const { columnFilters, globalFilter, sorting } = table.getState();
        const rowFilter = options.createRowFilter
          ? options.createRowFilter(table)
          : createDefaultRowFilter(table);
        const leafColumns = table.getAllLeafColumns();
        const filterDeps = [
          columnFilters,
          globalFilter,
          leafColumns,
          table.getGlobalFilterFn(),
          ...extraDeps,
        ];
        const entries: StageSortEntry<Row<TData>>[] = [];
        for (const sort of sorting ?? []) {
          const column = table.getColumn(sort.id);
          if (!column?.getCanSort()) continue;
          const entry: EngineSortEntry<TData> = {
            column,
            columnId: sort.id,
            desc: sort.desc ?? false,
            sortingFn: resolveSortingFn(column, rowModel.flatRows),
          };
          entries.push({
            columnId: entry.columnId,
            desc: entry.desc,
            columnDef: column.columnDef,
            sortingFn: entry.sortingFn,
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
      getMemoOptions(table.options, "debugTable", "getFilteredRowModel", () =>
        // oxlint-disable-next-line no-underscore-dangle -- the page index reset TanStack's own filtered row model triggers
        table._autoResetPageIndex(),
      ),
    );
  };
}

/**
 * The row predicate TanStack's own filtered row model applies: every column filter (its
 * `filterFn` with `resolveFilterValue`) and, when set, the global filter on any globally
 * filterable column. Returns `null` when nothing filters.
 */
export function createDefaultRowFilter<TData extends RowData>(
  table: Table<TData>,
): RowFilter<TData> | null {
  const { columnFilters, globalFilter } = table.getState();
  const resolved: Array<{ id: string; filterFn: FilterFn<TData>; value: unknown }> = [];
  for (const filter of columnFilters ?? []) {
    const column = table.getColumn(filter.id);
    if (!column) continue;
    const filterFn = column.getFilterFn();
    if (!filterFn) continue;
    resolved.push({
      id: filter.id,
      filterFn,
      value: filterFn.resolveFilterValue?.(filter.value) ?? filter.value,
    });
  }
  const globalFilterFn = globalFilter ? table.getGlobalFilterFn() : undefined;
  const globalIds: string[] = [];
  let globalValue: unknown;
  if (globalFilterFn) {
    for (const column of table.getAllLeafColumns()) {
      if (column.getCanGlobalFilter()) globalIds.push(column.id);
    }
    globalValue = globalFilterFn.resolveFilterValue?.(globalFilter) ?? globalFilter;
  }
  if (resolved.length === 0 && globalIds.length === 0) return null;

  return (row) => {
    for (const filter of resolved) {
      const { id } = filter;
      // As in TanStack, only an explicit `false` removes the row.
      const pass = filter.filterFn(row, id, filter.value, (meta) => {
        row.columnFiltersMeta[id] = meta;
      });
      if (pass === false) return false;
    }
    if (globalFilterFn && globalIds.length > 0) {
      return globalIds.some((id) =>
        globalFilterFn(row, id, globalValue, (meta) => {
          row.columnFiltersMeta[id] = meta;
        }),
      );
    }
    return true;
  };
}

/**
 * The comparison TanStack's own sorted row model applies for one entry: `sortUndefined`
 * (`"first"` / `"last"` regardless of direction, `-1` / `1` flipped with it), then the sorting
 * function, flipped for `desc` and again for `invertSorting`. Two undefined values tie.
 */
export function createDefaultRowComparator<TData extends RowData>(
  entry: EngineSortEntry<TData>,
): RowComparator<TData> {
  const { columnId, desc, sortingFn } = entry;
  const { sortUndefined, invertSorting } = entry.column.columnDef;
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
    if (result === 0) result = sortingFn(rowA, rowB, columnId);
    if (desc) result = -result;
    if (invertSorting) result = -result;
    return result;
  };
}

/**
 * `column.getSortingFn()`, except that `"auto"` is resolved here: TanStack's resolution reads the
 * filtered row model, which is the row model being computed.
 */
function resolveSortingFn<TData extends RowData>(
  column: Column<TData, unknown>,
  rows: readonly Row<TData>[],
): SortingFn<TData> {
  const option = column.columnDef.sortingFn;
  if (option !== undefined && option !== "auto") return column.getSortingFn();
  // Same sample as `column.getAutoSortingFn()` in v8: the rows from index 10 on.
  let isString = false;
  for (const row of rows.slice(10)) {
    const value = row.getValue(column.id);
    if (Object.prototype.toString.call(value) === "[object Date]") return sortingFns.datetime;
    if (typeof value === "string") {
      isString = true;
      if (value.split(reSplitAlphaNumeric).length > 1) return sortingFns.alphanumeric;
    }
  }
  return isString ? sortingFns.text : sortingFns.basic;
}

// ---------------------------------------------------------------------------------------------
// Version-independent stage (kept in step with the v9 adapter)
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
