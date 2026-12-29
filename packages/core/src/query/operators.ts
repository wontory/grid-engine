import type { FilterOperator } from '../types';
import { isNil, normalizeKey, toComparableNumber } from './compare';

// Pure filter matching shared by the main thread and the worker runtime. Must not close over any
// engine state.

/** Operator of a filter without one: `contains` for text, a range or list for arrays, else `equals`. */
export function inferOperator(value: unknown): FilterOperator {
  if (typeof value === 'string') return 'contains';
  if (Array.isArray(value)) {
    const looksLikeRange =
      value.length === 2 &&
      value.every(
        (entry) => isNil(entry) || entry === '' || toComparableNumber(entry) !== undefined,
      );
    return looksLikeRange ? 'between' : 'in';
  }
  return 'equals';
}

function isEmptyValue(value: unknown): boolean {
  return isNil(value) || value === '' || (Array.isArray(value) && value.length === 0);
}

function text(value: unknown, caseSensitive: boolean): string {
  const out = isNil(value) ? '' : String(value);
  return caseSensitive ? out : out.toLowerCase();
}

function boundOf(value: unknown): number | undefined {
  if (isNil(value) || value === '') return undefined;
  return toComparableNumber(value);
}

export interface PreparedFilter {
  readonly operator: FilterOperator;
  readonly value: unknown;
  readonly caseSensitive: boolean;
  readonly text: string;
  readonly number: number | undefined;
  readonly min: number | undefined;
  readonly max: number | undefined;
  readonly set: ReadonlySet<unknown> | undefined;
}

/** Prepares filter values once (lower-casing, sets for `in`) so matching stays cheap per row. */
export function prepareFilter(
  operator: FilterOperator,
  value: unknown,
  caseSensitive = false,
): PreparedFilter {
  const range = Array.isArray(value) ? value : [];
  return {
    operator,
    value: normalizeKey(value),
    caseSensitive,
    text: text(value, caseSensitive),
    number: toComparableNumber(value),
    min: boundOf(range[0]),
    max: boundOf(range[1]),
    set: Array.isArray(value) ? new Set(value.map(normalizeKey)) : undefined,
  };
}

/** Whether a cell value passes a prepared filter. */
export function matchPrepared(filter: PreparedFilter, cell: unknown): boolean {
  switch (filter.operator) {
    case 'equals':
      return normalizeKey(cell) === filter.value;
    case 'notEquals':
      return normalizeKey(cell) !== filter.value;
    case 'contains':
      return text(cell, filter.caseSensitive).includes(filter.text);
    case 'notContains':
      return !text(cell, filter.caseSensitive).includes(filter.text);
    case 'startsWith':
      return text(cell, filter.caseSensitive).startsWith(filter.text);
    case 'endsWith':
      return text(cell, filter.caseSensitive).endsWith(filter.text);
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const numeric = toComparableNumber(cell);
      if (numeric === undefined || filter.number === undefined) return false;
      if (filter.operator === 'gt') return numeric > filter.number;
      if (filter.operator === 'gte') return numeric >= filter.number;
      if (filter.operator === 'lt') return numeric < filter.number;
      return numeric <= filter.number;
    }
    case 'between': {
      const numeric = toComparableNumber(cell);
      if (numeric === undefined) return false;
      if (filter.min !== undefined && numeric < filter.min) return false;
      if (filter.max !== undefined && numeric > filter.max) return false;
      return true;
    }
    case 'in':
      return filter.set ? filter.set.has(normalizeKey(cell)) : normalizeKey(cell) === filter.value;
    case 'notIn':
      return filter.set ? !filter.set.has(normalizeKey(cell)) : normalizeKey(cell) !== filter.value;
    case 'isEmpty':
      return isEmptyValue(cell);
    case 'isNotEmpty':
      return !isEmptyValue(cell);
    case 'arrIncludes':
      return Array.isArray(cell) && cell.some((entry) => normalizeKey(entry) === filter.value);
  }
}

/** True when the filter does not restrict anything (TanStack removes such filters too). */
export function isNoopFilter(operator: FilterOperator, value: unknown): boolean {
  if (operator === 'isEmpty' || operator === 'isNotEmpty') return false;
  if (value === undefined) return true;
  if (typeof value === 'string' && value === '' && operator !== 'equals') return true;
  if (operator === 'between' && Array.isArray(value)) {
    return value.every((entry) => isNil(entry) || entry === '');
  }
  return false;
}

/** Whether any cell contains `needle`, which must be lower-case unless `caseSensitive`. */
export function matchGlobal(
  cells: readonly unknown[],
  needle: string,
  caseSensitive: boolean,
): boolean {
  for (const cell of cells) {
    if (isNil(cell)) continue;
    const haystack = caseSensitive ? String(cell) : String(cell).toLowerCase();
    if (haystack.includes(needle)) return true;
  }
  return false;
}
