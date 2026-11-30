/** First index in `[lo, hi)` for which `isAfter(index)` is true (binary search on a monotonic predicate). */
export function lowerBound(lo: number, hi: number, isAfter: (index: number) => boolean): number {
  let low = lo;
  let high = hi;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (isAfter(mid)) high = mid;
    else low = mid + 1;
  }
  return low;
}

/**
 * Inserts `items` (already sorted with `compare`) into the sorted array `target`, returning a new array.
 * `T` excludes `undefined` so an `undefined` read can only mean an out-of-range index.
 */
export function mergeSorted<T extends NonNullable<unknown> | null>(
  target: readonly T[],
  items: readonly T[],
  compare: (a: T, b: T) => number,
): T[] {
  if (items.length === 0) return target.slice();
  if (items.length <= 32) {
    const out = target.slice();
    for (const item of items) {
      const at = lowerBound(0, out.length, (index) => {
        const current = out[index];
        return current !== undefined && compare(current, item) > 0;
      });
      out.splice(at, 0, item);
    }
    return out;
  }
  const out: T[] = new Array<T>(target.length + items.length);
  let i = 0;
  let j = 0;
  let k = 0;
  while (i < target.length && j < items.length) {
    const a = target[i];
    const b = items[j];
    if (a === undefined || b === undefined) break;
    if (compare(a, b) <= 0) {
      out[k] = a;
      i += 1;
    } else {
      out[k] = b;
      j += 1;
    }
    k += 1;
  }
  for (; i < target.length; i += 1, k += 1) {
    const a = target[i];
    if (a !== undefined) out[k] = a;
  }
  for (; j < items.length; j += 1, k += 1) {
    const b = items[j];
    if (b !== undefined) out[k] = b;
  }
  return out;
}

/** Returns a copy of `source` without the items for which `drop` returns true. */
export function without<T>(source: readonly T[], drop: (item: T) => boolean): T[] {
  const out: T[] = [];
  for (const item of source) {
    if (!drop(item)) out.push(item);
  }
  return out;
}
