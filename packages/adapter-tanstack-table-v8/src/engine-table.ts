import type { GridEngine, RowId } from "@grid-engine/core";
import type { Row, RowData, RowModel, Table } from "@tanstack/table-core";
import { createRow } from "@tanstack/table-core";

import type { EngineRowData } from "./markers";
import { getEngineRowView } from "./markers";
import { createEngineRowModelBuilder } from "./row-model";
import type { EngineProcessing, TableStateLike, ToEngineQueryOptions } from "./state";
import { ENGINE_OWNS_ALL, createQuerySync } from "./state";

/**
 * How the table and the engine split the work.
 *
 * - `"engine"` (Optimized Row Model Path): the engine filters, sorts, groups, expands and
 *   paginates; the table receives the final rows through `getCoreRowModel` and its own processing
 *   is switched off with the `manual*` options.
 * - `"compatibility"`: the table keeps its regular row models; the engine provides the data, row
 *   identity, child rows (lazy loading included) and mutations.
 */
export type EngineTableMode = "engine" | "compatibility";

const EMPTY: never[] = [];

/**
 * Custom `getCoreRowModel` that reads the engine result.
 *
 * The rows it builds hold either the consumer's data or an engine marker (group, detail and
 * placeholder rows) as `original`, hence the `EngineRowData<TData>` row type. The option accepts
 * any row model, so it plugs into a table typed for `TData`.
 */
export function engineCoreRowModel<TData extends RowData>(
  engine: GridEngine<TData>,
): (table: Table<EngineRowData<TData>>) => () => RowModel<EngineRowData<TData>> {
  return (table) =>
    createEngineRowModelBuilder<TData, Row<EngineRowData<TData>>>(
      engine,
      (id, original, index, depth, parentId) =>
        createRow(table, id, original, index, depth, undefined, parentId),
    );
}

// v8 types `data` and `getSubRows` results as mutable arrays. The table only reads them, so the
// engine's arrays are passed through rather than copied on every call.
function isMutableArray<T>(items: readonly T[]): items is T[] {
  return Array.isArray(items);
}

function tableRows<T>(items: readonly T[]): T[] {
  if (!isMutableArray(items)) throw new TypeError("Expected an array of rows.");
  return items;
}

function engineIdOf<TData>(engine: GridEngine<TData>, id: string): RowId | undefined {
  return engine.data.resolveId(id);
}

export interface EngineTableOptionsInput {
  mode?: EngineTableMode;
}

/** Table options that connect a v8 table to the engine. Spread them after the consumer's options. */
export function createEngineTableOptions<TData extends RowData>(
  engine: GridEngine<TData>,
  input: EngineTableOptionsInput = {},
): {
  data: TData[];
  getCoreRowModel?: (table: Table<EngineRowData<TData>>) => () => RowModel<EngineRowData<TData>>;
  getRowId: (row: TData, index: number) => string;
  getRowCanExpand: (row: Row<TData>) => boolean;
  getSubRows?: (row: TData) => TData[] | undefined;
  manualFiltering?: boolean;
  manualSorting?: boolean;
  manualGrouping?: boolean;
  manualExpanding?: boolean;
  manualPagination?: boolean;
  rowCount?: number;
} {
  const getRowId = (row: TData, index: number) => String(engine.getRowId(row, index));
  if ((input.mode ?? "engine") === "compatibility") {
    return {
      data: tableRows(engine.data.getRootData()),
      getRowId,
      getSubRows: (row) => {
        const children = engine.data.getChildren(engine.getRowId(row));
        return children.length > 0 ? tableRows(children) : undefined;
      },
      getRowCanExpand: (row) => {
        const id = engineIdOf(engine, row.id);
        return id !== undefined && engine.expansion.canExpand(id);
      },
    };
  }
  return {
    data: EMPTY,
    getCoreRowModel: engineCoreRowModel(engine),
    getRowId,
    getRowCanExpand: (row) => {
      const view = getEngineRowView(row.original);
      if (view) return view.canExpand;
      const id = engineIdOf(engine, row.id);
      return id !== undefined && engine.expansion.canExpand(id);
    },
    manualFiltering: true,
    manualSorting: true,
    manualGrouping: true,
    manualExpanding: true,
    manualPagination: true,
    rowCount: engine.access.rows.getTotalCount(),
  };
}

export interface TableStateSyncOptions extends ToEngineQueryOptions {
  mode?: EngineTableMode;
}

/** Column state owned by the table, as far as the engine needs it for column access. */
export interface ColumnStateLike {
  columnOrder?: readonly string[];
  columnVisibility?: Readonly<Record<string, boolean>>;
  columnPinning?: { left?: readonly string[]; right?: readonly string[] };
  columnSizing?: Readonly<Record<string, number>>;
}

/**
 * Returns a function that pushes table state into the engine: the query (engine mode), lazy
 * expansion loading (compatibility mode) and column layout. Unchanged state does nothing.
 */
export function createTableStateSync<TData>(
  engine: GridEngine<TData>,
): (state: TableStateLike & ColumnStateLike, options?: TableStateSyncOptions) => void {
  const syncQuery = createQuerySync(engine);
  let lastExpanded: unknown;
  return (state, options = {}) => {
    const mode = options.mode ?? "engine";
    if (mode === "engine") {
      syncQuery(state, { ...options, processing: { ...ENGINE_OWNS_ALL, ...options.processing } });
    } else if (state.expanded !== undefined && state.expanded !== lastExpanded) {
      lastExpanded = state.expanded;
      engine.expansion.sync(state.expanded);
    }
    engine.access.columns.setLayout({
      ...(state.columnOrder ? { order: state.columnOrder } : {}),
      ...(state.columnVisibility ? { visibility: state.columnVisibility } : {}),
      ...(state.columnPinning ? { pinning: state.columnPinning } : {}),
      ...(state.columnSizing ? { sizing: state.columnSizing } : {}),
    });
  };
}

/**
 * Framework-free wiring for v8, which has no state store to subscribe to: call the returned
 * function after every state change (for example from `onStateChange`).
 */
export function createTableSync<TData extends RowData>(
  engine: GridEngine<TData>,
  table: Table<TData>,
  options: TableStateSyncOptions = {},
): () => void {
  const sync = createTableStateSync(engine);
  return () => sync(table.getState(), options);
}

export type { EngineProcessing };
