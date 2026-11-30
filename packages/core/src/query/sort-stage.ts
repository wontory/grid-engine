import type { ColumnRegistry, CompiledColumn } from "../data/columns";
import { dependsOnAny } from "../data/columns";
import type { RowRecord } from "../data/record";
import type { EngineContext } from "../engine/context";
import { GridEngineError } from "../errors";
import type { ColumnId, RowId, SortRule } from "../types";
import type { Comparator } from "./compare";
import {
  compareAlphanumeric,
  compareBasic,
  compareDatetime,
  compareText,
  isNil,
  resolveComparator,
} from "./compare";
import { CHUNK_SIZE } from "./filter-stage";

export type SerializableSortingFn = "basic" | "text" | "alphanumeric" | "datetime";

export interface CompiledRule<TData> {
  readonly column: CompiledColumn<TData>;
  readonly desc: boolean;
  readonly nilFirst: boolean;
  readonly compare: Comparator;
  /** Built-in comparator name, when the comparator is serializable. */
  readonly builtIn: SerializableSortingFn | undefined;
}

export interface CompiledSort<TData> {
  readonly rules: readonly CompiledRule<TData>[];
  readonly empty: boolean;
  readonly deps: ReadonlySet<ColumnId>;
  readonly serializable: boolean;
  /** Compares two rows by the rules, then by base position. */
  compareIds(a: RowId, b: RowId): number;
}

function builtInName(compare: Comparator): SerializableSortingFn | undefined {
  if (compare === compareBasic) return "basic";
  if (compare === compareText) return "text";
  if (compare === compareAlphanumeric) return "alphanumeric";
  if (compare === compareDatetime) return "datetime";
  return undefined;
}

export function compileSort<TData>(
  ctx: EngineContext<TData>,
  rules: readonly SortRule[],
  sampleIds: readonly RowId[],
): CompiledSort<TData> {
  const { store, columns } = ctx;
  const compiled: CompiledRule<TData>[] = rules.map((rule) => {
    const column = columns.get(rule.columnId);
    const compare = resolveComparator(column.def.sortingFn, () => {
      for (const id of sampleIds) {
        const record = store.get(id);
        if (!record) continue;
        const value = columns.readValue(column, record.data);
        if (!isNil(value)) return value;
      }
      return undefined;
    });
    return {
      column,
      desc: rule.desc ?? false,
      nilFirst: column.def.sortUndefined === "first",
      compare,
      builtIn: builtInName(compare),
    };
  });

  const compareRecords = (x: RowRecord<TData>, y: RowRecord<TData>): number => {
    for (const rule of compiled) {
      const a = columns.readValue(rule.column, x.data);
      const b = columns.readValue(rule.column, y.data);
      const result = compareWithNil(rule, a, b);
      if (result !== 0) return result;
    }
    return store.position(x.id) - store.position(y.id);
  };

  return {
    rules: compiled,
    empty: compiled.length === 0,
    deps: new Set(compiled.map((rule) => rule.column.id)),
    serializable: compiled.every((rule) => rule.column.keyed && rule.builtIn !== undefined),
    compareIds: (a, b) => compareRecords(store.require(a), store.require(b)),
  };
}

export function compareWithNil<TData>(rule: CompiledRule<TData>, a: unknown, b: unknown): number {
  const aNil = isNil(a);
  const bNil = isNil(b);
  if (aNil || bNil) {
    if (aNil && bNil) return 0;
    // nil placement does not flip with the direction.
    return aNil === rule.nilFirst ? -1 : 1;
  }
  const result = rule.compare(a, b);
  return rule.desc ? -result : result;
}

export function sortTouched<TData>(
  sort: CompiledSort<TData>,
  columns: ColumnRegistry<TData>,
  fields: ReadonlySet<string> | null,
): boolean {
  if (sort.empty) return false;
  if (fields === null) return true;
  for (const id of sort.deps) if (dependsOnAny(columns.get(id), fields)) return true;
  return false;
}

/**
 * Sorts ids (given in base order) by the rules. Keys are extracted once per row (the extraction is
 * time-sliced), then an index permutation is sorted; ties keep base order.
 */
export function* runSort<TData>(
  ctx: EngineContext<TData>,
  sort: CompiledSort<TData>,
  ids: readonly RowId[],
): Generator<void, { ids: readonly RowId[]; strategy: string }> {
  const first = sort.rules[0];
  if (sort.empty || first === undefined) return { ids, strategy: "none" };
  const { store, columns, indexes } = ctx;

  const index = sort.rules.length === 1 ? indexes.sorted(first.column.id) : undefined;
  // Walking the index costs O(n) over all rows; worth it only when most rows are in the result.
  if (index && ids.length * 2 > store.size) {
    const ordered = index.ordered();
    if (index.comparator() === first.compare && !first.nilFirst) {
      const wanted = new Set(ids);
      const out: RowId[] = [];
      for (const id of ordered) if (wanted.has(id)) out.push(id);
      if (first.desc) {
        reverseKeepingTies(ctx, first, out);
        // nil values were last in the index; reversing moved them first. Keep them last.
        let nils = 0;
        for (const id of out) {
          if (!isNil(columns.readValue(first.column, store.require(id).data))) break;
          nils += 1;
        }
        if (nils > 0) out.push(...out.splice(0, nils));
      }
      return { ids: out, strategy: `index(${first.column.id})` };
    }
  }

  const n = ids.length;
  const extracts = sort.rules.map((rule) => ({ rule, keys: new Array<unknown>(n) }));
  for (let start = 0; start < n; start += CHUNK_SIZE) {
    const stop = Math.min(start + CHUNK_SIZE, n);
    for (let i = start; i < stop; i += 1) {
      const id = ids[i];
      // A time-sliced run can see rows deleted between chunks; they sort as nil and are pruned later.
      const record = id === undefined ? undefined : store.get(id);
      for (let r = 0; r < extracts.length; r += 1) {
        const extract = extracts[r];
        if (extract === undefined) continue;
        const { rule } = extract;
        let value = record ? columns.readValue(rule.column, record.data) : undefined;
        // Pre-lowercase once instead of on every comparison.
        if (rule.compare === compareText && !isNil(value)) value = String(value).toLowerCase();
        extract.keys[i] = value;
      }
    }
    if (stop < n) yield;
  }
  const comparers = extracts.map(({ rule, keys }) => keyComparator(rule, keys));
  const order = new Array<number>(n);
  for (let i = 0; i < n; i += 1) order[i] = i;
  const single = comparers.length === 1 ? comparers[0] : undefined;
  if (single !== undefined) {
    order.sort((i, j) => single(i, j) || i - j);
  } else {
    order.sort((i, j) => {
      for (let r = 0; r < comparers.length; r += 1) {
        const compare = comparers[r];
        if (compare === undefined) continue;
        const result = compare(i, j);
        if (result !== 0) return result;
      }
      return i - j;
    });
  }
  const out = new Array<RowId>(n);
  let k = 0;
  for (const index of order) {
    const id = ids[index];
    if (id === undefined) {
      throw new GridEngineError("QUERY", `Sort permutation index ${index} is out of range.`);
    }
    out[k] = id;
    k += 1;
  }
  return { ids: out, strategy: "sort" };
}

/**
 * Index comparator specialized for the key types: numbers compare through a Float64Array and
 * strings with plain operators, avoiding per-comparison type checks. Other comparators (custom,
 * alphanumeric, datetime, mixed types) use the generic path.
 */
function keyComparator<TData>(
  rule: CompiledRule<TData>,
  keys: unknown[],
): (i: number, j: number) => number {
  const sign = rule.desc ? -1 : 1;
  const nilSign = rule.nilFirst ? -1 : 1;
  const basic = rule.compare === compareBasic || rule.compare === compareText;
  if (basic) {
    let numbers = true;
    let strings = true;
    for (let i = 0; i < keys.length && (numbers || strings); i += 1) {
      const key = keys[i];
      if (key === null || key === undefined) continue;
      if (typeof key !== "number" || Number.isNaN(key)) numbers = false;
      if (typeof key !== "string") strings = false;
    }
    if (numbers) {
      const values = new Float64Array(keys.length);
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        values[i] = typeof key === "number" ? key : Number.NaN;
      }
      return (i, j) => {
        const a = values[i] ?? Number.NaN;
        const b = values[j] ?? Number.NaN;
        if (a !== a || b !== b) {
          if (a !== a && b !== b) return 0;
          return (a !== a ? 1 : -1) * nilSign;
        }
        return a === b ? 0 : a > b ? sign : -sign;
      };
    }
    if (strings) {
      // Every non-nil key is a string here, so a non-string key is nil.
      return (i, j) => {
        const a = keys[i];
        const b = keys[j];
        if (typeof a !== "string" || typeof b !== "string") {
          if (typeof a !== "string" && typeof b !== "string") return 0;
          return (typeof a !== "string" ? 1 : -1) * nilSign;
        }
        return a === b ? 0 : a > b ? sign : -sign;
      };
    }
  }
  const effective = rule.compare === compareText ? { ...rule, compare: compareBasic } : rule;
  return (i, j) => compareWithNil(effective, keys[i], keys[j]);
}

/** Descending via the ascending index: reverse, then restore base order inside runs of equal values. */
function reverseKeepingTies<TData>(
  ctx: EngineContext<TData>,
  rule: CompiledRule<TData>,
  ids: RowId[],
): void {
  ids.reverse();
  const ascending: CompiledRule<TData> = { ...rule, desc: false };
  let start = 0;
  let previous: unknown;
  for (let i = 0; i <= ids.length; i += 1) {
    const id = ids[i];
    const current =
      id === undefined ? undefined : ctx.columns.readValue(rule.column, ctx.store.require(id).data);
    if (i > start && id !== undefined && compareWithNil(ascending, previous, current) === 0) {
      previous = current;
      continue;
    }
    if (i - start > 1) {
      let k = start;
      for (const runId of ids.slice(start, i).reverse()) {
        ids[k] = runId;
        k += 1;
      }
    }
    start = i;
    previous = current;
  }
}
