import type { NamedComparator, SortingFn } from '../types';

export type Comparator = (a: unknown, b: unknown) => number;

export function isNil(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

/** Normalizes values used as hash keys and for equality checks. */
export function normalizeKey(value: unknown): {} | null | undefined {
  if (value instanceof Date) return value.getTime();
  return value;
}

/**
 * A value as a number for ranges and numeric aggregations: numbers, numeric strings, dates (ms),
 * bigints and booleans. `undefined` for anything else, NaN and blank strings included.
 */
export function toComparableNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isNaN(value) ? undefined : value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  if (typeof value === 'boolean') return value ? 1 : 0;
  return undefined;
}

/** Orders values with `>` and `<`; dates compare by time. Returns 0 for equal values. */
export function compareBasic(a: unknown, b: unknown): number {
  const x = normalizeKey(a);
  const y = normalizeKey(b);
  if (x === y) return 0;
  // A nil operand compares through its numeric value, as the relational operator does.
  if (isNil(x) || isNil(y)) return Number(x) > Number(y) ? 1 : -1;
  return x > y ? 1 : -1;
}

/** Orders values as text, ignoring case. */
export function compareText(a: unknown, b: unknown): number {
  const x = String(a).toLowerCase();
  const y = String(b).toLowerCase();
  if (x === y) return 0;
  return x > y ? 1 : -1;
}

/** Orders dates, timestamps in ms and date strings by time. */
export function compareDatetime(a: unknown, b: unknown): number {
  const x =
    a instanceof Date ? a.getTime() : new Date(typeof a === 'string' ? a : Number(a)).getTime();
  const y =
    b instanceof Date ? b.getTime() : new Date(typeof b === 'string' ? b : Number(b)).getTime();
  if (x === y) return 0;
  return x > y ? 1 : -1;
}

const chunkPattern = /(\d+)/;

/** Natural ordering: "item2" < "item10". */
export function compareAlphanumeric(a: unknown, b: unknown): number {
  const x = String(a).toLowerCase().split(chunkPattern);
  const y = String(b).toLowerCase().split(chunkPattern);
  const length = Math.min(x.length, y.length);
  for (let i = 0; i < length; i++) {
    const left = x[i];
    const right = y[i];
    if (left === right || left === undefined || right === undefined) continue;
    const leftNumber = Number.parseInt(left, 10);
    const rightNumber = Number.parseInt(right, 10);
    if (!Number.isNaN(leftNumber) && !Number.isNaN(rightNumber))
      return leftNumber > rightNumber ? 1 : -1;
    return left > right ? 1 : -1;
  }
  return x.length - y.length;
}

/** Picks a comparator from a sample value (TanStack's `'auto'` behaves the same way). */
export function inferComparator(sample: unknown): Comparator {
  if (typeof sample === 'string') {
    return /\d/.test(sample) && Number.isNaN(Number(sample)) ? compareAlphanumeric : compareText;
  }
  if (sample instanceof Date) return compareDatetime;
  return compareBasic;
}

const ascending = new WeakMap<NamedComparator, Comparator>();
/** Context of a comparator that runs in ascending order. */
export const ASCENDING = Object.freeze({ desc: false });

/** A named comparator as an ascending value comparator (keys applied); stable per comparator. */
export function namedComparator(named: NamedComparator): Comparator {
  let compare = ascending.get(named);
  if (compare === undefined) {
    const { key } = named;
    compare = key
      ? (a, b) => named.compare(key(a), key(b), ASCENDING)
      : (a, b) => named.compare(a, b, ASCENDING);
    ascending.set(named, compare);
  }
  return compare;
}

/** The comparator of a column; `'auto'` (or none) picks one from a sample value. */
export function resolveComparator(
  sortingFn: SortingFn | undefined,
  sample: () => unknown,
): Comparator {
  if (typeof sortingFn === 'function') return sortingFn;
  if (typeof sortingFn === 'object') return namedComparator(sortingFn);
  switch (sortingFn) {
    case 'basic':
      return compareBasic;
    case 'text':
      return compareText;
    case 'alphanumeric':
      return compareAlphanumeric;
    case 'datetime':
      return compareDatetime;
    case 'auto':
    case undefined:
      return inferComparator(sample());
  }
}
