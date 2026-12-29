import { GridEngineError } from '@grid-engine/core';
import type { ColumnLayout, GridEngine } from '@grid-engine/core';
import { createRow } from '@tanstack/table-core';
import type { Row, RowData, RowModel, Table } from '@tanstack/table-core';

import { resolvedLeafColumns } from './columns';
import type { ColumnDefLike } from './columns';
import { setupExtensions } from './extension';
import type { EngineExtension } from './extension';
import { getEngineRowView } from './markers';
import type { EngineRowData } from './markers';
import { createEngineRowModelBuilder } from './row-model';
import { createQuerySync, DEFAULT_PROCESSING } from './state';
import type { EngineProcessing, TableStateLike, ToEngineQueryOptions } from './state';

/**
 * How the table and the engine split the work.
 *
 * - `'engine'` (Optimized Row Model Path): the engine filters, sorts, groups, expands and
 *   paginates; the table receives the final rows through `getCoreRowModel` and its own processing
 *   is switched off with the `manual*` options.
 * - `'compatibility'`: the table keeps its regular row models; the engine provides the data, row
 *   identity, child rows (lazy loading included) and mutations.
 */
export type EngineTableMode = 'engine' | 'compatibility';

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
  options: { beforeRead?: () => void } = {},
): (table: Table<EngineRowData<TData>>) => () => RowModel<EngineRowData<TData>> {
  return (table) =>
    createEngineRowModelBuilder<TData, Row<EngineRowData<TData>>>(
      engine,
      (id, original, index, depth, parentId) =>
        createRow(table, id, original, index, depth, undefined, parentId),
      options.beforeRead,
    );
}

// v8 types `data` and `getSubRows` results as mutable arrays. The table only reads them, so the
// engine's arrays are passed through rather than copied on every call.
function isMutableArray<T>(items: readonly T[]): items is T[] {
  return Array.isArray(items);
}

function tableRows<T>(items: readonly T[]): T[] {
  if (!isMutableArray(items)) {
    throw new GridEngineError('INVALID_ARGUMENT', 'Expected an array of rows.');
  }
  return items;
}

export interface EngineTableOptions {
  /** Default `'engine'`. */
  mode?: EngineTableMode;
  /**
   * Engine mode: stages the engine owns. Default all except `pagination`. A stage set
   * to `false` stays with the table: pass its row model (e.g. `getSortedRowModel`) and the table
   * processes the engine's result for it.
   */
  processing?: EngineProcessing;
}

/** @deprecated Use `EngineTableOptions`. */
export type EngineTableOptionsInput = EngineTableOptions;

/** Table options that connect a v8 table to the engine. Spread them after the consumer's options. */
export function createEngineTableOptions<TData extends RowData>(
  engine: GridEngine<TData>,
  options: EngineTableOptions = {},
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
  if ((options.mode ?? 'engine') === 'compatibility') {
    return {
      data: tableRows(engine.data.getRootData()),
      getRowId,
      getSubRows: (row) => {
        const children = engine.data.getChildren(engine.getRowId(row));
        return children.length > 0 ? tableRows(children) : undefined;
      },
      getRowCanExpand: (row) => {
        const id = engine.data.resolveId(row.id);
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
      const id = engine.data.resolveId(row.id);
      return id !== undefined && engine.expansion.canExpand(id);
    },
    manualFiltering: options.processing?.filtering !== false,
    manualSorting: options.processing?.sorting !== false,
    manualGrouping: options.processing?.grouping !== false,
    manualExpanding: options.processing?.expanding !== false,
    manualPagination: options.processing?.pagination !== false,
    rowCount: engine.access.rows.getTotalCount(),
  };
}

export interface TableStateSyncOptions<TData = unknown> extends ToEngineQueryOptions<TData> {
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
): (state: TableStateLike & ColumnStateLike, options?: TableStateSyncOptions<TData>) => void {
  const syncQuery = createQuerySync(engine);
  let lastExpanded: unknown;
  return (state, options = {}) => {
    const mode = options.mode ?? 'engine';
    if (mode === 'engine') {
      syncQuery(state, {
        ...options,
        processing: { ...DEFAULT_PROCESSING, ...options.processing },
      });
    } else if (state.expanded !== undefined && state.expanded !== lastExpanded) {
      lastExpanded = state.expanded;
      engine.expansion.sync(state.expanded);
    }
    let layout: ColumnLayout = {
      ...(state.columnOrder ? { order: state.columnOrder } : {}),
      ...(state.columnVisibility ? { visibility: state.columnVisibility } : {}),
      ...(state.columnPinning ? { pinning: state.columnPinning } : {}),
      ...(state.columnSizing ? { sizing: state.columnSizing } : {}),
    };
    for (const hook of options.hooks ?? []) if (hook.layout) layout = hook.layout(layout);
    engine.access.columns.setLayout(layout);
  };
}

/**
 * Framework-agnostic wiring for v8, which has no state store to subscribe to: call the returned
 * function after every state change (for example from `onStateChange`). In engine mode it also
 * updates the table's `rowCount`, so call it after engine changes as well when the table pages.
 */
export function createTableSync<TData extends RowData>(
  engine: GridEngine<TData>,
  table: Table<TData>,
  options: TableStateSyncOptions<TData> & { extensions?: readonly EngineExtension<TData>[] } = {},
): () => void {
  const sync = createTableStateSync(engine);
  const { extensions, ...syncOptions } = options;
  if (extensions && extensions.length > 0) {
    const columns: readonly ColumnDefLike<TData>[] = options.columns ?? table.options.columns;
    const hooks = setupExtensions(extensions, {
      engine,
      columns: resolvedLeafColumns(columns, table.options.defaultColumn),
      table: () => table,
    });
    syncOptions.hooks = hooks;
    const added = hooks.flatMap((hook) => hook.columns?.() ?? []);
    if (added.length > 0) {
      const ids = new Set(added.map((column) => column.id));
      const own = engine.access.columns.getColumns().filter((column) => !ids.has(column.id));
      engine.access.columns.setColumns([...own, ...added]);
    }
  }
  // The table's current columns and options: state for columns it does not have is ignored.
  return () => {
    sync(table.getState(), {
      ...syncOptions,
      columns: syncOptions.columns ?? table.options.columns,
      table: table.options,
    });
    if ((options.mode ?? 'engine') !== 'engine') return;
    // `rowCount` drives the page count in engine mode; keep it current as results change.
    const rowCount = engine.access.rows.getTotalCount();
    if (table.options.rowCount !== rowCount) {
      table.setOptions((previous) => ({ ...previous, rowCount }));
    }
  };
}
