import type { ColumnRegistry, CompiledColumn } from '../data/columns';
import type { ColumnId, ColumnLayout, ColumnView, EngineColumn } from '../types';
import { lowerBound } from '../utils/search';

export type PinRegion = 'left' | 'center' | 'right';

export interface ColumnRegion<TData> {
  readonly columns: readonly ColumnView<TData>[];
  readonly totalSize: number;
}

export interface ColumnAccessor<TData = unknown> {
  /** Visible columns (left pinned + center + right pinned). */
  getCount(): number;
  getByIndex(index: number): ColumnView<TData> | undefined;
  getById(id: ColumnId): ColumnView<TData> | undefined;
  getIndexById(id: ColumnId): number;
  getRegion(region: PinRegion): ColumnRegion<TData>;
  getTotalSize(): number;
  /** Index (inside a region) of the column covering `offset`. */
  findIndexAtOffset(offset: number, region?: PinRegion): number;
  /** Replaces the engine column definitions. */
  setColumns(columns: readonly EngineColumn<TData>[]): void;
  getColumns(): readonly EngineColumn<TData>[];
  /** Applies column state owned by the table (order, visibility, pinning, sizing). */
  setLayout(layout: ColumnLayout): void;
  getLayout(): ColumnLayout;
  /** Changes whenever definitions or layout change. */
  readonly version: number;
}

/** Width in px of a column that defines no `size`. */
export const DEFAULT_COLUMN_SIZE = 150;

interface Computed<TData> {
  all: ColumnView<TData>[];
  byId: Map<ColumnId, ColumnView<TData>>;
  regions: Record<PinRegion, ColumnRegion<TData>>;
  /** Region-relative start offsets, per region. */
  starts: Record<PinRegion, number[]>;
}

/**
 * Column metadata access for virtualization: visible order, pinning regions and size offsets
 * (prefix sums, so offset → column lookups are binary searches).
 */
export class ColumnAccessorImpl<TData> implements ColumnAccessor<TData> {
  private layout: ColumnLayout = {};
  private computed: Computed<TData> | null = null;
  version = 0;

  constructor(
    private readonly registry: ColumnRegistry<TData>,
    private readonly onDefinitionsChanged: (changed: ReadonlySet<ColumnId>) => void,
    private readonly onLayoutChanged: () => void,
    private readonly defaultSize = DEFAULT_COLUMN_SIZE,
  ) {}

  getCount(): number {
    return this.compute().all.length;
  }

  getByIndex(index: number): ColumnView<TData> | undefined {
    return this.compute().all[index];
  }

  getById(id: ColumnId): ColumnView<TData> | undefined {
    return this.compute().byId.get(id);
  }

  getIndexById(id: ColumnId): number {
    return this.compute().byId.get(id)?.index ?? -1;
  }

  getRegion(region: PinRegion): ColumnRegion<TData> {
    return this.compute().regions[region];
  }

  getTotalSize(): number {
    const { regions } = this.compute();
    return regions.left.totalSize + regions.center.totalSize + regions.right.totalSize;
  }

  findIndexAtOffset(offset: number, region: PinRegion = 'center'): number {
    const { starts, regions } = this.compute();
    const list = starts[region];
    if (list.length === 0) return -1;
    if (offset >= regions[region].totalSize) return list.length - 1;
    const at = lowerBound(0, list.length, (i) => {
      const start = list[i];
      return start !== undefined && start > offset;
    });
    return Math.max(0, at - 1);
  }

  setColumns(columns: readonly EngineColumn<TData>[]): void {
    const changed = this.registry.define(columns);
    this.invalidate();
    this.onDefinitionsChanged(changed);
  }

  getColumns(): readonly EngineColumn<TData>[] {
    return this.registry.list().map((column) => column.def);
  }

  setLayout(layout: ColumnLayout): void {
    const next = { ...this.layout, ...layout };
    if (JSON.stringify(next) === JSON.stringify(this.layout)) return;
    this.layout = next;
    this.invalidate();
    this.onLayoutChanged();
  }

  getLayout(): ColumnLayout {
    return this.layout;
  }

  invalidate(): void {
    this.computed = null;
    this.version++;
  }

  private sizeOf(column: CompiledColumn<TData>): number {
    const size = this.layout.sizing?.[column.id] ?? column.def.size ?? this.defaultSize;
    const min = column.def.minSize ?? 0;
    const max = column.def.maxSize ?? Number.POSITIVE_INFINITY;
    return Math.min(max, Math.max(min, size));
  }

  private compute(): Computed<TData> {
    if (this.computed) return this.computed;
    const defined = this.registry.list();
    const byDefId = new Map(defined.map((column) => [column.id, column]));
    const order = this.layout.order ?? [];
    const ordered: CompiledColumn<TData>[] = [];
    const seen = new Set<ColumnId>();
    for (const id of order) {
      const column = byDefId.get(id);
      if (column && !seen.has(id)) {
        ordered.push(column);
        seen.add(id);
      }
    }
    for (const column of defined) if (!seen.has(column.id)) ordered.push(column);

    const visible = ordered.filter((column) => this.layout.visibility?.[column.id] !== false);
    const left = this.layout.pinning?.left ?? [];
    const right = this.layout.pinning?.right ?? [];
    const visibleById = new Map(visible.map((column) => [column.id, column]));
    const leftColumns = left
      .map((id) => visibleById.get(id))
      .filter((column): column is CompiledColumn<TData> => column !== undefined);
    const rightColumns = right
      .map((id) => visibleById.get(id))
      .filter((column): column is CompiledColumn<TData> => column !== undefined);
    const pinned = new Set([...leftColumns, ...rightColumns].map((column) => column.id));
    const centerColumns = visible.filter((column) => !pinned.has(column.id));

    const all: ColumnView<TData>[] = [];
    const byId = new Map<ColumnId, ColumnView<TData>>();
    const starts: Record<PinRegion, number[]> = { left: [], center: [], right: [] };
    const build = (columns: CompiledColumn<TData>[], region: PinRegion): ColumnRegion<TData> => {
      const views: ColumnView<TData>[] = [];
      let offset = 0;
      columns.forEach((column, regionIndex) => {
        const size = this.sizeOf(column);
        const view: ColumnView<TData> = {
          id: column.id,
          index: all.length,
          regionIndex,
          pinned: region === 'center' ? false : region,
          size,
          start: offset,
          column: column.def,
        };
        starts[region].push(offset);
        offset += size;
        views.push(view);
        all.push(view);
        byId.set(view.id, view);
      });
      return { columns: views, totalSize: offset };
    };
    const regions = {
      left: build(leftColumns, 'left'),
      center: build(centerColumns, 'center'),
      right: build(rightColumns, 'right'),
    };
    this.computed = { all, byId, regions, starts };
    return this.computed;
  }
}
