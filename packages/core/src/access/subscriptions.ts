import type { ChangeSet } from '../data/changes';
import type { ColumnRegistry } from '../data/columns';
import type { RowStore } from '../data/store';
import type { Metrics } from '../engine/metrics';
import type { ColumnId, RowId } from '../types';

type Listener = () => void;

/**
 * Fine-grained subscriptions: per row and per cell. Cell listeners fire only when the cell value
 * actually changed (compared with `Object.is`), so derived columns are handled precisely too.
 */
export class SubscriptionHub<TData> {
  private readonly rows = new Map<RowId, Set<Listener>>();
  private readonly cells = new Map<RowId, Map<ColumnId, Set<Listener>>>();

  constructor(
    private readonly store: RowStore<TData>,
    private readonly columns: ColumnRegistry<TData>,
    private readonly metrics: Metrics,
  ) {}

  get size(): number {
    return this.rows.size + this.cells.size;
  }

  subscribeRow(id: RowId, listener: Listener): () => void {
    let set = this.rows.get(id);
    if (!set) {
      set = new Set();
      this.rows.set(id, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0 && this.rows.get(id) === set) this.rows.delete(id);
    };
  }

  subscribeCell(id: RowId, columnId: ColumnId, listener: Listener): () => void {
    let byColumn = this.cells.get(id);
    if (!byColumn) {
      byColumn = new Map();
      this.cells.set(id, byColumn);
    }
    let set = byColumn.get(columnId);
    if (!set) {
      set = new Set();
      byColumn.set(columnId, set);
    }
    set.add(listener);
    const columnMap = byColumn;
    const listeners = set;
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) columnMap.delete(columnId);
      if (columnMap.size === 0 && this.cells.get(id) === columnMap) this.cells.delete(id);
    };
  }

  /** Notifies row and cell listeners affected by a commit. */
  notify(changes: ChangeSet<TData>): void {
    if (this.rows.size === 0 && this.cells.size === 0) return;
    const fire = (listeners: Set<Listener> | undefined, kind: 'rows' | 'cells') => {
      if (!listeners) return;
      for (const listener of Array.from(listeners)) {
        this.metrics.data.notifications[kind]++;
        listener();
      }
    };
    const everything = changes.reset || changes.reordered;
    if (everything) {
      for (const set of this.rows.values()) fire(set, 'rows');
      for (const byColumn of this.cells.values())
        for (const set of byColumn.values()) fire(set, 'cells');
      return;
    }
    const affected = changes.affectedIds();
    const small = affected.size < this.rows.size + this.cells.size;
    const ids = small ? affected : new Set([...this.rows.keys(), ...this.cells.keys()]);
    for (const id of ids) {
      if (!affected.has(id)) continue;
      fire(this.rows.get(id), 'rows');
      const byColumn = this.cells.get(id);
      if (!byColumn) continue;
      const update = changes.updated.get(id);
      const current = this.store.get(id);
      for (const [columnId, set] of byColumn) {
        if (update && current) {
          const column = this.columns.get(columnId);
          const before = this.columns.readValue(column, update.previous.data);
          const after = this.columns.readValue(column, current.data);
          if (Object.is(before, after)) continue;
        }
        fire(set, 'cells');
      }
    }
  }

  clear(): void {
    this.rows.clear();
    this.cells.clear();
  }
}
