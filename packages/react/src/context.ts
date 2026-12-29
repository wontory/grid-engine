import { GridEngineError } from '@grid-engine/core';
import type { GridEngine } from '@grid-engine/core';
import { createContext, createElement, useContext } from 'react';
import type { ReactNode } from 'react';

export interface GridEngineContext<TData, TDetail = unknown> {
  /** Shares an engine with a subtree. */
  GridEngineProvider: (props: {
    engine: GridEngine<TData, TDetail>;
    children?: ReactNode;
  }) => ReactNode;
  /** The engine of the closest provider; throws outside of one. */
  useGridEngineContext: () => GridEngine<TData, TDetail>;
}

/**
 * Creates a context for sharing engines of one row type. Each context is typed by its creator, so
 * consumers get a `GridEngine<TData, TDetail>` without naming (and possibly mistyping) it again.
 */
export function createGridEngineContext<TData, TDetail = unknown>(): GridEngineContext<
  TData,
  TDetail
> {
  const EngineContext = createContext<GridEngine<TData, TDetail> | null>(null);
  return {
    GridEngineProvider: ({ engine, children }) =>
      createElement(EngineContext.Provider, { value: engine }, children),
    useGridEngineContext: () => {
      const engine = useContext(EngineContext);
      if (!engine)
        throw new GridEngineError(
          'INVALID_STATE',
          'useGridEngineContext must be used inside <GridEngineProvider>.',
        );
      return engine;
    },
  };
}
