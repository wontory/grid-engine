import type { ColumnRegistry } from "../data/columns";
import type { OutputEntry } from "../query/result";
import type { ColumnId, RowId, RowKind, RowView } from "../types";

export interface RowViewHost<TData> {
  readonly columns: ColumnRegistry<TData>;
  isExpanded(id: RowId): boolean;
  canExpand(id: RowId): boolean;
}

const EMPTY_IDS: readonly RowId[] = Object.freeze([]);

/**
 * Lazily materialized row: created only when a row is actually accessed, never for the whole
 * result. Expansion flags are read live from the host.
 */
export class RowViewImpl<TData> implements RowView<TData> {
  constructor(
    private readonly host: RowViewHost<TData>,
    readonly entry: OutputEntry<TData>,
    readonly index: number,
    readonly depth: number,
  ) {}

  get id(): RowId {
    return this.entry.id;
  }

  get kind(): RowKind {
    return this.entry.kind;
  }

  get parentId(): RowId | null {
    const entry = this.entry;
    switch (entry.kind) {
      case "data":
      case "group":
      case "detail":
        return entry.parentId;
      case "placeholder":
        return null;
    }
  }

  get data(): TData | undefined {
    return this.entry.kind === "data" ? this.entry.data : undefined;
  }

  get version(): number {
    return this.entry.kind === "data" ? this.entry.version : 0;
  }

  get groupingColumnId(): ColumnId | undefined {
    return this.entry.kind === "group" ? this.entry.columnId : undefined;
  }

  get groupingValue(): unknown {
    return this.entry.kind === "group" ? this.entry.value : undefined;
  }

  get leafCount(): number {
    return this.entry.kind === "group" ? this.entry.leafIds.length : 0;
  }

  get leafIds(): readonly RowId[] {
    return this.entry.kind === "group" ? this.entry.leafIds : EMPTY_IDS;
  }

  get aggregates(): Readonly<Record<ColumnId, unknown>> | undefined {
    return this.entry.kind === "group" ? this.entry.aggregates : undefined;
  }

  get canExpand(): boolean {
    const entry = this.entry;
    if (entry.kind === "group") return true;
    if (entry.kind !== "data") return false;
    return this.host.canExpand(entry.id);
  }

  get isExpanded(): boolean {
    const entry = this.entry;
    if (entry.kind !== "data" && entry.kind !== "group") return false;
    return this.host.isExpanded(entry.id);
  }

  getValue(columnId: ColumnId): unknown {
    const entry = this.entry;
    switch (entry.kind) {
      case "data":
        return this.host.columns.getValue(entry, columnId);
      case "group":
        return columnId === entry.columnId ? entry.value : entry.aggregates[columnId];
      default:
        return undefined;
    }
  }
}

/** Keeps one view per (entry, index) so repeated reads return the same object. */
export class RowViewCache<TData> {
  private views = new WeakMap<object, RowViewImpl<TData>>();

  constructor(private readonly host: RowViewHost<TData>) {}

  get(entry: OutputEntry<TData>, index: number, depth: number): RowViewImpl<TData> {
    const cached = this.views.get(entry);
    if (cached && cached.index === index && cached.depth === depth) return cached;
    const view = new RowViewImpl(this.host, entry, index, depth);
    this.views.set(entry, view);
    return view;
  }

  clear(): void {
    this.views = new WeakMap();
  }
}
