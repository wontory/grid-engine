import type { ChangeSet } from '../data/changes';
import type { ColumnRegistry, CompiledColumn } from '../data/columns';
import { dependsOnAny } from '../data/columns';
import type { RowRecord } from '../data/record';
import type { RowStore } from '../data/store';
import type { Comparator } from '../query/compare';
import { isNil, normalizeKey, resolveComparator, toComparableNumber } from '../query/compare';
import type { ColumnId, IndexKind, RowId } from '../types';
import { lowerBound, mergeSorted, without } from '../utils/search';

interface IndexContext<TData> {
  store: RowStore<TData>;
  columns: ColumnRegistry<TData>;
}

function valueOf<TData>(
  ctx: IndexContext<TData>,
  column: CompiledColumn<TData>,
  record: RowRecord<TData>,
) {
  return ctx.columns.readValue(column, record.data);
}

/** Value → row ids. Maintained eagerly on every commit. Answers `equals` / `in` filters. */
export class HashIndex<TData> {
  readonly kind = 'hash' as const;
  private buckets = new Map<unknown, Set<RowId>>();

  constructor(
    private readonly ctx: IndexContext<TData>,
    readonly column: CompiledColumn<TData>,
  ) {
    this.rebuild();
  }

  rebuild(): void {
    this.buckets = new Map();
    for (const record of this.ctx.store.records.values())
      this.add(record.id, valueOf(this.ctx, this.column, record));
  }

  get distinctCount(): number {
    return this.buckets.size;
  }

  lookup(value: unknown): ReadonlySet<RowId> | undefined {
    return this.buckets.get(normalizeKey(value));
  }

  apply(changes: ChangeSet<TData>): void {
    for (const [id, record] of changes.deleted)
      this.remove(id, valueOf(this.ctx, this.column, record));
    for (const [id, update] of changes.updated) {
      if (!dependsOnAny(this.column, update.fields)) continue;
      const current = this.ctx.store.get(id);
      if (!current) continue;
      const before = valueOf(this.ctx, this.column, update.prev);
      const after = valueOf(this.ctx, this.column, current);
      if (normalizeKey(before) === normalizeKey(after)) continue;
      this.remove(id, before);
      this.add(id, after);
    }
    for (const id of changes.inserted) {
      const record = this.ctx.store.get(id);
      if (record) this.add(id, valueOf(this.ctx, this.column, record));
    }
  }

  private add(id: RowId, value: unknown): void {
    const key = normalizeKey(value);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = new Set();
      this.buckets.set(key, bucket);
    }
    bucket.add(id);
  }

  private remove(id: RowId, value: unknown): void {
    const key = normalizeKey(value);
    const bucket = this.buckets.get(key);
    if (!bucket) return;
    bucket.delete(id);
    if (bucket.size === 0) this.buckets.delete(key);
  }
}

/**
 * Row ids ordered by column value (ties by base position). Maintained lazily: changes are recorded
 * and folded in on the next use, with a full rebuild when too many rows changed.
 */
export class SortedIndex<TData> {
  readonly kind = 'sorted' as const;
  private ids: RowId[] = [];
  private readonly pending = new Set<RowId>();
  private stale = true;
  private compareValues: Comparator = () => 0;
  /** All non-nil values are numbers or dates, so range lookups are valid. */
  numeric = false;
  rebuilds = 0;

  constructor(
    private readonly ctx: IndexContext<TData>,
    readonly column: CompiledColumn<TData>,
  ) {}

  invalidate(): void {
    this.stale = true;
    this.pending.clear();
  }

  apply(changes: ChangeSet<TData>): void {
    if (this.stale) return;
    if (changes.reset || changes.reordered) {
      this.invalidate();
      return;
    }
    for (const id of changes.deleted.keys()) this.pending.add(id);
    for (const id of changes.inserted) this.pending.add(id);
    for (const [id, update] of changes.updated) {
      if (dependsOnAny(this.column, update.fields)) this.pending.add(id);
    }
  }

  /** Ordered ids (ascending). Do not mutate. */
  ordered(): readonly RowId[] {
    this.ensure();
    return this.ids;
  }

  comparator(): Comparator {
    this.ensure();
    return this.compareValues;
  }

  /** Ids whose value lies within the bounds, in index order. Only valid when `numeric`. */
  range(
    min: number | undefined,
    minInclusive: boolean,
    max: number | undefined,
    maxInclusive: boolean,
  ): RowId[] {
    this.ensure();
    const { store } = this.ctx;
    const value = (index: number) => {
      const id = this.ids[index];
      if (id === undefined) return undefined;
      return toComparableNumber(valueOf(this.ctx, this.column, store.require(id)));
    };
    // Nil values sit at the end of the index; find where they start.
    const end = lowerBound(0, this.ids.length, (index) => value(index) === undefined);
    const start =
      min === undefined
        ? 0
        : lowerBound(0, end, (index) => {
            const current = value(index);
            return current !== undefined && (minInclusive ? current >= min : current > min);
          });
    const stop =
      max === undefined
        ? end
        : lowerBound(start, end, (index) => {
            const current = value(index);
            return current !== undefined && (maxInclusive ? current > max : current >= max);
          });
    return this.ids.slice(start, stop);
  }

  private compareIds = (a: RowId, b: RowId): number => {
    const { store } = this.ctx;
    const x = valueOf(this.ctx, this.column, store.require(a));
    const y = valueOf(this.ctx, this.column, store.require(b));
    const xNil = isNil(x);
    const yNil = isNil(y);
    if (xNil || yNil) {
      if (xNil && yNil) return store.position(a) - store.position(b);
      return xNil ? 1 : -1;
    }
    return this.compareValues(x, y) || store.position(a) - store.position(b);
  };

  private ensure(): void {
    const { store } = this.ctx;
    if (!this.stale && this.pending.size === 0) return;
    if (this.stale || this.pending.size * 16 > Math.max(this.ids.length, 1)) {
      this.rebuild();
      return;
    }
    const pending = this.pending;
    const kept = without(this.ids, (id) => pending.has(id));
    const added: RowId[] = [];
    for (const id of pending) if (store.has(id)) added.push(id);
    added.sort(this.compareIds);
    this.ids = mergeSorted(kept, added, this.compareIds);
    pending.clear();
  }

  private rebuild(): void {
    const { store } = this.ctx;
    const ids = store.allIds();
    let sample: unknown;
    let numeric = true;
    for (const id of ids) {
      const value = valueOf(this.ctx, this.column, store.require(id));
      if (isNil(value)) continue;
      if (sample === undefined) sample = value;
      if (typeof value !== 'number' && !(value instanceof Date)) {
        numeric = false;
        break;
      }
    }
    this.numeric = numeric;
    this.compareValues = resolveComparator(this.column.def.sortingFn, () => sample);
    ids.sort(this.compareIds);
    this.ids = ids;
    this.pending.clear();
    this.stale = false;
    this.rebuilds += 1;
  }
}

export const BLOCK_SIZE = 1024;

/**
 * Zone map: min/max of a numeric column per block of base-order slots. Range filters skip blocks
 * that cannot match and still produce ids in base order, without sorting.
 */
export class BlockIndex<TData> {
  readonly kind = 'block' as const;
  private mins = new Float64Array(0);
  private maxs = new Float64Array(0);
  private hasValues = new Uint8Array(0);
  private stale = true;
  private epoch = -1;

  constructor(
    private readonly ctx: IndexContext<TData>,
    readonly column: CompiledColumn<TData>,
  ) {}

  invalidate(): void {
    this.stale = true;
  }

  apply(changes: ChangeSet<TData>): void {
    if (changes.isStructural) {
      this.stale = true;
      return;
    }
    for (const update of changes.updated.values()) {
      if (dependsOnAny(this.column, update.fields)) {
        this.stale = true;
        return;
      }
    }
  }

  get blockCount(): number {
    this.ensure();
    return this.mins.length;
  }

  /** Root ids (in base order) of blocks that may contain values within the bounds. */
  candidates(min: number | undefined, max: number | undefined, rootsOnly: boolean): RowId[] {
    this.ensure();
    const { store } = this.ctx;
    const out: RowId[] = [];
    for (let block = 0; block < this.mins.length; block += 1) {
      if (!this.hasValues[block]) continue;
      const blockMin = this.mins[block];
      const blockMax = this.maxs[block];
      if (blockMin === undefined || blockMax === undefined) continue;
      if (min !== undefined && blockMax < min) continue;
      if (max !== undefined && blockMin > max) continue;
      const end = Math.min((block + 1) * BLOCK_SIZE, store.slotCount);
      for (let slot = block * BLOCK_SIZE; slot < end; slot += 1) {
        const record = store.recordAtSlot(slot);
        if (record === undefined) continue;
        if (rootsOnly && record.parentId !== null) continue;
        out.push(record.id);
      }
    }
    return out;
  }

  private ensure(): void {
    const { store } = this.ctx;
    if (!this.stale && this.epoch === store.slotEpoch) return;
    const blocks = Math.ceil(store.slotCount / BLOCK_SIZE);
    this.mins = new Float64Array(blocks).fill(Number.POSITIVE_INFINITY);
    this.maxs = new Float64Array(blocks).fill(Number.NEGATIVE_INFINITY);
    this.hasValues = new Uint8Array(blocks);
    for (let slot = 0; slot < store.slotCount; slot += 1) {
      const record = store.recordAtSlot(slot);
      if (record === undefined) continue;
      const value = toComparableNumber(valueOf(this.ctx, this.column, record));
      if (value === undefined) continue;
      const block = (slot / BLOCK_SIZE) | 0;
      const blockMin = this.mins[block];
      const blockMax = this.maxs[block];
      if (blockMin === undefined || blockMax === undefined) continue;
      if (value < blockMin) this.mins[block] = value;
      if (value > blockMax) this.maxs[block] = value;
      this.hasValues[block] = 1;
    }
    this.stale = false;
    this.epoch = store.slotEpoch;
  }
}

export type AnyIndex<TData> = HashIndex<TData> | SortedIndex<TData> | BlockIndex<TData>;

/** Owns every index and keeps them in step with commits. */
export class IndexManager<TData> {
  private readonly indexes = new Map<ColumnId, Map<IndexKind, AnyIndex<TData>>>();

  constructor(private readonly ctx: IndexContext<TData>) {}

  /** Creates/drops indexes to match the column definitions. */
  sync(changedColumns: ReadonlySet<ColumnId> = new Set()): void {
    const wanted = new Map<ColumnId, ReadonlySet<IndexKind>>();
    for (const column of this.ctx.columns.list()) {
      if (column.indexes.size > 0) wanted.set(column.id, column.indexes);
    }
    for (const id of this.indexes.keys()) {
      if (!wanted.has(id) || changedColumns.has(id)) this.indexes.delete(id);
    }
    for (const [id, kinds] of wanted) {
      let byKind = this.indexes.get(id);
      if (!byKind) {
        byKind = new Map();
        this.indexes.set(id, byKind);
      }
      const column = this.ctx.columns.get(id);
      for (const kind of kinds) {
        const existing = byKind.get(kind);
        if (existing && existing.column === column) continue;
        byKind.set(kind, this.create(kind, column));
      }
      for (const kind of byKind.keys()) if (!kinds.has(kind)) byKind.delete(kind);
    }
  }

  apply(changes: ChangeSet<TData>): void {
    for (const byKind of this.indexes.values()) {
      for (const index of byKind.values()) {
        if (changes.reset) {
          if (index.kind === 'hash') index.rebuild();
          else index.invalidate();
        } else {
          index.apply(changes);
        }
      }
    }
  }

  rebuildAll(): void {
    for (const byKind of this.indexes.values()) {
      for (const index of byKind.values()) {
        if (index.kind === 'hash') index.rebuild();
        else index.invalidate();
      }
    }
  }

  hash(columnId: ColumnId): HashIndex<TData> | undefined {
    const index = this.indexes.get(columnId)?.get('hash');
    return index?.kind === 'hash' ? index : undefined;
  }

  sorted(columnId: ColumnId): SortedIndex<TData> | undefined {
    const index = this.indexes.get(columnId)?.get('sorted');
    return index?.kind === 'sorted' ? index : undefined;
  }

  block(columnId: ColumnId): BlockIndex<TData> | undefined {
    const index = this.indexes.get(columnId)?.get('block');
    return index?.kind === 'block' ? index : undefined;
  }

  describe(): Array<{ columnId: ColumnId; kind: IndexKind }> {
    const out: Array<{ columnId: ColumnId; kind: IndexKind }> = [];
    for (const [columnId, byKind] of this.indexes)
      for (const kind of byKind.keys()) out.push({ columnId, kind });
    return out;
  }

  private create(kind: IndexKind, column: CompiledColumn<TData>): AnyIndex<TData> {
    switch (kind) {
      case 'hash':
        return new HashIndex(this.ctx, column);
      case 'sorted':
        return new SortedIndex(this.ctx, column);
      case 'block':
        return new BlockIndex(this.ctx, column);
    }
  }
}
