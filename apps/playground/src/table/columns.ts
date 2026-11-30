import type { AggregationFn, FilterOperator, IndexKind } from "@grid-engine/core";
import type {
  AccessorKeyColumnDef,
  CellData,
  ColumnDef,
  ColumnMeta,
  DeepKeys,
  GroupColumnDef,
  RowData,
  TableFeatures,
} from "@tanstack/react-table";
import {
  columnFilteringFeature,
  columnGroupingFeature,
  columnOrderingFeature,
  columnPinningFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  globalFilteringFeature,
  rowExpandingFeature,
  rowSortingFeature,
  tableFeatures,
} from "@tanstack/react-table";

import type { Trade } from "../data/trades";
import { DESKS, METRIC_COLUMNS, SIDES, SYMBOLS } from "../data/trades";

export const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  columnGroupingFeature,
  rowExpandingFeature,
  columnOrderingFeature,
  columnVisibilityFeature,
  columnSizingFeature,
  columnPinningFeature,
});
export type Features = typeof features;

export type FilterKind = "text" | "enum" | "number";

/** Playground-only column information, kept next to the engine options in `meta`. */
export interface ColumnInfo {
  filter: FilterKind;
  options?: readonly string[];
  editable?: boolean;
  groupable?: boolean;
  numeric?: boolean;
}

declare module "@tanstack/table-core" {
  interface ColumnMeta<
    in out TFeatures extends TableFeatures,
    in out TData extends RowData,
    TValue extends CellData = CellData,
  > {
    info?: ColumnInfo;
  }
}

const operatorFor: Record<FilterKind, FilterOperator> = {
  text: "contains",
  enum: "equals",
  number: "between",
};

const infoById = new Map<string, ColumnInfo>();

/** UI info of a leaf column. Read from the static definitions, so it is stable across renders. */
export function columnInfo(id: string): ColumnInfo | undefined {
  return infoById.get(id);
}

function column(
  key: DeepKeys<Trade>,
  header: string,
  size: number,
  info: ColumnInfo,
  engine: { index?: IndexKind | IndexKind[]; aggregationFn?: AggregationFn } = {},
  globalSearch = false,
) {
  infoById.set(key, info);
  const def: AccessorKeyColumnDef<Features, Trade> = {
    accessorKey: key,
    header,
    size,
    minSize: 60,
    enableGlobalFilter: globalSearch,
    meta: { engine: { ...engine, filterOperator: operatorFor[info.filter] }, info },
  };
  return def;
}

function group(id: string, header: string, columns: ColumnDef<Features, Trade>[]) {
  const def: GroupColumnDef<Features, Trade> = { id, header, columns };
  return def;
}

export const columns: ColumnDef<Features, Trade>[] = [
  group("instrument", "Instrument", [
    column(
      "symbol",
      "Symbol",
      110,
      { filter: "enum", options: SYMBOLS, groupable: true },
      { index: "hash" },
      true,
    ),
    column(
      "desk",
      "Desk",
      120,
      { filter: "enum", options: DESKS, groupable: true },
      { index: "hash" },
      true,
    ),
    column("side", "Side", 90, { filter: "enum", options: SIDES, groupable: true }, {}, true),
  ]),
  group("trade", "Trade", [
    column("trader", "Trader", 110, { filter: "text", editable: true, groupable: true }, {}, true),
    column(
      "quantity",
      "Qty",
      100,
      { filter: "number", editable: true, numeric: true },
      { aggregationFn: "sum" },
    ),
    column(
      "price",
      "Price",
      110,
      { filter: "number", editable: true, numeric: true },
      { aggregationFn: "mean" },
    ),
    column(
      "pnl",
      "PnL",
      130,
      { filter: "number", editable: true, numeric: true },
      { aggregationFn: "sum", index: ["sorted", "block"] },
    ),
  ]),
  group(
    "metrics",
    "Metrics",
    Array.from({ length: METRIC_COLUMNS }, (_, m) =>
      column(
        `m${m}`,
        `M${m}`,
        96,
        { filter: "number", editable: true, numeric: true },
        { aggregationFn: "max" },
      ),
    ),
  ),
];

export function infoOf(meta: ColumnMeta<Features, Trade> | undefined): ColumnInfo | undefined {
  return meta?.info;
}

export const initialPinning = { start: ["symbol"], end: ["pnl"] };
