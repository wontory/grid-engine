const functionIds = new WeakMap<object, number>();
let nextFunctionId = 1;

function functionToken(fn: object): string {
  let id = functionIds.get(fn);
  if (id === undefined) {
    id = nextFunctionId;
    nextFunctionId += 1;
    functionIds.set(fn, id);
  }
  return `fn#${id}`;
}

/**
 * Deterministic serialization used for cache keys and request deduplication.
 * Functions are replaced by a per-function identity token so two different predicates never collide.
 */
export function stableSignature(value: unknown): string {
  return JSON.stringify(normalize(value));
}

function normalize(value: unknown): unknown {
  if (value === undefined) return "__undefined__";
  if (typeof value === "function") return functionToken(value);
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) return `__num:${String(value)}`;
    if (typeof value === "bigint") return `__big:${value.toString()}`;
    return value;
  }
  if (value instanceof Date) return `__date:${value.getTime()}`;
  if (Array.isArray(value)) return value.map(normalize);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    const entry: unknown = Reflect.get(value, key);
    if (entry === undefined) continue;
    out[key] = normalize(entry);
  }
  return out;
}
