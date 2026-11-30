import type { RowId } from "../types";

/**
 * Immutable row record. Every update produces a new record, so result arrays and snapshots that hold
 * a record keep seeing the row exactly as it was when they were computed.
 */
export interface RowRecord<TData> {
  readonly kind: "data";
  readonly id: RowId;
  readonly data: TData;
  /** Increments on each update of this row. */
  readonly version: number;
  readonly parentId: RowId | null;
  readonly depth: number;
}

export function createRecord<TData>(
  id: RowId,
  data: TData,
  parentId: RowId | null,
  depth: number,
  version = 1,
): RowRecord<TData> {
  return { kind: "data", id, data, version, parentId, depth };
}
