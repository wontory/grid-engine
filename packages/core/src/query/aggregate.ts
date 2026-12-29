import type { AggregationFn, BuiltInAggregationFn } from '../types';
import { isNil, normalizeKey, toComparableNumber } from './compare';

/** Aggregations that can be updated with deltas (add/remove a value) instead of a full rescan. */
export const INVERTIBLE: ReadonlySet<BuiltInAggregationFn> = new Set(['sum', 'count', 'mean']);

export type InvertibleAggregationFn = 'sum' | 'count' | 'mean';

export function isInvertible(fn: AggregationFn): fn is InvertibleAggregationFn {
  return typeof fn === 'string' && INVERTIBLE.has(fn);
}

/** Identity of an aggregation in cache keys. */
export function aggregationKey(fn: AggregationFn): string {
  return typeof fn === 'string' ? fn : `custom:${fn.key}`;
}

/** Running state for invertible aggregations. */
export interface SumState {
  sum: number;
  /** Number of numeric values (mean denominator). */
  numeric: number;
  /** Number of rows (count). */
  rows: number;
}

export function emptySum(): SumState {
  return { sum: 0, numeric: 0, rows: 0 };
}

/** Adds (`sign` 1) or takes back (-1) a value. Strings count as rows but are never summed. */
export function addToSum(state: SumState, value: unknown, sign: 1 | -1): void {
  state.rows += sign;
  const numeric = toComparableNumber(value);
  if (numeric === undefined || typeof value === 'string') return;
  state.sum += sign * numeric;
  state.numeric += sign;
}

/** The aggregate a running state stands for; the mean of no numbers is `undefined`. */
export function finishSum(fn: InvertibleAggregationFn, state: SumState): unknown {
  if (fn === 'count') return state.rows;
  if (fn === 'sum') return state.sum;
  return state.numeric === 0 ? undefined : state.sum / state.numeric;
}

/**
 * Aggregates rows without building an intermediate values array when the aggregation allows it
 * (min, max, extent, first, last, count). Others fall back to `aggregate`.
 */
export function aggregateRows<TRow extends object>(
  fn: AggregationFn,
  rows: readonly TRow[],
  read: (row: TRow) => unknown,
): unknown {
  if (typeof fn !== 'string') return fn.aggregate(rows.map(read));
  switch (fn) {
    case 'count':
      return rows.length;
    case 'min':
    case 'max':
    case 'extent': {
      let min: unknown;
      let max: unknown;
      let minNumber = Number.POSITIVE_INFINITY;
      let maxNumber = Number.NEGATIVE_INFINITY;
      for (const row of rows) {
        const value = read(row);
        const numeric =
          typeof value === 'number'
            ? Number.isNaN(value)
              ? undefined
              : value
            : toComparableNumber(value);
        if (numeric === undefined) continue;
        if (numeric < minNumber) {
          minNumber = numeric;
          min = value;
        }
        if (numeric > maxNumber) {
          maxNumber = numeric;
          max = value;
        }
      }
      if (fn === 'min') return min;
      if (fn === 'max') return max;
      return min === undefined ? undefined : [min, max];
    }
    case 'first':
      for (const row of rows) {
        const value = read(row);
        if (!isNil(value)) return value;
      }
      return undefined;
    case 'last':
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i];
        if (row === undefined) continue;
        const value = read(row);
        if (!isNil(value)) return value;
      }
      return undefined;
    default:
      return aggregate(fn, rows.map(read));
  }
}

/**
 * Aggregates cell values. Values that are not comparable numbers are skipped by the numeric
 * aggregations, nil values by `first` and `last`; without any usable value the result is
 * `undefined` (0 for `sum`).
 */
export function aggregate(fn: AggregationFn, values: readonly unknown[]): unknown {
  if (typeof fn !== 'string') return fn.aggregate(values.slice());
  switch (fn) {
    case 'count':
      return values.length;
    case 'sum':
    case 'mean': {
      const state = emptySum();
      for (const value of values) addToSum(state, value, 1);
      return finishSum(fn, state);
    }
    case 'min':
    case 'max':
    case 'extent': {
      let min: unknown;
      let max: unknown;
      let minNumber = Number.POSITIVE_INFINITY;
      let maxNumber = Number.NEGATIVE_INFINITY;
      for (const value of values) {
        const numeric = toComparableNumber(value);
        if (numeric === undefined) continue;
        if (numeric < minNumber) {
          minNumber = numeric;
          min = value;
        }
        if (numeric > maxNumber) {
          maxNumber = numeric;
          max = value;
        }
      }
      if (fn === 'min') return min;
      if (fn === 'max') return max;
      return min === undefined ? undefined : [min, max];
    }
    case 'median': {
      const numbers = values
        .map(toComparableNumber)
        .filter((numeric): numeric is number => numeric !== undefined)
        .sort((a, b) => a - b);
      const mid = numbers.length >> 1;
      const upper = numbers[mid];
      if (upper === undefined) return undefined;
      if (numbers.length % 2 === 1) return upper;
      const lower = numbers[mid - 1];
      return lower === undefined ? undefined : (lower + upper) / 2;
    }
    case 'unique':
      return [...new Set(values.map(normalizeKey))];
    case 'uniqueCount':
      return new Set(values.map(normalizeKey)).size;
    case 'first':
      return values.find((value) => !isNil(value));
    case 'last': {
      for (let i = values.length - 1; i >= 0; i--) if (!isNil(values[i])) return values[i];
      return undefined;
    }
  }
}
