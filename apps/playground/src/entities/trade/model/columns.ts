import type { AggregationFn, FilterOperator, IndexKind } from '@grid-engine/core';
import type {
  AccessorKeyColumnDef,
  CellData,
  ColumnDef,
  ColumnMeta,
  DeepKeys,
  GroupColumnDef,
  RowData,
  TableFeatures,
} from '@tanstack/react-table';

import type { BadgeTone } from '@/shared/ui';

import type { Features } from './features';
import { DESKS, METRIC_COLUMNS, SIDES, SYMBOLS } from './trades';
import type { Trade } from './trades';

export type FilterKind = 'text' | 'enum' | 'number';

/** Playground-only column information, kept next to the engine options in `meta`. */
export interface ColumnInfo {
  /** Header text, for labels that name the column. */
  label: string;
  filter: FilterKind;
  options?: readonly string[];
  editable?: boolean;
  groupable?: boolean;
  numeric?: boolean;
  /** Badge tone per value, for columns shown as badges. */
  tones?: Readonly<Record<string, BadgeTone>>;
  /** Gains and losses get their own colors. */
  signed?: boolean;
}

declare module '@tanstack/table-core' {
  interface ColumnMeta<
    in out TFeatures extends TableFeatures,
    in out TData extends RowData,
    TValue extends CellData = CellData,
  > {
    info?: ColumnInfo;
  }
}

/** Narrowest width a column can be dragged to, in px. */
export const MIN_COLUMN_WIDTH = 60;

const operatorFor: Record<FilterKind, FilterOperator> = {
  text: 'contains',
  enum: 'equals',
  number: 'between',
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
  options: Omit<ColumnInfo, 'label'>,
  engine: { index?: IndexKind | IndexKind[]; aggregationFn?: AggregationFn } = {},
  globalSearch = false,
  custom: Pick<AccessorKeyColumnDef<Features, Trade>, 'filterFn' | 'sortFn'> = {},
) {
  const info: ColumnInfo = { ...options, label: header };
  infoById.set(key, info);
  const definition: AccessorKeyColumnDef<Features, Trade> = {
    accessorKey: key,
    header,
    size,
    minSize: MIN_COLUMN_WIDTH,
    enableGlobalFilter: globalSearch,
    // A registered `filterFn` replaces the engine operator; it runs in the worker by name. The
    // registered functions read only the column value (`dependsOn: []`).
    meta: {
      engine: custom.filterFn
        ? { ...engine, dependsOn: [] }
        : { ...engine, dependsOn: [], filterOperator: operatorFor[info.filter] },
      info,
    },
    ...custom,
  };
  return definition;
}

function group(id: string, header: string, columns: ColumnDef<Features, Trade>[]) {
  const definition: GroupColumnDef<Features, Trade> = { id, header, columns };
  return definition;
}

export const columns: ColumnDef<Features, Trade>[] = [
  group('instrument', 'Instrument', [
    column(
      'symbol',
      'Symbol',
      160,
      { filter: 'enum', options: SYMBOLS, groupable: true },
      { index: 'hash' },
      true,
    ),
    column(
      'desk',
      'Desk',
      120,
      { filter: 'enum', options: DESKS, groupable: true },
      { index: 'hash' },
      true,
      { sortFn: 'deskPriority' },
    ),
    column(
      'side',
      'Side',
      90,
      {
        filter: 'enum',
        options: SIDES,
        groupable: true,
        tones: { buy: 'success', sell: 'danger' },
      },
      {},
      true,
    ),
  ]),
  group('trade', 'Trade', [
    column('trader', 'Trader', 110, { filter: 'text', editable: true, groupable: true }, {}, true),
    column(
      'quantity',
      'Qty',
      100,
      { filter: 'number', editable: true, numeric: true },
      { aggregationFn: 'sum' },
      false,
      { filterFn: 'inRange' },
    ),
    column(
      'price',
      'Price',
      110,
      { filter: 'number', editable: true, numeric: true },
      { aggregationFn: 'mean' },
    ),
    column(
      'pnl',
      'PnL',
      130,
      { filter: 'number', editable: true, numeric: true, signed: true },
      { aggregationFn: 'sum', index: ['sorted', 'block'] },
    ),
  ]),
  group(
    'metrics',
    'Metrics',
    Array.from({ length: METRIC_COLUMNS }, (_, metric) =>
      column(
        `m${metric}`,
        `M${metric}`,
        96,
        { filter: 'number', editable: true, numeric: true },
        { aggregationFn: 'max' },
      ),
    ),
  ),
];

export function infoOf(meta: ColumnMeta<Features, Trade> | undefined): ColumnInfo | undefined {
  return meta?.info;
}

export const initialPinning = { start: ['symbol'], end: ['pnl'] };
