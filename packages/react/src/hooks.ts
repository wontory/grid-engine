import type {
  ColumnId,
  EngineQuery,
  EngineSnapshot,
  EngineVersion,
  GridEngine,
  LoadState,
  QueryState,
  RowId,
  RowView,
} from '@grid-engine/core';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { useIsomorphicLayoutEffect } from './use-isomorphic-layout-effect';

/**
 * Creates an engine once for the component's lifetime. Unmounting does not destroy it unless
 * `destroyOnUnmount` is set: an engine is often shared, and its lifecycle is explicit.
 */
export function useGridEngine<TData, TDetail = unknown>(
  create: () => GridEngine<TData, TDetail>,
  options: { destroyOnUnmount?: boolean } = {},
): GridEngine<TData, TDetail> {
  const [engine] = useState(create);
  const destroyOnUnmount = options.destroyOnUnmount ?? false;
  const pendingDestroy = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    // A remount right after an unmount (StrictMode, fast refresh) keeps the engine alive.
    clearTimeout(pendingDestroy.current);
    return () => {
      if (destroyOnUnmount) pendingDestroy.current = setTimeout(() => engine.destroy(), 0);
    };
  }, [engine, destroyOnUnmount]);
  return engine;
}

/** Re-renders on every visible engine change; returns the current versions. */
export function useEngineVersion<TData>(engine: GridEngine<TData>): EngineVersion {
  return useSyncExternalStore(engine.subscribe, engine.getVersion, engine.getVersion);
}

/** Immutable snapshot of the visible result; a new object only when the result changes. */
export function useEngineSnapshot<TData>(engine: GridEngine<TData>): EngineSnapshot<TData> {
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
}

/** Number of rows in the current result. */
export function useEngineRowCount<TData>(engine: GridEngine<TData>): number {
  return useSyncExternalStore(
    engine.subscribe,
    () => engine.access.rows.getCount(),
    () => engine.access.rows.getCount(),
  );
}

/**
 * One row, subscribed to that row only: other rows changing do not re-render the component.
 * Position changes reach it through the parent re-rendering with the new result.
 */
export function useEngineRow<TData>(
  engine: GridEngine<TData>,
  rowId: RowId,
): RowView<TData> | undefined {
  const subscribe = useCallback(
    (listener: () => void) => engine.access.rows.subscribe(rowId, listener),
    [engine, rowId],
  );
  return useSyncExternalStore(
    subscribe,
    () => engine.access.rows.getById(rowId),
    () => engine.access.rows.getById(rowId),
  );
}

/** The row at a position of the current result. */
export function useEngineRowAt<TData>(
  engine: GridEngine<TData>,
  index: number,
): RowView<TData> | undefined {
  return useSyncExternalStore(
    engine.subscribe,
    () => engine.access.rows.getByIndex(index),
    () => engine.access.rows.getByIndex(index),
  );
}

/** One cell value; re-renders only when that value changes. */
export function useEngineCell<TData>(
  engine: GridEngine<TData>,
  rowId: RowId,
  columnId: ColumnId,
): unknown {
  const subscribe = useCallback(
    (listener: () => void) => engine.access.cells.subscribe(rowId, columnId, listener),
    [engine, rowId, columnId],
  );
  return useSyncExternalStore(
    subscribe,
    () => engine.access.cells.getValue(rowId, columnId),
    () => engine.access.cells.getValue(rowId, columnId),
  );
}

/** Whether a query is running, where it ran and how it ended. */
export function useEngineQueryState<TData>(engine: GridEngine<TData>): QueryState {
  return useSyncExternalStore(engine.subscribe, engine.query.getState, engine.query.getState);
}

/** Applies a query whenever its content (compared structurally) or the engine changes. */
export function useEngineQuery<TData>(engine: GridEngine<TData>, query: EngineQuery<TData>): void {
  const last = useRef<{ engine: GridEngine<TData>; key: string } | null>(null);
  useIsomorphicLayoutEffect(() => {
    const key = JSON.stringify(query, (_key, value: unknown) =>
      typeof value === 'function' ? `fn:${String(value)}` : value,
    );
    if (last.current?.engine === engine && last.current.key === key) return;
    last.current = { engine, key };
    engine.query.set(query);
  });
}

/** Load state of the lazily loaded children of a row. */
export function useEngineChildrenState<TData>(
  engine: GridEngine<TData>,
  rowId: RowId,
): LoadState<number> {
  return useSyncExternalStore(
    engine.subscribe,
    () => engine.expansion.getChildrenState(rowId),
    () => engine.expansion.getChildrenState(rowId),
  );
}

/** Load state of the detail of a row. */
export function useEngineDetailState<TData, TDetail>(
  engine: GridEngine<TData, TDetail>,
  rowId: RowId,
): LoadState<TDetail> {
  return useSyncExternalStore(
    engine.subscribe,
    () => engine.expansion.getDetailState(rowId),
    () => engine.expansion.getDetailState(rowId),
  );
}
