import type { RowKind, RowView } from "@grid-engine/core";

const ENGINE_ROW = Symbol.for("grid-engine.row");

/**
 * `original` of rows the engine creates itself (groups, detail rows, placeholders). Data rows keep
 * the consumer's own objects as `original`.
 */
// A type alias rather than an interface: it has to satisfy TanStack's `RowData` constraint
// (`Record<string, any>`), which interfaces only meet with an explicit index signature.
export type EngineRowOriginal<TData = unknown> = {
  readonly [ENGINE_ROW]: RowView<TData>;
};

/** What `row.original` holds in engine mode: the consumer's data or an engine row marker. */
export type EngineRowData<TData> = TData | EngineRowOriginal<TData>;

export function createEngineOriginal<TData>(view: RowView<TData>): EngineRowOriginal<TData> {
  return Object.freeze({ [ENGINE_ROW]: view });
}

export function isEngineOriginal<TData = unknown>(
  original: EngineRowData<TData> | undefined,
): original is EngineRowOriginal<TData> {
  return typeof original === "object" && original !== null && ENGINE_ROW in original;
}

export function engineViewOf<TData>(original: EngineRowOriginal<TData>): RowView<TData> {
  return original[ENGINE_ROW];
}

/** The engine view behind a synthetic row, or `undefined` for data rows. */
export function getEngineRowView<TData = unknown>(
  original: EngineRowData<TData> | undefined,
): RowView<TData> | undefined {
  return isEngineOriginal(original) ? original[ENGINE_ROW] : undefined;
}

/** `"data"`, `"group"`, `"detail"` or `"placeholder"` for a row's `original`. */
export function getEngineRowKind(original: unknown): RowKind {
  return getEngineRowView(original)?.kind ?? "data";
}
