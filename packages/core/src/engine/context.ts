import type { ColumnRegistry } from "../data/columns";
import type { RowStore } from "../data/store";
import type { IndexManager } from "../index/indexes";
import type { ColumnId, RowId } from "../types";
import type { Metrics } from "./metrics";

/** Shared internals handed to every layer. Not part of the public API. */
export interface EngineContext<TData> {
  readonly store: RowStore<TData>;
  readonly columns: ColumnRegistry<TData>;
  readonly indexes: IndexManager<TData>;
  readonly metrics: Metrics;
  readonly versions: {
    data: number;
    structure: number;
    result: number;
    columns: number;
  };
  /** Whether a data row can be expanded (children loaded or expected, or detail enabled). */
  canExpand(id: RowId): boolean;
  /** Whether a data row has a detail panel. */
  hasDetail(id: RowId): boolean;
  /** Group aggregates computed by a remote data source, keyed by group id. */
  remoteAggregates(): ReadonlyMap<string, Readonly<Record<ColumnId, unknown>>> | undefined;
}
