import type { RowStore } from "../data/store";
import { isAbortLike } from "../errors";
import type { ExpandedState, LoadState, RowId } from "../types";
import type { LoadContext, LoaderOptions } from "./loader";
import { KeyedLoader } from "./loader";

export interface ChildDataSource<TData> {
  getChildren(parentId: RowId, context: LoadContext): Promise<readonly TData[]>;
}

export interface DetailDataSource<TDetail> {
  getDetail(rowId: RowId, context: LoadContext): Promise<TDetail>;
}

export interface TreeOptions<TData> {
  /** Nested children inside each row (eager tree). */
  getSubRows?: (row: TData) => readonly TData[] | undefined;
  /** Parent reference on flat data (eager tree). */
  getParentId?: (row: TData) => RowId | null | undefined;
  /** Hint that a row has children that are not loaded yet. */
  getRowCanExpand?: (row: TData) => boolean;
  /** Loads children on demand. */
  childDataSource?: ChildDataSource<TData>;
  /** `"lazy"` loads children when a row is expanded; `"eager"` loads all after rows arrive. */
  loading?: "lazy" | "eager";
  /** Deepest level loaded eagerly. Default: unlimited. */
  eagerDepth?: number;
  loader?: LoaderOptions;
}

export interface DetailOptions<TData, TDetail> {
  /** Detail derived synchronously from the row. */
  getDetail?: (row: TData) => TDetail;
  /** Detail loaded on demand. */
  detailDataSource?: DetailDataSource<TDetail>;
  /** Which rows have a detail panel. Default: every row. */
  getRowHasDetail?: (row: TData) => boolean;
  loading?: "lazy" | "eager";
  loader?: LoaderOptions;
}

export interface ExpansionHost<TData> {
  store: RowStore<TData>;
  /** Inserts loaded children (replacing previously loaded ones). */
  replaceChildren(parentId: RowId, rows: readonly TData[]): void;
  /** Re-flattens and notifies (loading state or detail data changed). */
  refresh(): void;
  onError(error: unknown): void;
}

/**
 * Tree and detail expansion data. Expansion *state* stays with the table; this controller owns the
 * child rows and detail data, how and when they load, and their loading state.
 */
export class ExpansionController<TData, TDetail = unknown> {
  private readonly children: KeyedLoader<RowId, number>;
  private readonly details: KeyedLoader<RowId, TDetail>;
  private readonly syncDetails = new Map<RowId, { data: TData; state: LoadState<TDetail> }>();
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly host: ExpansionHost<TData>,
    private readonly tree: TreeOptions<TData> = {},
    private readonly detail: DetailOptions<TData, TDetail> | undefined = undefined,
  ) {
    this.children = new KeyedLoader<RowId, number>(tree.loader);
    this.details = new KeyedLoader<RowId, TDetail>({ maxEntries: 500, ...detail?.loader });
    const onChange = () => {
      this.host.refresh();
      for (const listener of this.listeners) listener();
    };
    this.children.subscribe(onChange);
    this.details.subscribe(onChange);
  }

  get detailEnabled(): boolean {
    return this.detail !== undefined;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  canExpand(id: RowId): boolean {
    const { store } = this.host;
    if (store.hasChildren(id)) return true;
    if (this.hasDetail(id)) return true;
    const record = store.get(id);
    if (!record) return false;
    const state = this.children.get(id);
    if (state.status === "success") return false;
    return Boolean(this.tree.childDataSource && this.tree.getRowCanExpand?.(record.data));
  }

  hasDetail(id: RowId): boolean {
    if (!this.detail) return false;
    const record = this.host.store.get(id);
    if (!record) return false;
    return this.detail.getRowHasDetail ? this.detail.getRowHasDetail(record.data) : true;
  }

  getChildrenState(id: RowId): LoadState<number> {
    return this.children.get(id);
  }

  getDetailState(id: RowId): LoadState<TDetail> {
    const record = this.host.store.get(id);
    if (record && this.detail?.getDetail && !this.detail.detailDataSource) {
      // Derived details are computed on demand and memoized per row object.
      const cached = this.syncDetails.get(id);
      if (cached && cached.data === record.data) return cached.state;
      const state = successState(this.detail.getDetail(record.data));
      this.syncDetails.set(id, { data: record.data, state });
      return state;
    }
    return this.details.get(id);
  }

  async loadChildren(id: RowId, options: { force?: boolean } = {}): Promise<void> {
    const source = this.tree.childDataSource;
    if (!source) return;
    try {
      await this.children.load(
        id,
        async (ctx) => {
          const rows = await source.getChildren(id, ctx);
          if (ctx.signal.aborted || !this.host.store.has(id)) return 0;
          this.host.replaceChildren(id, rows);
          return rows.length;
        },
        options,
      );
    } catch (error) {
      if (!isAbortLike(error)) this.host.onError(error);
    }
  }

  async loadDetail(id: RowId, options: { force?: boolean } = {}): Promise<TDetail | undefined> {
    const source = this.detail?.detailDataSource;
    if (!source) return this.getDetailState(id).data;
    try {
      return await this.details.load(id, (ctx) => source.getDetail(id, ctx), options);
    } catch (error) {
      if (!isAbortLike(error)) this.host.onError(error);
      return undefined;
    }
  }

  retryChildren(id: RowId): Promise<void> {
    return this.loadChildren(id, { force: true });
  }

  retryDetail(id: RowId): Promise<TDetail | undefined> {
    return this.loadDetail(id, { force: true });
  }

  /** Starts lazy loads for expanded rows that need data. */
  sync(expanded: ExpandedState): void {
    const { store } = this.host;
    const ids: RowId[] =
      expanded === true
        ? store.allIds()
        : Object.keys(expanded)
            .filter((key) => expanded[key])
            .map((key) => resolveId(store, key))
            .filter((id): id is RowId => id !== undefined);
    for (const id of ids) {
      const record = store.get(id);
      if (!record) continue;
      if (
        this.tree.childDataSource &&
        !store.hasChildren(id) &&
        this.children.get(id).status === "idle" &&
        this.tree.getRowCanExpand?.(record.data)
      ) {
        void this.loadChildren(id);
      }
      if (
        this.detail?.detailDataSource &&
        this.hasDetail(id) &&
        this.details.get(id).status === "idle"
      ) {
        void this.loadDetail(id);
      }
    }
  }

  /** Called after rows were inserted: runs eager loading. */
  onRowsInserted(ids: Iterable<RowId>): void {
    const { store } = this.host;
    for (const id of ids) {
      const record = store.get(id);
      if (!record) continue;
      if (
        this.tree.loading === "eager" &&
        this.tree.childDataSource &&
        record.depth < (this.tree.eagerDepth ?? Number.POSITIVE_INFINITY) &&
        (this.tree.getRowCanExpand?.(record.data) ?? true)
      ) {
        void this.loadChildren(id);
      }
      if (this.detail?.loading === "eager" && this.detail.detailDataSource && this.hasDetail(id)) {
        void this.loadDetail(id);
      }
    }
  }

  /** Parent lifecycle: forget everything about deleted rows and cancel their loads. */
  onRowsDeleted(ids: Iterable<RowId>): void {
    for (const id of ids) {
      this.children.invalidate(id);
      this.details.invalidate(id);
      this.syncDetails.delete(id);
    }
  }

  invalidateDetail(id: RowId): void {
    this.details.invalidate(id);
    this.syncDetails.delete(id);
  }

  clear(): void {
    this.children.clear();
    this.details.clear();
    this.syncDetails.clear();
  }

  destroy(): void {
    this.children.destroy();
    this.details.destroy();
    this.listeners.clear();
  }

  get stats(): {
    children: KeyedLoader<RowId, number>["stats"];
    details: KeyedLoader<RowId, TDetail>["stats"];
  } {
    return { children: this.children.stats, details: this.details.stats };
  }
}

function successState<T>(data: T): LoadState<T> {
  return { status: "success", data, error: undefined, attempts: 0, updatedAt: 0 };
}

/** Expanded state keys are strings; row ids may be numbers. */
export function resolveId<TData>(store: RowStore<TData>, key: string): RowId | undefined {
  if (store.has(key)) return key;
  const numeric = Number(key);
  if (!Number.isNaN(numeric) && store.has(numeric)) return numeric;
  return undefined;
}
