import type { useEngineTable } from "@grid-engine/adapter-tanstack-table/react";
import type { ColumnView, RowId } from "@grid-engine/core";

import type { Trade } from "../data/trades";
import type { Features } from "./features";

export const ROW_HEIGHT = 36;
export const GROUP_HEIGHT = 32;
export const HEADER_HEIGHT = 40;
export const FILTER_HEIGHT = 40;
export const TOP = GROUP_HEIGHT + HEADER_HEIGHT + FILTER_HEIGHT;
export const GUTTER = 44;

export type Table = ReturnType<typeof useEngineTable<Features, Trade>>;

export type TableState = Table["store"]["state"];

/** "All rows of the current result except `ids`" or "only `ids`". */
export interface Selection {
  all: boolean;
  ids: ReadonlySet<RowId>;
}

export interface Placed {
  column: ColumnView<Trade>;
  x: number;
}

export const NO_SELECTION: Selection = { all: false, ids: new Set() };
