import { GridEngineError } from '@grid-engine/core';
import type { GridEngine, RowView } from '@grid-engine/core';

import { createEngineOriginal } from './markers';
import type { EngineRowData } from './markers';

/** The row fields the builder reads or writes; TanStack rows of v8 and v9 both satisfy it. */
export interface RowLike {
  readonly id: string;
  groupingColumnId?: string;
  groupingValue?: unknown;
}

export interface RowModelLike<TRow> {
  rows: TRow[];
  flatRows: TRow[];
  rowsById: Record<string, TRow>;
}

/** Creates one table row: `createRow` (v8) / `constructRow` (v9) bound to the table. */
export type CreateRowFn<TData, TRow> = (
  id: string,
  original: EngineRowData<TData>,
  rowIndex: number,
  depth: number,
  parentId: string | undefined,
) => TRow;

interface CachedRow<TRow> {
  row: TRow;
  depth: number;
  parentId: string | undefined;
}

/**
 * Builds a TanStack row model from the engine result (Optimized Row Model Path).
 *
 * - Only rows of the current (filtered, sorted, grouped, expanded, paginated) result are created.
 * - Row objects are reused across results while their data object, depth and parent are
 *   unchanged: an update of one row creates one row object, and re-sorting creates none.
 *   As in TanStack's own core rows, `row.index` is fixed at creation; use `row.id` for identity.
 * - Group, detail and placeholder rows get a marker `original` (see `getEngineRowView`).
 */
export function createEngineRowModelBuilder<TData, TRow extends RowLike>(
  engine: GridEngine<TData>,
  createRow: CreateRowFn<TData, TRow>,
  beforeRead?: () => void,
): () => RowModelLike<TRow> {
  let cache = new WeakMap<object, CachedRow<TRow>>();
  let groupCache = new Map<string, CachedRow<TRow> & { view: RowView<TData> }>();
  let lastVersion = '';
  let model: RowModelLike<TRow> = { rows: [], flatRows: [], rowsById: {} };
  let columnsVersion = -1;

  return () => {
    beforeRead?.();
    const version = engine.getVersion();
    const key = `${version.result}:${version.columns}`;
    if (key === lastVersion) return model;
    lastVersion = key;
    if (version.columns !== columnsVersion) {
      // Accessors may have changed: cached rows hold value caches keyed by column id.
      columnsVersion = version.columns;
      cache = new WeakMap();
      groupCache = new Map();
    }

    const { rows: accessor } = engine.access;
    const count = accessor.getCount();
    const rows: TRow[] = Array.from({ length: count });
    // Prototype-free, so ids such as "constructor" never resolve to inherited members.
    const rowsById: Record<string, TRow> = Object.create(null);
    const nextGroups = new Map<string, CachedRow<TRow> & { view: RowView<TData> }>();
    const parents: TRow[] = [];

    for (let i = 0; i < count; i++) {
      const view = accessor.getByIndex(i);
      if (view === undefined)
        throw new GridEngineError('NOT_FOUND', `Missing engine row at index ${i} of ${count}.`);
      const id = String(view.id);
      const depth = view.depth;
      const data = view.data;
      while (parents.length > depth) parents.pop();
      const parentId = parents[parents.length - 1]?.id;
      let row: TRow;
      if (view.kind === 'data' && typeof data === 'object' && data !== null) {
        const cached = cache.get(data);
        if (cached && cached.depth === depth && cached.parentId === parentId) {
          row = cached.row;
        } else {
          row = createRow(id, data, i, depth, parentId);
          cache.set(data, { row, depth, parentId });
        }
      } else if (view.kind === 'group') {
        const cached = groupCache.get(id);
        if (cached && cached.view === view && cached.depth === depth) {
          row = cached.row;
        } else {
          row = createRow(id, createEngineOriginal(view), i, depth, parentId);
          // Public row fields that mark a grouped row (what TanStack's grouped model sets as well).
          row.groupingColumnId = view.groupingColumnId;
          row.groupingValue = view.groupingValue;
        }
        nextGroups.set(id, { row, depth, parentId, view });
      } else {
        const original =
          view.kind === 'data' && data !== undefined ? data : createEngineOriginal(view);
        row = createRow(id, original, i, depth, parentId);
      }
      rows[i] = row;
      rowsById[id] = row;
      parents.push(row);
    }
    groupCache = nextGroups;
    model = { rows, flatRows: rows, rowsById };
    return model;
  };
}

/**
 * A core row model that can move to another engine. A table asks for its row model once and keeps
 * it, so a table that outlives its engine would go on showing the rows of the old one.
 */
export class RowModelSource<TTable, TModel> {
  private create: ((table: TTable) => () => TModel) | undefined;

  /** Sets the row model to read from now on. */
  set(create: (table: TTable) => () => TModel): void {
    this.create = create;
  }

  readonly rowModel = (table: TTable): (() => TModel) => {
    let current: ((table: TTable) => () => TModel) | undefined;
    let read: (() => TModel) | undefined;
    return () => {
      if (!this.create) throw new GridEngineError('INVALID_STATE', 'No row model has been set.');
      if (!read || current !== this.create) {
        current = this.create;
        read = this.create(table);
      }
      return read();
    };
  };
}
