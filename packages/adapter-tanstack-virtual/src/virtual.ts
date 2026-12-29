import type { ColumnView, GridEngine, PinRegion, RowId, RowView } from '@grid-engine/core';
import { defaultRangeExtractor } from '@tanstack/virtual-core';
import type { Range, VirtualItem, Virtualizer, VirtualizerOptions } from '@tanstack/virtual-core';

export type RowSizeEstimate<TData> =
  | number
  | ((row: RowView<TData> | undefined, index: number) => number);

export interface RowVirtualizerOptions<TData> {
  /** Row height estimate: a number or a function of the row (detail rows are often taller). */
  estimateSize?: RowSizeEstimate<TData>;
  /** Extra rows loaded around the visible range in remote range mode. Default `overscan`. */
  prefetch?: number;
}

/** @deprecated Use `RowVirtualizerOptions`. */
export type RowVirtualizerInput<TData> = RowVirtualizerOptions<TData>;

/**
 * Options for a row virtualizer: count, stable keys (row ids, so measured heights survive sorting
 * and expansion) and size estimates. Remote range mode loads rows as the visible range moves.
 */
export function rowVirtualizerOptions<TData, TScrollElement extends Element | Window = Element>(
  engine: GridEngine<TData>,
  options: RowVirtualizerOptions<TData> = {},
): Pick<
  VirtualizerOptions<TScrollElement, Element>,
  'count' | 'estimateSize' | 'getItemKey' | 'onChange'
> {
  const estimate = options.estimateSize ?? 36;
  const { rows } = engine.access;
  return {
    count: rows.getCount(),
    estimateSize:
      typeof estimate === 'number'
        ? () => estimate
        : (index) => estimate(rows.getByIndex(index), index),
    getItemKey: itemKeyFor(engine),
    onChange: (instance) => {
      const { startIndex, endIndex } = instance.range ?? { startIndex: 0, endIndex: -1 };
      const extra = options.prefetch ?? instance.options.overscan;
      if (endIndex >= startIndex)
        rows.ensureRange(Math.max(0, startIndex - extra), endIndex + 1 + extra);
    },
  };
}

const itemKeys = new WeakMap<object, { order: number; fn: (index: number) => string | number }>();

/**
 * One key function per row order. TanStack Virtual re-reads every key (O(rows)) whenever the
 * function changes, so it changes only when the order of rows does, not on every value update.
 */
function itemKeyFor<TData>(engine: GridEngine<TData>): (index: number) => string | number {
  const { rows } = engine.access;
  const order = rows.getOrderVersion();
  const cached = itemKeys.get(engine);
  if (cached?.order === order) return cached.fn;
  const fn = (index: number) => {
    const id = rows.getIdAt(index);
    return id === undefined ? index : id;
  };
  itemKeys.set(engine, { order, fn });
  return fn;
}

export interface ColumnVirtualizerOptions {
  /** Region virtualized horizontally. Pinned regions are usually rendered in full. Default `'center'`. */
  region?: PinRegion;
}

/** @deprecated Use `ColumnVirtualizerOptions`. */
export type ColumnVirtualizerInput = ColumnVirtualizerOptions;

/**
 * Options for a horizontal virtualizer over one pinning region. For the center region, the pinned
 * widths become padding, so item offsets already account for the left pinned columns.
 */
export function columnVirtualizerOptions<TData, TScrollElement extends Element | Window = Element>(
  engine: GridEngine<TData>,
  options: ColumnVirtualizerOptions = {},
): Pick<
  VirtualizerOptions<TScrollElement, Element>,
  'horizontal' | 'count' | 'estimateSize' | 'getItemKey' | 'paddingStart' | 'paddingEnd'
> {
  const { columns } = engine.access;
  const region = options.region ?? 'center';
  const views = columns.getRegion(region).columns;
  return {
    horizontal: true,
    count: views.length,
    estimateSize: (index) => views[index]?.size ?? 0,
    getItemKey: (index) => views[index]?.id ?? index,
    paddingStart: region === 'center' ? columns.getRegion('left').totalSize : 0,
    paddingEnd: region === 'center' ? columns.getRegion('right').totalSize : 0,
  };
}

/**
 * Keeps a framework-agnostic virtualizer in step with the engine: row count, keys and column sizes.
 * Column size or order changes re-measure. The virtualizer's own `onChange` keeps running. Returns
 * an unsubscribe function.
 */
export function bindVirtualizer<TData, TScrollElement extends Element | Window>(
  engine: GridEngine<TData>,
  virtualizer: Virtualizer<TScrollElement, Element>,
  kind:
    | { type: 'rows'; input?: RowVirtualizerOptions<TData> }
    | { type: 'columns'; input?: ColumnVirtualizerOptions },
): () => void {
  let columnsVersion = engine.getVersion().columns;
  let ownOnChange = virtualizer.options.onChange;
  let boundOnChange: typeof ownOnChange;
  const apply = () => {
    const { options } = virtualizer;
    if (kind.type === 'rows') {
      const derived = rowVirtualizerOptions<TData, TScrollElement>(engine, kind.input);
      // The options hold the handler bound last time, unless the consumer has set a new one.
      if (options.onChange !== boundOnChange) ownOnChange = options.onChange;
      boundOnChange = (instance, sync) => {
        derived.onChange?.(instance, sync);
        ownOnChange?.(instance, sync);
      };
      virtualizer.setOptions({ ...options, ...derived, onChange: boundOnChange });
    } else {
      const derived = columnVirtualizerOptions<TData, TScrollElement>(engine, kind.input);
      virtualizer.setOptions({ ...options, ...derived });
    }
    const version = engine.getVersion().columns;
    if (kind.type === 'columns' && version !== columnsVersion) {
      columnsVersion = version;
      virtualizer.measure();
    }
  };
  apply();
  const unsubscribe = engine.subscribe(apply);
  return () => {
    unsubscribe();
    const { options } = virtualizer;
    if (boundOnChange && options.onChange === boundOnChange) {
      virtualizer.setOptions({ ...options, onChange: ownOnChange });
    }
  };
}

export interface VirtualRow<TData> {
  readonly item: VirtualItem;
  readonly row: RowView<TData>;
}

export interface VirtualColumn<TData> {
  readonly item: VirtualItem;
  readonly column: ColumnView<TData>;
}

export interface GridWindow<TData> {
  readonly rows: readonly VirtualRow<TData>[];
  /** Pinned columns, always rendered. */
  readonly left: readonly ColumnView<TData>[];
  readonly center: readonly VirtualColumn<TData>[];
  readonly right: readonly ColumnView<TData>[];
  /** Columns to render for every row: left pinned, visible center, right pinned. */
  readonly columns: readonly ColumnView<TData>[];
  readonly totalWidth: number;
  readonly totalHeight: number;
  /** Cell value without materializing a cell object. */
  getValue(row: RowView<TData>, column: ColumnView<TData>): unknown;
}

/**
 * Two-dimensional window: only the visible rows × (pinned + visible center) columns. Nothing
 * outside the window is read.
 */
export function getGridWindow<TData, TScrollElement extends Element | Window>(
  engine: GridEngine<TData>,
  rowVirtualizer: Virtualizer<TScrollElement, Element>,
  columnVirtualizer: Virtualizer<TScrollElement, Element> | undefined,
): GridWindow<TData> {
  const { rows: rowAccess, columns } = engine.access;
  const rows: VirtualRow<TData>[] = [];
  for (const item of rowVirtualizer.getVirtualItems()) {
    const row = rowAccess.getByIndex(item.index);
    if (row) rows.push({ item, row });
  }
  const left = columns.getRegion('left').columns;
  const right = columns.getRegion('right').columns;
  const centerViews = columns.getRegion('center').columns;
  const center: VirtualColumn<TData>[] = [];
  if (columnVirtualizer) {
    for (const item of columnVirtualizer.getVirtualItems()) {
      const column = centerViews[item.index];
      if (column) center.push({ item, column });
    }
  }
  const visibleCenter = columnVirtualizer ? center.map((entry) => entry.column) : centerViews;
  return {
    rows,
    left,
    center,
    right,
    columns: [...left, ...visibleCenter, ...right],
    totalWidth: columns.getTotalSize(),
    totalHeight: rowVirtualizer.getTotalSize(),
    getValue: (row, column) => row.getValue(column.id),
  };
}

/**
 * Range extractor that always includes some indexes (sticky group headers, a focused row) besides
 * the visible range.
 */
export function rangeExtractorWith(
  getIndexes: () => readonly number[],
): (range: Range) => number[] {
  return (range) => {
    const indexes = new Set(defaultRangeExtractor(range));
    for (const index of getIndexes()) if (index >= 0 && index < range.count) indexes.add(index);
    return [...indexes].sort((a, b) => a - b);
  };
}

/** Index of a row id in the virtualized list (for `scrollToIndex`), or -1. */
export function indexOfRow<TData>(engine: GridEngine<TData>, id: RowId): number {
  return engine.access.rows.getIndexById(id);
}
