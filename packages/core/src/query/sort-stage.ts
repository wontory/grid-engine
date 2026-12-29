import { dependsOnAny } from '../data/columns';
import type { ColumnRegistry, CompiledColumn } from '../data/columns';
import type { RowRecord } from '../data/record';
import type { EngineContext } from '../engine/context';
import { GridEngineError } from '../errors';
import type { ColumnId, NamedComparator, RowId, SortRule, WorkerFunctionSpec } from '../types';
import {
  ASCENDING,
  compareAlphanumeric,
  compareBasic,
  compareDatetime,
  compareText,
  isNil,
  resolveComparator,
} from './compare';
import type { Comparator } from './compare';
import { CHUNK_SIZE } from './filter-stage';

export type SerializableSortingFn = 'basic' | 'text' | 'alphanumeric' | 'datetime';

/** Which values a rule places as nil: `null` and `undefined`, or none (`sortUndefined: false`). */
export type NilMode = 'nullish' | 'none';

const never = (): boolean => false;

export interface CompiledRule<TData> {
  readonly column: CompiledColumn<TData>;
  readonly desc: boolean;
  readonly nilFirst: boolean;
  readonly nilMode: NilMode;
  /** Whether a value is placed as nil (by `nilFirst`) instead of compared. */
  readonly isNil: (value: unknown) => boolean;
  /** Ascending comparison of two values (final for a comparator that handles direction). */
  readonly compare: Comparator;
  /** Built-in comparator name, when the comparator is serializable. */
  readonly builtIn: SerializableSortingFn | undefined;
  /** The column's named comparator, if any (serializable by name). */
  readonly named: NamedComparator | undefined;
  /** Worker form of the column's function comparator. */
  readonly custom: WorkerFunctionSpec | undefined;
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
  if (compare === compareBasic) return 'basic';
  if (compare === compareText) return 'text';
  if (compare === compareAlphanumeric) return 'alphanumeric';
  if (compare === compareDatetime) return 'datetime';
  return undefined;
}

/** Resolves the comparator and nil placement of every rule. `sampleIds` serve `'auto'` columns. */
export function compileSort<TData>(
  ctx: EngineContext<TData>,
  rules: readonly SortRule[],
  sampleIds: readonly RowId[],
): CompiledSort<TData> {
  const { store, columns } = ctx;
  const compiled: CompiledRule<TData>[] = rules.map((rule) => {
    const column = columns.get(rule.columnId);
    const { sortingFn, sortUndefined } = column.def;
    const desc = rule.desc ?? false;
    const named = typeof sortingFn === 'object' ? sortingFn : undefined;
    const compare =
      named?.handlesDirection === true
        ? directionalComparator(named, desc)
        : resolveComparator(sortingFn, () => {
            for (const id of sampleIds) {
              const record = store.get(id);
              if (!record) continue;
              const value = columns.readValue(column, record.data);
              if (!isNil(value)) return value;
            }
            return undefined;
          });
    const nilMode: NilMode = sortUndefined === false ? 'none' : 'nullish';
    return {
      column,
      desc,
      nilFirst:
        sortUndefined === 'first' ||
        (sortUndefined === 'high' && desc) ||
        (sortUndefined === 'low' && !desc),
      nilMode,
      isNil: nilMode === 'nullish' ? isNil : never,
      compare,
      builtIn: named ? undefined : builtInName(compare),
      named,
      custom: typeof sortingFn === 'string' ? undefined : column.def.workerSort,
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
    serializable: compiled.every(
      (rule) =>
        (rule.column.keyed && (rule.builtIn !== undefined || rule.named !== undefined)) ||
        rule.custom !== undefined,
    ),
    compareIds: (a, b) => compareRecords(store.require(a), store.require(b)),
  };
}

const DESCENDING = Object.freeze({ desc: true });

/** A direction-handling comparator for one direction; its result is final (see `compareWithNil`). */
function directionalComparator(named: NamedComparator, desc: boolean): Comparator {
  const { key } = named;
  const context = desc ? DESCENDING : ASCENDING;
  return key
    ? (a, b) => named.compare(key(a), key(b), context)
    : (a, b) => named.compare(a, b, context);
}

/** Compares two values by a rule: nil placement first, then the comparator in its direction. */
export function compareWithNil<TData>(rule: CompiledRule<TData>, a: unknown, b: unknown): number {
  const aNil = rule.isNil(a);
  const bNil = rule.isNil(b);
  if (aNil || bNil) {
    if (aNil && bNil) return 0;
    // nil placement does not flip with the direction.
    return aNil === rule.nilFirst ? -1 : 1;
  }
  const result = rule.compare(a, b);
  return rule.desc && rule.named?.handlesDirection !== true ? -result : result;
}

/** True when an update of `fields` can change the order. */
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
  if (sort.empty || first === undefined) return { ids, strategy: 'none' };
  const { store, columns, indexes } = ctx;

  const index = sort.rules.length === 1 ? indexes.sorted(first.column.id) : undefined;
  // Walking the index costs O(n) over all rows; worth it only when most rows are in the result.
  if (index && ids.length * 2 > store.size) {
    const ordered = index.ordered();
    // A directional comparator never equals the index's; nil-free rules sort fully.
    if (index.comparator() === first.compare && first.nilMode === 'nullish') {
      const wanted = new Set(ids);
      let out: RowId[] = [];
      for (const id of ordered) if (wanted.has(id)) out.push(id);
      // nil values are last in the index; reversing for desc moves them first.
      if (first.desc) reverseKeepingTies(ctx, first, out);
      // nil values now sit at the start (desc) or the end (asc); move them where the rule wants.
      if (first.desc !== first.nilFirst) {
        const isNilAt = (i: number) => {
          const id = out[i];
          return id !== undefined && isNil(columns.readValue(first.column, store.require(id).data));
        };
        let nils = 0;
        if (first.desc) {
          while (nils < out.length && isNilAt(nils)) nils++;
          if (nils > 0) out = out.slice(nils).concat(out.slice(0, nils));
        } else {
          while (nils < out.length && isNilAt(out.length - 1 - nils)) nils++;
          if (nils > 0) out = out.slice(out.length - nils).concat(out.slice(0, out.length - nils));
        }
      }
      return { ids: out, strategy: `index(${first.column.id})` };
    }
  }

  const count = ids.length;
  const extracts = sort.rules.map((rule) => ({
    rule,
    keys: new Array<unknown>(count),
    lower: rule.compare === compareText,
    toKey: rule.named?.key,
  }));
  for (let start = 0; start < count; start += CHUNK_SIZE) {
    const stop = Math.min(start + CHUNK_SIZE, count);
    for (let i = start; i < stop; i++) {
      const id = ids[i];
      // A time-sliced run can see rows deleted between chunks; they sort as nil and are pruned later.
      const record = id === undefined ? undefined : store.get(id);
      for (let rule = 0; rule < extracts.length; rule++) {
        const extract = extracts[rule];
        if (extract === undefined) continue;
        let value = record ? columns.readValue(extract.rule.column, record.data) : undefined;
        // Pre-lowercase (text) or key (named comparators) once instead of on every comparison.
        if (extract.lower) {
          if (!isNil(value)) value = String(value).toLowerCase();
        } else if (extract.toKey !== undefined && !extract.rule.isNil(value)) {
          value = extract.toKey(value);
        }
        extract.keys[i] = value;
      }
    }
    if (stop < count) yield;
  }
  const comparers = extracts.map(({ rule, keys }) => keyComparator(rule, keys));
  const order = new Array<number>(count);
  for (let i = 0; i < count; i++) order[i] = i;
  const single = comparers.length === 1 ? comparers[0] : undefined;
  if (single !== undefined) {
    order.sort((i, j) => single(i, j) || i - j);
  } else {
    order.sort((i, j) => {
      for (let rule = 0; rule < comparers.length; rule++) {
        const compare = comparers[rule];
        if (compare === undefined) continue;
        const result = compare(i, j);
        if (result !== 0) return result;
      }
      return i - j;
    });
  }
  const out = new Array<RowId>(count);
  let k = 0;
  for (const index of order) {
    const id = ids[index];
    if (id === undefined) {
      throw new GridEngineError('QUERY', `Sort permutation index ${index} is out of range.`);
    }
    out[k] = id;
    k++;
  }
  return { ids: out, strategy: 'sort' };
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
  const { named } = rule;
  if (named !== undefined) {
    // Keys are already applied.
    const context = rule.desc ? DESCENDING : ASCENDING;
    const keyed: CompiledRule<TData> = {
      ...rule,
      compare: (a, b) => named.compare(a, b, context),
    };
    return (i, j) => compareWithNil(keyed, keys[i], keys[j]);
  }
  const basic =
    rule.nilMode === 'nullish' && (rule.compare === compareBasic || rule.compare === compareText);
  if (basic) {
    let numbers = true;
    let strings = true;
    for (let i = 0; i < keys.length && (numbers || strings); i++) {
      const key = keys[i];
      if (key === null || key === undefined) continue;
      if (typeof key !== 'number' || Number.isNaN(key)) numbers = false;
      if (typeof key !== 'string') strings = false;
    }
    if (numbers) {
      const values = new Float64Array(keys.length);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        values[i] = typeof key === 'number' ? key : Number.NaN;
      }
      return (i, j) => {
        const a = values[i] ?? Number.NaN;
        const b = values[j] ?? Number.NaN;
        // Only NaN (nil) differs from itself; this runs per comparison, so no calls here.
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
        if (typeof a !== 'string' || typeof b !== 'string') {
          if (typeof a !== 'string' && typeof b !== 'string') return 0;
          return (typeof a !== 'string' ? 1 : -1) * nilSign;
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
  for (let i = 0; i <= ids.length; i++) {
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
        k++;
      }
    }
    start = i;
    previous = current;
  }
}
