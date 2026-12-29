import type { GridEngine } from '@grid-engine/core';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { Virtualizer, VirtualizerOptions } from '@tanstack/react-virtual';
import { useSyncExternalStore } from 'react';

import { columnVirtualizerOptions, getGridWindow, rowVirtualizerOptions } from '../virtual';
import type { ColumnVirtualizerOptions, GridWindow, RowVirtualizerOptions } from '../virtual';
import { useIsomorphicLayoutEffect } from './use-isomorphic-layout-effect';

type BaseOptions<TScrollElement extends Element> = Omit<
  VirtualizerOptions<TScrollElement, Element>,
  | 'count'
  | 'estimateSize'
  | 'getItemKey'
  | 'horizontal'
  | 'observeElementRect'
  | 'observeElementOffset'
  | 'scrollToFn'
> &
  Partial<
    Pick<
      VirtualizerOptions<TScrollElement, Element>,
      'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
    >
  >;

/** Re-renders when the visible rows or columns of the engine change. */
function useEngineChanges<TData>(engine: GridEngine<TData>): void {
  useSyncExternalStore(
    engine.subscribe,
    () => {
      const version = engine.getVersion();
      return `${version.result}:${version.columns}`;
    },
    () => '0:0',
  );
}

/** Row virtualizer whose count and keys follow the engine result. */
export function useEngineRowVirtualizer<TData, TScrollElement extends Element>(
  engine: GridEngine<TData>,
  options: BaseOptions<TScrollElement> & RowVirtualizerOptions<TData>,
): Virtualizer<TScrollElement, Element> {
  useEngineChanges(engine);
  const { estimateSize, prefetch, onChange, ...rest } = options;
  const derived = rowVirtualizerOptions<TData, TScrollElement>(engine, { estimateSize, prefetch });
  // oxlint-disable-next-line react/incompatible-library -- TanStack Virtual is not React Compiler compatible
  return useVirtualizer<TScrollElement, Element>({
    ...rest,
    ...derived,
    onChange: (instance, sync) => {
      derived.onChange?.(instance, sync);
      onChange?.(instance, sync);
    },
  });
}

/** Horizontal virtualizer over a pinning region; re-measures when column sizes change. */
export function useEngineColumnVirtualizer<TData, TScrollElement extends Element>(
  engine: GridEngine<TData>,
  options: BaseOptions<TScrollElement> & ColumnVirtualizerOptions,
): Virtualizer<TScrollElement, Element> {
  useEngineChanges(engine);
  const { region, ...rest } = options;
  // oxlint-disable-next-line react/incompatible-library -- TanStack Virtual is not React Compiler compatible
  const virtualizer = useVirtualizer<TScrollElement, Element>({
    ...rest,
    ...columnVirtualizerOptions<TData, TScrollElement>(engine, { region }),
  });
  const columnsVersion = engine.getVersion().columns;
  useIsomorphicLayoutEffect(() => {
    virtualizer.measure();
  }, [virtualizer, columnsVersion]);
  return virtualizer;
}

export interface UseEngineGridOptions<TData, TScrollElement extends Element> {
  getScrollElement: () => TScrollElement | null;
  rows?: Omit<BaseOptions<TScrollElement>, 'getScrollElement'> & RowVirtualizerOptions<TData>;
  columns?: Omit<BaseOptions<TScrollElement>, 'getScrollElement'> & ColumnVirtualizerOptions;
  /** Set to false to render every center column (row virtualization only). Default `true`. */
  virtualizeColumns?: boolean;
}

/** Two-dimensional virtualization: rows and center columns, with pinned columns kept separate. */
export function useEngineGrid<TData, TScrollElement extends Element>(
  engine: GridEngine<TData>,
  options: UseEngineGridOptions<TData, TScrollElement>,
): {
  rowVirtualizer: Virtualizer<TScrollElement, Element>;
  columnVirtualizer: Virtualizer<TScrollElement, Element>;
  window: GridWindow<TData>;
} {
  const rowVirtualizer = useEngineRowVirtualizer<TData, TScrollElement>(engine, {
    overscan: 5,
    ...options.rows,
    getScrollElement: options.getScrollElement,
  });
  const columnVirtualizer = useEngineColumnVirtualizer<TData, TScrollElement>(engine, {
    overscan: 2,
    ...options.columns,
    getScrollElement: options.getScrollElement,
  });
  const window = getGridWindow(
    engine,
    rowVirtualizer,
    options.virtualizeColumns === false ? undefined : columnVirtualizer,
  );
  return { rowVirtualizer, columnVirtualizer, window };
}
