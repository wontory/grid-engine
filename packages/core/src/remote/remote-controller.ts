import { LruCache } from '../cache/lru';
import type { ChangeSet } from '../data/changes';
import type { RowRecord } from '../data/record';
import type { RowStore } from '../data/store';
import type { Metrics } from '../engine/metrics';
import { cancelledError, GridEngineError, isAbortLike } from '../errors';
import { normalizeQuery, toRemoteQuery } from '../query/normalize';
import type { NormalizedQuery } from '../query/normalize';
import type { OutputEntry, PlaceholderNode, ResultView } from '../query/result';
import type { ColumnId, EngineQuery, RemoteQuery, RemoteStage, RowId } from '../types';
import { stableSignature } from '../utils/signature';

export interface DataSourceCapabilities {
  filtering?: boolean;
  globalFilter?: boolean;
  sorting?: boolean;
  pagination?: boolean;
  /** The source returns group aggregates (`FetchResult.aggregates`). */
  aggregation?: boolean;
}

export interface FetchContext {
  readonly requestId: string;
  readonly signal: AbortSignal;
  /** Requested rows `[start, end)` in range mode. */
  readonly range?: { start: number; end: number };
}

export interface FetchResult<TData> {
  rows: readonly TData[];
  /** Rows matching the remote query (before remote pagination). */
  totalCount?: number;
  /** Aggregates by group id (`column:value>column:value`). */
  aggregates?: Readonly<Record<string, Readonly<Record<ColumnId, unknown>>>>;
}

export interface DataSource<TData> {
  capabilities?: DataSourceCapabilities;
  fetch(query: RemoteQuery, context: FetchContext): Promise<FetchResult<TData>>;
  cancel?(requestId: string): void;
}

export interface RemoteOptions<TData> {
  dataSource: DataSource<TData>;
  /** `'all'` loads the whole remote result into the engine; `'range'` loads blocks on demand. */
  mode?: 'all' | 'range';
  blockSize?: number;
  /** Blocks kept in range mode (LRU). */
  maxBlocks?: number;
  /** Remote results kept in `'all'` mode (LRU). */
  cacheSize?: number;
  /** How long a cached result is reused without refetching (ms). Default 30s. */
  staleTime?: number;
}

export interface RemoteHost<TData> {
  store: RowStore<TData>;
  metrics: Metrics;
  getRowId(row: TData, index: number): RowId;
  /** Replaces the engine data with a remote result (keyed diff). */
  replaceData(rows: readonly TData[]): void;
  /** Inserts or updates rows loaded for range blocks; removes evicted ones. */
  mergeRows(rows: readonly TData[], evicted: readonly RowId[], startIndex: number): void;
  onLoaded(): void;
  onStatus(loading: boolean): void;
  onError(error: unknown): void;
}

export interface QuerySplit<TData> {
  remote: RemoteQuery;
  remoteKey: string;
  local: NormalizedQuery<TData>;
}

interface Flight {
  key: string;
  controller: AbortController;
  requestId: string;
  promise: Promise<void>;
}

/** Loaded rows of range mode. Replaced as a whole, so views that hold a block never change. */
interface Block<TData> {
  readonly ids: readonly RowId[];
  /** The rows by position; `undefined` once a row was deleted. */
  readonly records: readonly (RowRecord<TData> | undefined)[];
}

interface CachedResult<TData> {
  result: FetchResult<TData>;
  at: number;
}

/**
 * Remote data: decides which stages the data source runs, fetches with deduplication, caching,
 * cancellation and stale-response protection, and feeds results into the engine.
 */
export class RemoteController<TData> {
  readonly mode: 'all' | 'range';
  private readonly cache: LruCache<CachedResult<TData>>;
  private flight: Flight | undefined;
  private loadedKey: string | undefined;
  private generation = 0;
  private seq = 0;
  totalCount: number | undefined;
  aggregates: ReadonlyMap<string, Readonly<Record<ColumnId, unknown>>> | undefined;

  // The fields below are used in range mode only.
  private rangeKey: string | undefined;
  private rangeQuery: RemoteQuery | undefined;
  private readonly blocks = new Map<number, Block<TData>>();
  private readonly blockFlights = new Map<number, Flight>();
  /** Shared with the views; replaced (never cleared) when the rows are dropped. */
  private placeholders = new Map<number, PlaceholderNode>();
  /** Replaced whenever the sequence of row ids changes (see `ResultView.layout`). */
  private layout: object = {};

  constructor(
    private readonly host: RemoteHost<TData>,
    private readonly options: RemoteOptions<TData>,
  ) {
    this.mode = options.mode ?? 'all';
    this.cache = new LruCache({ maxEntries: options.cacheSize ?? 20 });
  }

  get capabilities(): DataSourceCapabilities {
    return this.options.dataSource.capabilities ?? {};
  }

  get loading(): boolean {
    return this.flight !== undefined || this.blockFlights.size > 0;
  }

  /** Splits a query into the part sent to the data source and the part processed locally. */
  split(query: NormalizedQuery<TData>): QuerySplit<TData> {
    const { capabilities } = this;
    const overrides = query.remoteOverrides;
    const range = this.mode === 'range';
    const wants = (stage: RemoteStage, capable: boolean | undefined) =>
      overrides[stage] ?? (range ? true : Boolean(capable));
    const stages = new Set<RemoteStage>();
    if (wants('filtering', capabilities.filtering) && query.filters.length > 0)
      stages.add('filtering');
    if (wants('globalFilter', capabilities.globalFilter) && query.globalFilter)
      stages.add('globalFilter');
    if (wants('sorting', capabilities.sorting) && query.sorting.length > 0) stages.add('sorting');
    if (wants('aggregation', capabilities.aggregation) && query.grouping.length > 0)
      stages.add('aggregation');
    // Remote pagination is only correct when nothing that changes membership or order runs locally.
    const localFilter =
      (query.filters.length > 0 && !stages.has('filtering')) ||
      (query.globalFilter && !stages.has('globalFilter')) ||
      query.customFilters.length > 0;
    const localSort = query.sorting.length > 0 && !stages.has('sorting');
    if (
      !range &&
      query.pagination &&
      wants('pagination', capabilities.pagination) &&
      !localFilter &&
      !localSort &&
      query.grouping.length === 0
    ) {
      stages.add('pagination');
    }

    const full = toRemoteQuery(query);
    const remote: RemoteQuery = {
      filters: stages.has('filtering') ? full.filters : [],
      globalFilter: stages.has('globalFilter') ? full.globalFilter : undefined,
      sorting: stages.has('sorting') ? full.sorting : [],
      grouping: stages.has('aggregation') ? full.grouping : [],
      pagination: stages.has('pagination') ? full.pagination : undefined,
      projection: full.projection,
    };
    const raw = query.raw;
    const localRaw: EngineQuery<TData> = {
      ...raw,
      filters: stages.has('filtering') ? [] : raw.filters,
      globalFilter: stages.has('globalFilter') ? undefined : raw.globalFilter,
      sorting: stages.has('sorting') ? [] : raw.sorting,
      pagination: stages.has('pagination') ? undefined : raw.pagination,
    };
    return { remote, remoteKey: stableSignature(remote), local: normalizeQuery(localRaw) };
  }

  /** Makes sure the data for `split` is loaded, from the cache when it is fresh. */
  sync(split: QuerySplit<TData>): void {
    if (this.mode === 'range') {
      this.syncRange(split);
      return;
    }
    if (split.remoteKey === this.loadedKey && this.isFresh(split.remoteKey)) {
      // Back to the data already shown: a request for another query still in flight is obsolete.
      if (this.flight) {
        this.cancelFlight();
        this.generation++;
        this.host.onStatus(this.loading);
      }
      return;
    }
    const cached = this.cache.peek(split.remoteKey);
    if (cached && this.isFresh(split.remoteKey)) {
      this.host.metrics.data.remote.cacheHits++;
      this.cancelFlight();
      this.generation++;
      this.apply(split.remoteKey, cached.result);
      this.host.onStatus(this.loading);
      return;
    }
    if (this.flight?.key === split.remoteKey) {
      this.host.metrics.data.remote.deduped++;
      return;
    }
    this.cancelFlight();
    this.generation++;
    const generation = this.generation;
    const controller = new AbortController();
    const requestId = this.nextRequestId();
    this.host.metrics.data.remote.requests++;
    this.host.metrics.data.queries.remote++;
    const promise = this.options.dataSource
      .fetch(split.remote, { requestId, signal: controller.signal })
      .then((result) => {
        if (generation !== this.generation || controller.signal.aborted) {
          this.host.metrics.data.remote.staleDiscards++;
          return;
        }
        this.flight = undefined;
        this.cache.set(split.remoteKey, { result, at: Date.now() });
        this.apply(split.remoteKey, result);
        this.host.onStatus(this.loading);
      })
      .catch((error: unknown) => {
        if (generation !== this.generation) return;
        this.flight = undefined;
        this.host.onStatus(this.loading);
        if (!isAbortLike(error) && !controller.signal.aborted) {
          this.host.onError(
            new GridEngineError('DATA_SOURCE', 'The data source request failed.', { cause: error }),
          );
        }
      });
    this.flight = { key: split.remoteKey, controller, requestId, promise };
    this.host.onStatus(true);
  }

  /** Waits until no request is in flight, including those started meanwhile. */
  async whenIdle(): Promise<void> {
    while (this.flight || this.blockFlights.size > 0) {
      await Promise.all([
        this.flight?.promise,
        ...[...this.blockFlights.values()].map((flight) => flight.promise),
      ]);
    }
  }

  destroy(): void {
    this.cancelFlight();
    for (const flight of this.blockFlights.values()) flight.controller.abort(cancelledError());
    this.blockFlights.clear();
    this.cache.clear();
  }

  // ---------- range mode ----------

  get blockSize(): number {
    return this.options.blockSize ?? 100;
  }

  /** Loads the blocks covering `[start, end)`. */
  ensureRange(start: number, end: number): void {
    if (this.mode !== 'range' || !this.rangeQuery) return;
    const size = this.blockSize;
    const last = this.totalCount === undefined ? start : Math.min(end, this.totalCount) - 1;
    for (
      let block = Math.floor(Math.max(0, start) / size);
      block <= Math.floor(Math.max(0, last) / size);
      block++
    ) {
      this.loadBlock(block);
    }
  }

  /** The loaded rows as they are now. Costs one map entry per loaded block, not per row. */
  view(): ResultView<TData> {
    return new RangeResultView(
      new Map(this.blocks),
      this.blockSize,
      this.totalCount ?? 0,
      this.placeholders,
      this.layout,
    );
  }

  /** Takes over the new records of loaded rows after a commit. */
  applyChanges(changes: ChangeSet<TData>): void {
    const everything = changes.reset || changes.reordered;
    const touched = (id: RowId) =>
      changes.updated.has(id) || changes.inserted.has(id) || changes.deleted.has(id);
    for (const [index, block] of this.blocks) {
      if (!everything && !block.ids.some(touched)) continue;
      const next = this.blockOf(block.ids);
      // A row that was deleted (or came back) turns into a placeholder (or out of one).
      if (
        next.records.some(
          (record, i) => (record === undefined) !== (block.records[i] === undefined),
        )
      )
        this.layout = {};
      // Keeps the position in the map, which is the eviction order.
      this.blocks.set(index, next);
    }
  }

  private blockOf(ids: readonly RowId[]): Block<TData> {
    return { ids, records: ids.map((id) => this.host.store.get(id)) };
  }

  private syncRange(split: QuerySplit<TData>): void {
    if (split.remoteKey === this.rangeKey) return;
    this.rangeKey = split.remoteKey;
    this.rangeQuery = split.remote;
    this.resetBlocks();
    this.loadBlock(0);
  }

  private resetBlocks(): void {
    this.generation++;
    for (const flight of this.blockFlights.values()) {
      flight.controller.abort(cancelledError());
      this.options.dataSource.cancel?.(flight.requestId);
    }
    this.blockFlights.clear();
    const evicted = [...this.blocks.values()].flatMap((block) => block.ids);
    this.blocks.clear();
    this.placeholders = new Map();
    this.layout = {};
    this.totalCount = undefined;
    if (evicted.length > 0) this.host.mergeRows([], evicted, 0);
  }

  private loadBlock(block: number): void {
    if (!this.rangeQuery || this.blocks.has(block) || this.blockFlights.has(block)) {
      const loaded = this.blocks.get(block);
      if (loaded !== undefined) {
        this.blocks.delete(block);
        this.blocks.set(block, loaded);
      }
      return;
    }
    const size = this.blockSize;
    const range = { start: block * size, end: (block + 1) * size };
    const query: RemoteQuery = {
      ...this.rangeQuery,
      pagination: { pageIndex: block, pageSize: size },
    };
    const generation = this.generation;
    const controller = new AbortController();
    const requestId = this.nextRequestId();
    this.host.metrics.data.remote.requests++;
    const promise = this.options.dataSource
      .fetch(query, { requestId, signal: controller.signal, range })
      .then((result) => {
        if (generation !== this.generation || controller.signal.aborted) {
          this.host.metrics.data.remote.staleDiscards++;
          return;
        }
        this.blockFlights.delete(block);
        if (result.totalCount !== undefined) this.totalCount = result.totalCount;
        else if (result.rows.length < size) this.totalCount = range.start + result.rows.length;
        else this.totalCount = Math.max(this.totalCount ?? 0, range.end + size);
        const ids = result.rows.map((row, i) => this.host.getRowId(row, range.start + i));
        this.blocks.set(block, this.blockOf(ids));
        this.layout = {};
        const evicted = this.evictBlocks(block);
        // The commit this makes fills in the records of the new rows (`applyChanges`).
        this.host.mergeRows(result.rows, evicted, range.start);
        this.host.onStatus(this.loading);
        this.host.onLoaded();
      })
      .catch((error: unknown) => {
        if (generation !== this.generation) return;
        this.blockFlights.delete(block);
        this.host.onStatus(this.loading);
        if (!isAbortLike(error) && !controller.signal.aborted) {
          this.host.onError(
            new GridEngineError('DATA_SOURCE', `Loading rows ${range.start}-${range.end} failed.`, {
              cause: error,
            }),
          );
        }
      });
    this.blockFlights.set(block, { key: String(block), controller, requestId, promise });
    this.host.onStatus(true);
  }

  private evictBlocks(keep: number): RowId[] {
    const max = Math.max(1, this.options.maxBlocks ?? 50);
    const evicted: RowId[] = [];
    while (this.blocks.size > max) {
      const oldest = this.blocks.entries().next().value;
      if (oldest === undefined) break;
      const [index, block] = oldest;
      this.blocks.delete(index);
      if (index === keep) {
        this.blocks.set(index, block);
        continue;
      }
      for (const id of block.ids) evicted.push(id);
    }
    if (evicted.length === 0) return evicted;
    // Rows can shift between fetches, so an id may also belong to a block that stays loaded.
    const kept = new Set<RowId>();
    for (const block of this.blocks.values()) for (const id of block.ids) kept.add(id);
    return evicted.filter((id) => !kept.has(id));
  }

  // ---------- internals ----------

  private apply(key: string, result: FetchResult<TData>): void {
    this.loadedKey = key;
    this.totalCount = result.totalCount;
    this.aggregates = result.aggregates ? new Map(Object.entries(result.aggregates)) : undefined;
    this.host.replaceData(result.rows);
    this.host.onLoaded();
  }

  private isFresh(key: string): boolean {
    const cached = this.cache.peek(key);
    if (!cached)
      return key === this.loadedKey && this.options.staleTime === Number.POSITIVE_INFINITY;
    return Date.now() - cached.at <= (this.options.staleTime ?? 30_000);
  }

  private cancelFlight(): void {
    if (!this.flight) return;
    this.flight.controller.abort(cancelledError());
    this.options.dataSource.cancel?.(this.flight.requestId);
    this.host.metrics.data.remote.cancelled++;
    this.flight = undefined;
  }

  private nextRequestId(): string {
    this.seq++;
    return `remote-${this.seq}`;
  }
}

/**
 * Rows of range mode at one moment. Rows that are not loaded read as placeholders, created only for
 * the indexes that are asked for.
 */
export class RangeResultView<TData> implements ResultView<TData> {
  readonly offset = 0;

  constructor(
    private readonly blocks: ReadonlyMap<number, Block<TData>>,
    private readonly blockSize: number,
    readonly count: number,
    private readonly placeholders: Map<number, PlaceholderNode>,
    readonly layout: object,
  ) {}

  get totalCount(): number {
    return this.count;
  }

  get rootCount(): number {
    return this.count;
  }

  entryAt(index: number): OutputEntry<TData> | undefined {
    if (index < 0 || index >= this.count) return undefined;
    const block = this.blocks.get(Math.floor(index / this.blockSize));
    const record = block?.records[index % this.blockSize];
    if (record) return record;
    let placeholder = this.placeholders.get(index);
    if (!placeholder) {
      placeholder = { kind: 'placeholder', id: `__placeholder__:${index}`, index };
      this.placeholders.set(index, placeholder);
    }
    return placeholder;
  }

  depthAt(): number {
    return 0;
  }

  indexOf(id: RowId): number {
    for (const [index, block] of this.blocks) {
      const at = block.ids.indexOf(id);
      if (at !== -1) return index * this.blockSize + at;
    }
    return -1;
  }

  absoluteIndexOf(id: RowId): number {
    return this.indexOf(id);
  }
}
