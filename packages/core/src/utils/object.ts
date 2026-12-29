export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Reads a property of an unknown value; `undefined` when it is not an object. */
export function readField(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}
