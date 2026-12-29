import type { RowRecord } from '../data/record';
import type { RowId } from '../types';
import type { GroupNode } from './group-stage';

export interface DetailNode {
  readonly kind: 'detail';
  readonly id: string;
  readonly parentId: RowId;
}

export interface PlaceholderNode {
  readonly kind: 'placeholder';
  readonly id: string;
  /** Absolute index in the remote result. */
  readonly index: number;
}

export type OutputEntry<TData> = RowRecord<TData> | GroupNode | DetailNode | PlaceholderNode;

export function entryId<TData>(entry: OutputEntry<TData>): RowId {
  return entry.id;
}

/**
 * Read-only view over the visible rows. Implementations never mutate their arrays after creation,
 * which is what makes a snapshot consistent while new results are produced.
 */
export interface ResultView<TData> {
  /** Rows in the current page. */
  readonly count: number;
  /** Rows before pagination (flattened, including expanded children and detail rows). */
  readonly totalCount: number;
  /** Data rows matching the query at the root level, before grouping and expansion. */
  readonly rootCount: number;
  /** Absolute offset of the page inside the full result. */
  readonly offset: number;
  entryAt(index: number): OutputEntry<TData> | undefined;
  depthAt(index: number): number;
  /** Page-relative index of a row, or `-1`. */
  indexOf(id: RowId): number;
  /** Index of a row in the full (unpaginated) result, or `-1`. */
  absoluteIndexOf(id: RowId): number;
}

/** A result held as arrays of entries and depths. */
export class ArrayResultView<TData> implements ResultView<TData> {
  private index: Map<RowId, number> | null = null;

  constructor(
    readonly entries: readonly OutputEntry<TData>[],
    readonly depths: readonly number[],
    readonly rootCount: number,
    readonly offset: number,
    private readonly end: number,
    /**
     * Shared by views whose rows are in the same order (record swaps and page changes keep it), so
     * an unchanged order is recognized without comparing every row.
     */
    readonly layout: object = {},
  ) {}

  get count(): number {
    return this.end - this.offset;
  }

  get totalCount(): number {
    return this.entries.length;
  }

  entryAt(index: number): OutputEntry<TData> | undefined {
    if (index < 0 || index >= this.count) return undefined;
    return this.entries[this.offset + index];
  }

  depthAt(index: number): number {
    return this.depths[this.offset + index] ?? 0;
  }

  absoluteIndexOf(id: RowId): number {
    if (!this.index) {
      const map = new Map<RowId, number>();
      let i = 0;
      for (const entry of this.entries) {
        map.set(entry.id, i);
        i++;
      }
      this.index = map;
    }
    return this.index.get(id) ?? -1;
  }

  indexOf(id: RowId): number {
    const absolute = this.absoluteIndexOf(id);
    if (absolute < this.offset || absolute >= this.end) return -1;
    return absolute - this.offset;
  }

  /** Same layout with some records swapped (row updates that do not move rows). */
  withRecords(records: readonly RowRecord<TData>[]): ArrayResultView<TData> {
    const entries = this.entries.slice();
    for (const record of records) {
      const at = this.absoluteIndexOf(record.id);
      if (at !== -1) entries[at] = record;
    }
    const next = new ArrayResultView(
      entries,
      this.depths,
      this.rootCount,
      this.offset,
      this.end,
      this.layout,
    );
    next.index = this.index;
    return next;
  }

  /** Same entries, different page. */
  withPage(offset: number, end: number): ArrayResultView<TData> {
    const next = new ArrayResultView(
      this.entries,
      this.depths,
      this.rootCount,
      offset,
      end,
      this.layout,
    );
    next.index = this.index;
    return next;
  }
}

export const EMPTY_VIEW: ResultView<never> = new ArrayResultView<never>([], [], 0, 0, 0);
