import type { GridEngine } from "@grid-engine/core";
import type {
  DebugOptions,
  ExtractFeatureMapTypes,
  ReactTable,
  RowData,
  TableFeatures,
  TableOptions_Core,
  TableOptions_FeatureMap,
} from "@tanstack/react-table";
import { useTable } from "@tanstack/react-table";
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import { toEngineColumns, withEngineAccessors } from "../columns";
import type { EngineTableMode } from "../engine-table";
import {
  createEngineTableOptions,
  createTableStateSync,
  engineCoreRowModel,
} from "../engine-table";
import type { EngineProcessing } from "../state";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface EngineOnlyOptions {
  /** Defaults to `"engine"`. */
  mode?: EngineTableMode;
  /** Engine mode: stages the engine owns. Defaults to all of them. */
  processing?: EngineProcessing;
  /** Engine mode: emit a detail row after every expanded data row. */
  includeDetailRows?: boolean;
}

/**
 * `TableOptions` without `data` (the engine provides it), plus the engine options. `data` is
 * omitted from the core options only, so the feature options stay a type TanStack can match.
 */
export type UseEngineTableOptions<TFeatures extends TableFeatures, TData extends RowData> = Omit<
  TableOptions_Core<TFeatures, TData>,
  "data"
> &
  ExtractFeatureMapTypes<TFeatures, TableOptions_FeatureMap<TFeatures, TData>> &
  DebugOptions<TFeatures> &
  EngineOnlyOptions;

/** A copy of the options without the engine-only keys, so they do not reach the table. */
function tableOptionsOf<TOptions extends EngineOnlyOptions>(options: TOptions): TOptions {
  const copy = { ...options };
  delete copy.mode;
  delete copy.processing;
  delete copy.includeDetailRows;
  return copy;
}

/**
 * TanStack Table v9 `useTable` backed by the engine. Table state (sorting, filters, grouping,
 * expansion, pagination, column layout) stays with the table and is mirrored into the engine.
 */
export function useEngineTable<TFeatures extends TableFeatures, TData extends RowData>(
  engine: GridEngine<TData>,
  options: UseEngineTableOptions<TFeatures, TData>,
): ReactTable<TFeatures, TData> {
  const { mode = "engine", processing, includeDetailRows, features, columns } = options;

  const engineFeatures = useMemo(
    () =>
      mode === "engine"
        ? { ...features, coreRowModel: engineCoreRowModel<TFeatures, TData>(engine) }
        : features,
    [engine, features, mode],
  );
  const tableColumns = useMemo(
    () => (mode === "engine" ? withEngineAccessors(columns, engine) : columns),
    [columns, mode, engine],
  );

  const sync = useMemo(() => createTableStateSync(engine), [engine]);
  const engineColumns = useMemo(() => toEngineColumns<TData>(columns), [columns]);
  // Runs before the state sync below, so the engine knows the columns its queries refer to.
  useIsomorphicLayoutEffect(() => {
    engine.access.columns.setColumns(engineColumns);
  }, [engine, engineColumns]);

  useSyncExternalStore(
    engine.subscribe,
    () => engine.getVersion().result,
    () => engine.getVersion().result,
  );

  const table = useTable({
    ...tableOptionsOf(options),
    ...createEngineTableOptions<TFeatures, TData>(engine, { mode }),
    features: engineFeatures,
    columns: tableColumns,
  });

  const state = table.store.state;
  useIsomorphicLayoutEffect(() => {
    sync(state, { mode, processing, includeDetailRows, columns });
  });

  return table;
}
