import type { ColumnLayout, GridEngine } from '@grid-engine/core';
import { constructRow } from '@tanstack/table-core';
import type { Row, RowData, RowModel, Table, TableFeatures } from '@tanstack/table-core';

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
 *   paginates; the table receives the final rows through a custom core row model and its own
 *   processing stages are switched off with the `manual*` options.
 * - `'compatibility'`: the table keeps its regular row models and processing; the engine provides
 *   the data, row identity, child rows (lazy loading included) and mutations.
 */
export type EngineTableMode = 'engine' | 'compatibility';

const EMPTY: never[] = [];

/**
 * Custom core row model for the `coreRowModel` slot of `tableFeatures()`.
 *
 * The rows it builds hold either the consumer's data or an engine marker (group, detail and
 * placeholder rows) as `original`, hence the `EngineRowData<TData>` row type. The slot accepts any
 * row model, so it plugs into a table typed for `TData`.
 */
export function engineCoreRowModel<TFeatures extends TableFeatures, TData extends RowData>(
  engine: GridEngine<TData>,
  options: { beforeRead?: () => void } = {},
): (
  table: Table<TFeatures, EngineRowData<TData>>,
) => () => RowModel<TFeatures, EngineRowData<TData>> {
  return (table) =>
    createEngineRowModelBuilder<TData, Row<TFeatures, EngineRowData<TData>>>(
      engine,
      (id, original, index, depth, parentId) =>
        constructRow(table, id, original, index, depth, undefined, parentId),
      options.beforeRead,
    );
}

export interface EngineTableOptions {
  /** Default `'engine'`. */
  mode?: EngineTableMode;
  /**
   * Engine mode: stages the engine owns. Default all. A stage set to `false` stays with the
   * table: register its row model (e.g. `sortedRowModel`) and the table processes the engine's
   * result for it.
   */
  processing?: EngineProcessing;
}

/** @deprecated Use `EngineTableOptions`. */
export type EngineTableOptionsInput = EngineTableOptions;

/**
 * Table options that connect a table to the engine. Spread them into the table options (after the
 * consumer's own options).
 */
export function createEngineTableOptions<TFeatures extends TableFeatures, TData extends RowData>(
  engine: GridEngine<TData>,
  options: EngineTableOptions = {},
): {
  data: readonly TData[];
  getRowId: (row: TData, index: number) => string;
  getRowCanExpand: (row: Row<TFeatures, TData>) => boolean;
  getSubRows?: (row: TData) => readonly TData[] | undefined;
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
      data: engine.data.getRootData(),
      getRowId,
      getSubRows: (row) => {
        const children = engine.data.getChildren(engine.getRowId(row));
        return children.length > 0 ? children : undefined;
      },
      getRowCanExpand: (row) => {
        const id = engine.data.resolveId(row.id);
        return id !== undefined && engine.expansion.canExpand(id);
      },
    };
  }
  return {
    data: EMPTY,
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
  /** v9 pins columns to logical `start` / `end` regions (left / right in LTR layouts). */
  columnPinning?: { start?: readonly string[]; end?: readonly string[] };
  columnSizing?: Readonly<Record<string, number>>;
}

/**
 * Returns a function that pushes table state into the engine: the query (engine mode), lazy
 * expansion loading (compatibility mode) and column layout. Repeated calls with unchanged state
 * do nothing.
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
      ...(state.columnPinning
        ? {
            pinning: {
              left: state.columnPinning.start ?? [],
              right: state.columnPinning.end ?? [],
            },
          }
        : {}),
      ...(state.columnSizing ? { sizing: state.columnSizing } : {}),
    };
    for (const hook of options.hooks ?? []) if (hook.layout) layout = hook.layout(layout);
    engine.access.columns.setLayout(layout);
  };
}

/**
 * Framework-agnostic wiring: keeps the engine in step with the table store until the returned function
 * is called.
 */
export function connectTableToEngine<TFeatures extends TableFeatures, TData extends RowData>(
  engine: GridEngine<TData>,
  table: Table<TFeatures, TData>,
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
  const run = () =>
    sync(table.store.state, {
      ...syncOptions,
      columns: syncOptions.columns ?? table.options.columns,
      table: table.options,
    });
  run();
  const subscription = table.store.subscribe(run);
  // `rowCount` drives the page count in engine mode; keep it current as results change. Deferred:
  // engine changes are often triggered from inside a table store notification, and updating
  // options re-entrantly from there would break the store subscription.
  let scheduled = false;
  let active = true;
  const offEngine = engine.subscribe(() => {
    if ((options.mode ?? 'engine') !== 'engine' || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (!active) return;
      const rowCount = engine.access.rows.getTotalCount();
      const { options: current } = table;
      if (!('rowCount' in current) || current.rowCount !== rowCount) {
        table.setOptions((previous) => ({ ...previous, rowCount }));
      }
    });
  });
  return () => {
    active = false;
    subscription.unsubscribe();
    offEngine();
  };
}
