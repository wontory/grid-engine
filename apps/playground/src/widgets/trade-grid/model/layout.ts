import type { ColumnView, RowId } from '@grid-engine/core';

import type { Trade } from '@/entities/trade';

export const ROW_HEIGHT = 36;
export const GROUP_HEIGHT = 32;
export const HEADER_HEIGHT = 40;
export const FILTER_HEIGHT = 40;
export const TOP = GROUP_HEIGHT + HEADER_HEIGHT + FILTER_HEIGHT;
export const GUTTER = 44;

export type Region = 'left' | 'center' | 'right';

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
