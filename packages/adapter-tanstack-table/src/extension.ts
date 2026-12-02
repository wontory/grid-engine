import type { ColumnLayout, EngineColumn, EngineQuery, GridEngine } from "@grid-engine/core";

import type { ColumnDefLike } from "./columns";
import type { TableStateLike } from "./state";

/** What an engine extension sees of one table wiring. */
export interface EngineExtensionContext<TData> {
  readonly engine: GridEngine<TData>;
  /** The leaf column definitions as written, with the table's `defaultColumn` applied. */
  readonly columns: readonly ColumnDefLike<TData>[];
  /** The table, once it exists. */
  table(): object | undefined;
}

/** Per-wiring hooks of an engine extension. All optional; none run when no extension is used. */
export interface EngineExtensionHooks<TData> {
  /** Engine columns to add (helper columns such as custom sort keys). */
  columns?(): readonly EngineColumn<TData>[];
  /** Rewrites the engine query built from table state. */
  query?(query: EngineQuery<TData>, state: TableStateLike): EngineQuery<TData>;
  /** Rewrites the column layout pushed to the engine (e.g. hides helper columns). */
  layout?(layout: ColumnLayout): ColumnLayout;
}

/**
 * Opt-in engine-mode capability, passed to the wiring as `extensions` (see the `/functions`
 * entry). Keep the array stable: a new extension object starts a new wiring state.
 */
export interface EngineExtension<TData> {
  setup(context: EngineExtensionContext<TData>): EngineExtensionHooks<TData>;
}

export function setupExtensions<TData>(
  extensions: readonly EngineExtension<TData>[] | undefined,
  context: EngineExtensionContext<TData>,
): EngineExtensionHooks<TData>[] {
  return extensions ? extensions.map((extension) => extension.setup(context)) : [];
}

/** Engine columns plus the columns extensions add. */
export function withExtensionColumns<TData>(
  columns: EngineColumn<TData>[],
  hooks: readonly EngineExtensionHooks<TData>[],
): EngineColumn<TData>[] {
  for (const hook of hooks) if (hook.columns) columns.push(...hook.columns());
  return columns;
}
