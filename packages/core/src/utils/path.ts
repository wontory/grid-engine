/** Any non-nullish value supports property reads (primitives through their wrapper objects). */
function isPropertyReadable(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && value !== undefined;
}

/** Reads `a.b.c` style paths. Keys without dots take the fast path. */
export function createKeyAccessor(key: string): (row: unknown) => unknown {
  if (!key.includes('.')) {
    return (row) => (isPropertyReadable(row) ? row[key] : undefined);
  }
  const parts = key.split('.');
  return (row) => {
    let current: unknown = row;
    for (const part of parts) {
      if (!isPropertyReadable(current)) return undefined;
      current = current[part];
    }
    return current;
  };
}

/** Top-level field a key path depends on. */
export function rootField(key: string): string {
  const dot = key.indexOf('.');
  return dot === -1 ? key : key.slice(0, dot);
}
