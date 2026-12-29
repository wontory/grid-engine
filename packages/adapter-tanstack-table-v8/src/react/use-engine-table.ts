import type { EngineColumn, GridEngine } from '@grid-engine/core';
import { getCoreRowModel, useReactTable } from '@tanstack/react-table';
import type { RowData, RowModel, Table, TableOptions } from '@tanstack/react-table';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';

import { resolvedLeafColumns, toEngineColumns, withEngineAccessors } from '../columns';
import {
  createEngineTableOptions,
  createTableStateSync,
  engineCoreRowModel,
} from '../engine-table';
import type { EngineTableMode } from '../engine-table';
import { setupExtensions, withExtensionColumns } from '../extension';
import type { EngineExtension } from '../extension';
import type { EngineRowData } from '../markers';
import { RowModelSource } from '../row-model';
import type { EngineProcessing } from '../state';
import { useIsomorphicLayoutEffect } from './use-isomorphic-layout-effect';

export type UseEngineTableOptions<TData extends RowData> = Omit<
  TableOptions<TData>,
  'data' | 'getCoreRowModel'
> & {
  /** Default `'engine'`. */
  mode?: EngineTableMode;
  /** Compatibility mode only. Default TanStack's `getCoreRowModel()`. */
  getCoreRowModel?: TableOptions<TData>['getCoreRowModel'];
  /**
   * Engine mode: stages the engine owns. Default all except `pagination`. A stage set to `false`
   * stays with the table, which then needs its row model for it (e.g. `getSortedRowModel`).
   */
  processing?: EngineProcessing;
  /** Engine mode: emit a detail row after every expanded data row. */
  includeDetailRows?: boolean;
  /** Engine mode: opt-in capabilities, e.g. `engineFunctions()` from the `/functions` entry. Keep the array stable. */
  extensions?: readonly EngineExtension<TData>[];
  /**
   * Engine mode: the data, when the consumer owns it (e.g. React state). A new array is applied
   * with `engine.data.replace(data, { diff: true })`.
   */
  data?: readonly TData[];
  /**
   * Engine mode: same-render consistency for synchronous engines. Table state (and `data`) is
   * applied when the table reads its rows, so with `execution: { mode: 'sync' }` (or a run below
   * the async threshold without a worker) `getRowModel()` reflects new state in the same render.
   * Engine events it causes are delivered after the render. Default `false`.
   */
  syncInRender?: boolean;
};

/** Whether two option objects hold the same values (inline objects are new on every render). */
function sameFields(a: object | undefined, b: object | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.is(Reflect.get(a, key), Reflect.get(b, key)))
  );
}

/** Keeps an option object's identity while its fields stay the same. */
class StableFields<T extends object> {
  private value: T | undefined;

  get(next: T | undefined): T | undefined {
    if (!sameFields(this.value, next)) this.value = next;
    return this.value;
  }
}

/** Mutable state that callbacks the engine and the table invoke outside React read. */
class Wiring {
  table: object | undefined;
  readSync: (() => void) | undefined;
  /** A result applied while rendering is reported as the version the render started from. */
  alias: { from: number; to: number } | undefined;
  private engine: object | undefined;
  private columns: unknown;
  private data: unknown;

  set(table: object, readSync: (() => void) | undefined): void {
    this.table = table;
    this.readSync = readSync;
  }

  setAlias(from: number, to: number): void {
    this.alias = { from, to };
  }

  apply<TData>(
    engine: GridEngine<TData>,
    columns: EngineColumn<TData>[],
    data: readonly TData[] | undefined,
  ): void {
    // A new engine has seen neither the columns nor the data, even when they are the same objects.
    if (this.engine !== engine) {
      this.engine = engine;
      this.columns = undefined;
      this.data = undefined;
      this.alias = undefined;
    }
    if (this.columns !== columns) {
      this.columns = columns;
      engine.access.columns.setColumns(columns);
    }
    if (data !== undefined && this.data !== data) {
      this.data = data;
      engine.data.replace(data, { diff: true });
    }
  }
}

/**
 * TanStack Table v8 `useReactTable` backed by the engine. Table state stays with the table and is
 * mirrored into the engine after each render (or while rendering, with `syncInRender`).
 */
export function useEngineTable<TData extends RowData>(
  engine: GridEngine<TData>,
  options: UseEngineTableOptions<TData>,
): Table<TData> {
  const {
    mode = 'engine',
    processing,
    includeDetailRows,
    columns,
    extensions,
    data: dataOption,
    syncInRender: syncInRenderOption,
    ...rest
  } = options;
  const syncInRender = syncInRenderOption === true && mode === 'engine';
  const data = mode === 'engine' ? dataOption : undefined;
  const [wiring] = useState(() => new Wiring());
  // Kept stable while its fields are unchanged: engine columns and extensions derive from it.
  const [defaults] = useState(() => new StableFields<NonNullable<typeof rest.defaultColumn>>());
  const defaultColumn = defaults.get(rest.defaultColumn);
  const { sortDescFirst } = rest;
  const resolvedColumns = useMemo(
    () => resolvedLeafColumns<TData>(columns, defaultColumn),
    [columns, defaultColumn],
  );

  const hooks = useMemo(
    () =>
      mode === 'engine'
        ? setupExtensions(extensions, {
            engine,
            columns: resolvedColumns,
            table: () => wiring.table,
          })
        : [],
    [resolvedColumns, engine, extensions, mode, wiring],
  );
  const tableColumns = useMemo(
    () =>
      mode === 'engine'
        ? withEngineAccessors(columns, engine, {
            ...(defaultColumn ? { defaultColumn } : {}),
            ...(sortDescFirst === undefined ? {} : { sortDescFirst }),
          })
        : columns,
    [columns, mode, engine, defaultColumn, sortDescFirst],
  );

  const sync = useMemo(() => createTableStateSync(engine), [engine]);
  const engineColumns = useMemo(
    () => withExtensionColumns(toEngineColumns<TData>(resolvedColumns), hooks),
    [resolvedColumns, hooks],
  );
  const apply = () => wiring.apply(engine, engineColumns, data);
  // Runs before the state sync below, so the engine knows the columns its queries refer to.
  useIsomorphicLayoutEffect(apply);

  const getSnapshot = useCallback(() => {
    const version = engine.getVersion().result;
    const alias = wiring.alias;
    return alias !== undefined && version === alias.to ? alias.from : version;
  }, [engine, wiring]);
  useSyncExternalStore(engine.subscribe, getSnapshot, getSnapshot);

  const engineOptions = createEngineTableOptions<TData>(engine, {
    mode,
    ...(processing ? { processing } : {}),
  });
  const coreRowModel = useMemo(
    () => engineCoreRowModel(engine, syncInRender ? { beforeRead: () => wiring.readSync?.() } : {}),
    [engine, syncInRender, wiring],
  );
  const [rowModels] = useState(
    () => new RowModelSource<Table<EngineRowData<TData>>, RowModel<EngineRowData<TData>>>(),
  );
  rowModels.set(coreRowModel);
  const defaultCoreRowModel = useMemo(() => getCoreRowModel<TData>(), []);
  // oxlint-disable-next-line react/incompatible-library -- TanStack Table v8 is not React Compiler compatible
  const table = useReactTable<TData>({
    getCoreRowModel: rest.getCoreRowModel ?? defaultCoreRowModel,
    ...rest,
    ...engineOptions,
    ...(mode === 'engine' ? { getCoreRowModel: rowModels.rowModel } : {}),
    columns: tableColumns,
  });

  const syncOptions = {
    mode,
    processing,
    includeDetailRows,
    columns,
    table: table.options,
    ...(hooks.length > 0 ? { hooks } : {}),
  };
  wiring.set(
    table,
    syncInRender
      ? () => {
          const before = getSnapshot();
          const raw = engine.getVersion().result;
          engine.deferEvents(() => {
            apply();
            sync(table.getState(), syncOptions);
          });
          const after = engine.getVersion().result;
          if (after !== raw) wiring.setAlias(before, after);
        }
      : undefined,
  );

  const state = table.getState();
  useIsomorphicLayoutEffect(() => {
    sync(state, syncOptions);
  });

  return table;
}
