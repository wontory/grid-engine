import type { EngineRow } from '@grid-engine/adapter-tanstack-table/functions';
import type { CustomFilter } from '@grid-engine/core';
import type { ColumnDef } from '@tanstack/react-table';

import type { Features } from './features';
import type { Trade } from './trades';

/** Engine-mode options the playground can switch on (see the inspector's Rules tab). */
export interface Rules {
  /** OR rule through `engineCustomFilters`: large trades or big losses. */
  largeOrLoss: boolean;
  /** Registered direction-aware sort on Qty: odd lots (under 100) last in both directions. */
  oddLotsLast: boolean;
  /** Inline (unregistered) trader filter: runs on the main thread, with a dev warning. */
  inlineTrader: boolean;
}

export const NO_RULES: Rules = { largeOrLoss: false, oddLotsLast: false, inlineTrader: false };

const LARGE_OR_LOSS: readonly CustomFilter<Trade>[] = [
  {
    key: 'large-or-loss',
    predicate: (trade) => trade.quantity >= 4500 || trade.pnl <= -9000,
    dependsOn: ['quantity', 'pnl'],
  },
];

/** Rows the table state cannot express: an OR across two columns. */
export function largeOrLoss(): readonly CustomFilter<Trade>[] {
  return LARGE_OR_LOSS;
}

/** Trader starts with the filter text. Inline, so it cannot run in the worker. */
function traderStartsWith(row: EngineRow<Trade>, columnId: string, value: string): boolean {
  return String(row.getValue(columnId)).startsWith(value.toLowerCase());
}

type Column = ColumnDef<Features, Trade>;

function mapLeaves(columns: readonly Column[], map: (column: Column) => Column): Column[] {
  return columns.map((column) =>
    'columns' in column && column.columns
      ? { ...column, columns: mapLeaves(column.columns, map) }
      : map(column),
  );
}

/** The column definitions with the rules that change them applied. */
export function applyColumnRules(columns: readonly Column[], rules: Rules): Column[] {
  if (!rules.inlineTrader && !rules.oddLotsLast) return [...columns];
  return mapLeaves(columns, (column) => {
    if (!('accessorKey' in column)) return column;
    if (rules.inlineTrader && column.accessorKey === 'trader') {
      const info = column.meta?.info;
      return {
        ...column,
        filterFn: traderStartsWith,
        meta: { ...(info ? { info } : {}), engine: {} },
      };
    }
    if (rules.oddLotsLast && column.accessorKey === 'quantity') {
      return { ...column, sortFn: 'oddLotsLast' };
    }
    return column;
  });
}
