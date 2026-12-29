import { GridEngineError } from '../errors';
import type { RowId } from '../types';
import type { RowRecord } from './record';

const COMPACT_MIN_HOLES = 1024;
const EMPTY: readonly RowId[] = Object.freeze([]);

/**
 * Row storage.
 *
 * - `records` is the row id index (O(1) lookup by id).
 * - `slots` is the base order. Deletes leave a hole that is compacted lazily, so deleting is O(1)
 *   and positions stay monotonic (positions are used as the stable tiebreaker of every ordering).
 * - Child lists are kept only for rows that have children. Root rows are the rows of `slots` whose
 *   `parentId` is `null`, which avoids an O(n) root list for flat data.
 */
export class RowStore<TData> {
  readonly records = new Map<RowId, RowRecord<TData>>();
  private slots: (RowId | undefined)[] = [];
  /** Records by slot, parallel to `slots`: scans read records without an id lookup. */
  private slotRecords: (RowRecord<TData> | undefined)[] = [];
  private readonly positions = new Map<RowId, number>();
  private readonly childLists = new Map<RowId, RowId[]>();
  private holes = 0;
  private nonRootCount = 0;
  private compactionLocks = 0;
  /** Changes whenever slot numbers are reassigned (compaction, reorder, reset). */
  slotEpoch = 0;

  get size(): number {
    return this.records.size;
  }

  get slotCount(): number {
    return this.slots.length;
  }

  /** True when at least one row has a parent. */
  get hasTree(): boolean {
    return this.nonRootCount > 0;
  }

  get(id: RowId): RowRecord<TData> | undefined {
    return this.records.get(id);
  }

  /** Like `get`, for ids that must be stored; throws `NOT_FOUND` when the invariant is broken. */
  require(id: RowId): RowRecord<TData> {
    const record = this.records.get(id);
    if (record === undefined)
      throw new GridEngineError('NOT_FOUND', `No row with id "${String(id)}".`);
    return record;
  }

  has(id: RowId): boolean {
    return this.records.has(id);
  }

  position(id: RowId): number {
    return this.positions.get(id) ?? -1;
  }

  slotAt(slot: number): RowId | undefined {
    return this.slots[slot];
  }

  recordAtSlot(slot: number): RowRecord<TData> | undefined {
    return this.slotRecords[slot];
  }

  children(id: RowId): readonly RowId[] {
    return this.childLists.get(id) ?? EMPTY;
  }

  hasChildren(id: RowId): boolean {
    const list = this.childLists.get(id);
    return list !== undefined && list.length > 0;
  }

  /** Root row ids in base order. */
  rootIds(): RowId[] {
    const out: RowId[] = [];
    const tree = this.nonRootCount > 0;
    for (const record of this.slotRecords) {
      if (record === undefined) continue;
      if (tree && record.parentId !== null) continue;
      out.push(record.id);
    }
    return out;
  }

  /** All row ids in base order (roots and children). */
  allIds(): RowId[] {
    const out: RowId[] = [];
    for (let i = 0; i < this.slots.length; i++) {
      const id = this.slots[i];
      if (id !== undefined) out.push(id);
    }
    return out;
  }

  add(record: RowRecord<TData>): void {
    this.records.set(record.id, record);
    this.positions.set(record.id, this.slots.length);
    this.slots.push(record.id);
    this.slotRecords.push(record);
    if (record.parentId !== null) {
      this.nonRootCount++;
      let list = this.childLists.get(record.parentId);
      if (!list) {
        list = [];
        this.childLists.set(record.parentId, list);
      }
      list.push(record.id);
    }
  }

  /** Swaps the record of an existing row (same id, same position). */
  replace(record: RowRecord<TData>): void {
    this.records.set(record.id, record);
    const position = this.positions.get(record.id);
    if (position !== undefined) this.slotRecords[position] = record;
  }

  remove(id: RowId): RowRecord<TData> | undefined {
    const record = this.records.get(id);
    if (!record) return undefined;
    this.records.delete(id);
    const position = this.positions.get(id);
    if (position !== undefined) {
      this.slots[position] = undefined;
      this.slotRecords[position] = undefined;
      this.holes++;
    }
    this.positions.delete(id);
    if (record.parentId !== null) {
      this.nonRootCount--;
      const list = this.childLists.get(record.parentId);
      if (list) {
        // From the end: a subtree is removed last child first.
        const at = list.lastIndexOf(id);
        if (at !== -1) list.splice(at, 1);
        if (list.length === 0) this.childLists.delete(record.parentId);
      }
    }
    this.childLists.delete(id);
    return record;
  }

  /**
   * Puts a removed record back at its old position. Only valid while compaction is locked
   * (used to roll back a failed batch).
   */
  restore(record: RowRecord<TData>, position: number): void {
    this.records.set(record.id, record);
    if (position >= 0 && position < this.slots.length && this.slots[position] === undefined) {
      this.slots[position] = record.id;
      this.slotRecords[position] = record;
      this.positions.set(record.id, position);
      this.holes--;
    } else {
      this.positions.set(record.id, this.slots.length);
      this.slots.push(record.id);
      this.slotRecords.push(record);
    }
    if (record.parentId !== null) {
      this.nonRootCount++;
      let list = this.childLists.get(record.parentId);
      if (!list) {
        list = [];
        this.childLists.set(record.parentId, list);
      }
      list.push(record.id);
      list.sort((a, b) => this.position(a) - this.position(b));
    }
  }

  /** Rewrites the base order. `ids` must contain every stored id exactly once. */
  reorder(ids: readonly RowId[]): void {
    this.slots = ids.slice();
    this.slotRecords = ids.map((id) => this.records.get(id));
    this.positions.clear();
    let position = 0;
    for (const id of ids) {
      this.positions.set(id, position);
      position++;
    }
    this.holes = 0;
    for (const list of this.childLists.values()) {
      list.sort((a, b) => (this.positions.get(a) ?? 0) - (this.positions.get(b) ?? 0));
    }
    this.slotEpoch++;
  }

  lockCompaction(): void {
    this.compactionLocks++;
  }

  unlockCompaction(): void {
    this.compactionLocks--;
  }

  /** Compacts holes when they are a large share of the slots. Returns true when slots moved. */
  maybeCompact(): boolean {
    if (this.compactionLocks > 0) return false;
    if (this.holes < COMPACT_MIN_HOLES || this.holes * 4 < this.slots.length) return false;
    const next: RowId[] = [];
    const nextRecords: RowRecord<TData>[] = [];
    for (const record of this.slotRecords) {
      if (record === undefined) continue;
      this.positions.set(record.id, next.length);
      next.push(record.id);
      nextRecords.push(record);
    }
    this.slots = next;
    this.slotRecords = nextRecords;
    this.holes = 0;
    this.slotEpoch++;
    return true;
  }

  clear(): void {
    this.records.clear();
    this.positions.clear();
    this.childLists.clear();
    this.slots = [];
    this.slotRecords = [];
    this.holes = 0;
    this.nonRootCount = 0;
    this.slotEpoch++;
  }

  /** Ids of `id` and all its descendants, parents first. */
  subtree(id: RowId): RowId[] {
    const out: RowId[] = [id];
    // The array iterator re-reads `length`, so ids pushed during the loop are visited too.
    for (const current of out) {
      const list = this.childLists.get(current);
      // One by one: spreading a long child list into `push` overflows the stack.
      if (list) for (const child of list) out.push(child);
    }
    return out;
  }
}
