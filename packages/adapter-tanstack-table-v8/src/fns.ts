/** A TanStack filter function (`FilterFn`), as far as the adapter calls it. */
export type FilterFnLike = ((
  row: unknown,
  columnId: string,
  filterValue: unknown,
  addMeta: (meta: unknown) => void,
) => unknown) & { resolveFilterValue?: (value: unknown) => unknown };

/**
 * A TanStack sort function (`SortingFn`), as far as the adapter calls it. With `handlesDirection`, it
 * receives the direction and its result is final (see "Sorts that handle the direction" in the guide).
 */
export type SortFnLike = ((
  rowA: unknown,
  rowB: unknown,
  columnId: string,
  context: { desc: boolean },
) => number) & { handlesDirection?: boolean };

export function isFilterFnLike(value: unknown): value is FilterFnLike {
  return typeof value === 'function';
}

export function isSortFnLike(value: unknown): value is SortFnLike {
  return typeof value === 'function';
}

const objectIds = new WeakMap<object, number>();
let nextObjectId = 1;

/** Per-object generation id (functions, contexts): part of engine cache keys. */
export function identityKey(value: object): number {
  let id = objectIds.get(value);
  if (id === undefined) {
    id = nextObjectId;
    nextObjectId++;
    objectIds.set(value, id);
  }
  return id;
}

/** Cache key of a filter value. */
export function valueKey(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function isProduction(): boolean {
  const process: unknown = Reflect.get(globalThis, 'process');
  const env: unknown =
    typeof process === 'object' && process !== null ? Reflect.get(process, 'env') : undefined;
  return typeof env === 'object' && env !== null && Reflect.get(env, 'NODE_ENV') === 'production';
}

const warned = new Set<string>();

/** Development-only warning, once per key. */
export function warnOnce(key: string, message: string): void {
  if (warned.has(key) || isProduction()) return;
  warned.add(key);
  console.warn(`[grid-engine] ${message}`);
}

export function noop(): void {}
