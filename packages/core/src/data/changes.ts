import type { RowId } from '../types';
import type { RowRecord } from './record';

export interface RowUpdate<TData> {
  /** Record before the first update in this change set. */
  readonly previous: RowRecord<TData>;
  /** Top-level fields that changed, or `null` when unknown (treat as all fields). */
  fields: Set<string> | null;
}

/**
 * Net effect of one or more mutations. Inserting then deleting a row cancels out; updating an
 * inserted row is still an insert; fields of repeated updates are merged.
 */
export class ChangeSet<TData> {
  readonly inserted = new Set<RowId>();
  readonly deleted = new Map<RowId, RowRecord<TData>>();
  readonly updated = new Map<RowId, RowUpdate<TData>>();
  /** Base order was rewritten. */
  reordered = false;
  /** Everything changed (replace without diff). */
  reset = false;

  get isEmpty(): boolean {
    return (
      !this.reset &&
      !this.reordered &&
      this.inserted.size === 0 &&
      this.deleted.size === 0 &&
      this.updated.size === 0
    );
  }

  /** Inserts, deletes or reorders: anything that changes membership or base order. */
  get isStructural(): boolean {
    return this.reset || this.reordered || this.inserted.size > 0 || this.deleted.size > 0;
  }

  get size(): number {
    return this.inserted.size + this.deleted.size + this.updated.size;
  }

  recordInsert(id: RowId): void {
    this.inserted.add(id);
  }

  recordDelete(record: RowRecord<TData>): void {
    const { id } = record;
    if (this.inserted.has(id)) {
      this.inserted.delete(id);
      this.updated.delete(id);
      return;
    }
    const update = this.updated.get(id);
    if (update) {
      this.updated.delete(id);
      this.deleted.set(id, update.previous);
      return;
    }
    if (!this.deleted.has(id)) this.deleted.set(id, record);
  }

  recordUpdate(previous: RowRecord<TData>, fields: Iterable<string> | null): void {
    const { id } = previous;
    if (this.inserted.has(id)) return;
    const existing = this.updated.get(id);
    if (existing) {
      if (existing.fields === null) return;
      if (fields === null) {
        existing.fields = null;
        return;
      }
      for (const field of fields) existing.fields.add(field);
      return;
    }
    this.updated.set(id, { previous, fields: fields === null ? null : new Set(fields) });
  }

  merge(other: ChangeSet<TData>): void {
    if (other.reset) this.reset = true;
    if (other.reordered) this.reordered = true;
    for (const [, record] of other.deleted) this.recordDelete(record);
    for (const id of other.inserted) this.recordInsert(id);
    for (const [, update] of other.updated) this.recordUpdate(update.previous, update.fields);
  }

  /** Union of updated fields, or `null` when any update touched unknown fields. */
  touchedFields(): Set<string> | null {
    const out = new Set<string>();
    for (const update of this.updated.values()) {
      if (update.fields === null) return null;
      for (const field of update.fields) out.add(field);
    }
    return out;
  }

  /** Every id mentioned by this change set. */
  affectedIds(): Set<RowId> {
    const out = new Set<RowId>(this.inserted);
    for (const id of this.deleted.keys()) out.add(id);
    for (const id of this.updated.keys()) out.add(id);
    return out;
  }
}
