import type { GridEngine } from "@grid-engine/core";
import type { RowData, Table, TableOptions } from "@tanstack/react-table";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import { toEngineColumns, withEngineAccessors } from "../columns";
import type { EngineTableMode } from "../engine-table";
import { createEngineTableOptions, createTableStateSync } from "../engine-table";
import type { EngineProcessing } from "../state";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type UseEngineTableOptions<TData extends RowData> = Omit<
  TableOptions<TData>,
  "data" | "getCoreRowModel"
> & {
  /** Defaults to `"engine"`. */
  mode?: EngineTableMode;
  /** Compatibility mode only. Defaults to TanStack's `getCoreRowModel()`. */
  getCoreRowModel?: TableOptions<TData>["getCoreRowModel"];
  /** Engine mode: stages the engine owns. Defaults to all of them. */
  processing?: EngineProcessing;
  /** Engine mode: emit a detail row after every expanded data row. */
  includeDetailRows?: boolean;
};

/**
 * TanStack Table v8 `useReactTable` backed by the engine. Table state stays with the table and is
 * mirrored into the engine after each render.
 */
export function useEngineTable<TData extends RowData>(
  engine: GridEngine<TData>,
  options: UseEngineTableOptions<TData>,
): Table<TData> {
  const { mode = "engine", processing, includeDetailRows, columns, ...rest } = options;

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

  const engineOptions = createEngineTableOptions<TData>(engine, { mode });
  const defaultCoreRowModel = useMemo(() => getCoreRowModel<TData>(), []);
  // oxlint-disable-next-line react/incompatible-library -- TanStack Table v8 is not React Compiler compatible
  const table = useReactTable<TData>({
    getCoreRowModel: rest.getCoreRowModel ?? defaultCoreRowModel,
    ...rest,
    ...engineOptions,
    columns: tableColumns,
  });

  const state = table.getState();
  useIsomorphicLayoutEffect(() => {
    sync(state, { mode, processing, includeDetailRows, columns });
  });

  return table;
}
