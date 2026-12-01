import type { EngineRow } from "@grid-engine/adapter-tanstack-table/worker";
import { getEngineContext } from "@grid-engine/adapter-tanstack-table/worker";

import type { Trade } from "../data/trades";

/*
 * Registered filter and sort functions, shared by the table and the engine worker
 * (`engine.worker.ts`). Column definitions reference them by name, so they run in the worker.
 * They read only the row values of their columns, the filter value and the engine context.
 */

type Range = readonly [min: number | null, max: number | null];

function isRange(value: unknown): value is Range {
  return Array.isArray(value) && value.length === 2;
}

/** Inclusive numeric range; an empty bound is open. */
export function inRange(row: EngineRow<Trade>, columnId: string, value: Range): boolean {
  const cell = Number(row.getValue(columnId));
  const [min, max] = value;
  return (min === null || cell >= min) && (max === null || cell <= max);
}
inRange.resolveFilterValue = (value: unknown): Range => (isRange(value) ? value : [null, null]);

const SIDE_ALIASES: Record<string, string> = { buy: "buy long", sell: "sell short" };

/** Toolbar search: substring match; "long" / "short" also find buy / sell trades. */
export function tradeSearch(row: EngineRow<Trade>, columnId: string, needle: string): boolean {
  const value = String(row.getValue(columnId) ?? "");
  const text = columnId === "side" ? (SIDE_ALIASES[value] ?? value) : value.toLowerCase();
  return text.includes(needle);
}
tradeSearch.resolveFilterValue = (value: unknown): string => String(value).trim().toLowerCase();

/** The engine context of the playground table. */
export interface TradeContext {
  /** Desks in business priority order. */
  deskOrder: readonly string[];
}

function isTradeContext(value: unknown): value is TradeContext {
  return typeof value === "object" && value !== null && "deskOrder" in value;
}

/** Desks by the priority order in the context; unknown desks last. */
export function deskPriority(
  rowA: EngineRow<Trade>,
  rowB: EngineRow<Trade>,
  columnId: string,
): number {
  const context = getEngineContext(rowA);
  const order = isTradeContext(context) ? context.deskOrder : [];
  const rank = (row: EngineRow<Trade>) => {
    const index = order.indexOf(String(row.getValue(columnId)));
    return index === -1 ? order.length : index;
  };
  return rank(rowA) - rank(rowB);
}

/**
 * Odd lots (under 100) after round lots in both directions; quantities otherwise follow the
 * direction. `handlesDirection` makes the engine pass the direction and keep the result as is.
 */
export function oddLotsLast(
  rowA: EngineRow<Trade>,
  rowB: EngineRow<Trade>,
  columnId: string,
  context: { desc: boolean } = { desc: false },
): number {
  const a = Number(rowA.getValue(columnId));
  const b = Number(rowB.getValue(columnId));
  const oddA = a < 100;
  const oddB = b < 100;
  if (oddA !== oddB) return oddA ? 1 : -1;
  const result = a === b ? 0 : a > b ? 1 : -1;
  return context.desc ? -result : result;
}
oddLotsLast.handlesDirection = true;

export const filterFns = { inRange, tradeSearch };
export const sortFns = { deskPriority, oddLotsLast };
