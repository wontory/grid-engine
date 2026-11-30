import { LruCache } from "../cache/lru";
import type { RowStore } from "../data/store";
import { GridEngineError, cancelledError, isAbortLike } from "../errors";
import type { Metrics } from "../engine/metrics";
import type { NormalizedQuery } from "../query/normalize";
import { normalizeQuery, toRemoteQuery } from "../query/normalize";
import type { OutputEntry, PlaceholderNode, ResultView } from "../query/result";
import type { ColumnId, EngineQuery, RemoteQuery, RemoteStage, RowId } from "../types";
import { stableSignature } from "../utils/signature";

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
  /** `"all"` loads the whole remote result into the engine; `"range"` loads blocks on demand. */
  mode?: "all" | "range";
  blockSize?: number;
  /** Blocks kept in range mode (LRU). */
  maxBlocks?: number;
  /** Remote results kept in `"all"` mode (LRU). */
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
  stages: ReadonlySet<RemoteStage>;
}

interface Flight {
  key: string;
  controller: AbortController;
  requestId: string;
  promise: Promise<void>;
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
  readonly mode: "all" | "range";
  private readonly cache: LruCache<CachedResult<TData>>;
  private flight: Flight | undefined;
  private loadedKey: string | undefined;
  private generation = 0;
  private seq = 0;
  totalCount: number | undefined;
  aggregates: ReadonlyMap<string, Readonly<Record<ColumnId, unknown>>> | undefined;

  // Range mode
  private rangeKey: string | undefined;
  private rangeQuery: RemoteQuery | undefined;
  private readonly blocks = new Map<number, RowId[]>();
  private readonly blockFlights = new Map<number, Flight>();
  private readonly placeholders = new Map<number, PlaceholderNode>();
  rangeVersion = 0;

  constructor(
    private readonly host: RemoteHost<TData>,
    private readonly options: RemoteOptions<TData>,
  ) {
    this.mode = options.mode ?? "all";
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
    const caps = this.capabilities;
    const overrides = query.remoteOverrides;
    const range = this.mode === "range";
    const wants = (stage: RemoteStage, capable: boolean | undefined) =>
      overrides[stage] ?? (range ? true : Boolean(capable));
    const stages = new Set<RemoteStage>();
    if (wants("filtering", caps.filtering) && query.filters.length > 0) stages.add("filtering");
    if (wants("globalFilter", caps.globalFilter) && query.globalFilter) stages.add("globalFilter");
    if (wants("sorting", caps.sorting) && query.sorting.length > 0) stages.add("sorting");
    if (wants("aggregation", caps.aggregation) && query.grouping.length > 0)
      stages.add("aggregation");
    // Remote pagination is only correct when nothing that changes membership or order runs locally.
    const localFilter =
      (query.filters.length > 0 && !stages.has("filtering")) ||
      (query.globalFilter && !stages.has("globalFilter")) ||
      query.customFilters.length > 0;
    const localSort = query.sorting.length > 0 && !stages.has("sorting");
    if (
      !range &&
      query.pagination &&
      wants("pagination", caps.pagination) &&
      !localFilter &&
      !localSort &&
      query.grouping.length === 0
    ) {
      stages.add("pagination");
    }

    const full = toRemoteQuery(query);
    const remote: RemoteQuery = {
      filters: stages.has("filtering") ? full.filters : [],
      globalFilter: stages.has("globalFilter") ? full.globalFilter : undefined,
      sorting: stages.has("sorting") ? full.sorting : [],
      grouping: stages.has("aggregation") ? full.grouping : [],
      pagination: stages.has("pagination") ? full.pagination : undefined,
      projection: full.projection,
    };
    const raw = query.raw;
    const localRaw: EngineQuery<TData> = {
      ...raw,
      filters: stages.has("filtering") ? [] : raw.filters,
      globalFilter: stages.has("globalFilter") ? undefined : raw.globalFilter,
      sorting: stages.has("sorting") ? [] : raw.sorting,
      pagination: stages.has("pagination") ? undefined : raw.pagination,
    };
    return { remote, remoteKey: stableSignature(remote), local: normalizeQuery(localRaw), stages };
  }

  /** `"all"` mode: makes sure the data for `split` is loaded. Returns true when data was applied synchronously. */
  sync(split: QuerySplit<TData>): boolean {
    if (this.mode === "range") {
      this.syncRange(split);
      return false;
    }
    if (split.remoteKey === this.loadedKey && this.isFresh(split.remoteKey)) {
      // Back to the data already shown: a request for another query still in flight is obsolete.
      if (this.flight) {
        this.cancelFlight();
        this.generation += 1;
        this.host.onStatus(this.loading);
      }
      return false;
    }
    const cached = this.cache.peek(split.remoteKey);
    if (cached && this.isFresh(split.remoteKey)) {
      this.host.metrics.data.remote.cacheHits += 1;
      this.cancelFlight();
      this.generation += 1;
      this.apply(split.remoteKey, cached.result);
      this.host.onStatus(this.loading);
      return true;
    }
    if (this.flight?.key === split.remoteKey) {
      this.host.metrics.data.remote.deduped += 1;
      return false;
    }
    this.cancelFlight();
    this.generation += 1;
    const generation = this.generation;
    const controller = new AbortController();
    const requestId = this.nextRequestId();
    this.host.metrics.data.remote.requests += 1;
    this.host.metrics.data.queries.remote += 1;
    const promise = this.options.dataSource
      .fetch(split.remote, { requestId, signal: controller.signal })
      .then((result) => {
        if (generation !== this.generation || controller.signal.aborted) {
          this.host.metrics.data.remote.staleDiscards += 1;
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
            new GridEngineError("DATA_SOURCE", "The data source request failed.", { cause: error }),
          );
        }
      });
    this.flight = { key: split.remoteKey, controller, requestId, promise };
    this.host.onStatus(true);
    return false;
  }

  /** Waits for the current request, if any. */
  async whenIdle(): Promise<void> {
    while (this.flight || this.blockFlights.size > 0) {
      await Promise.all([
        this.flight?.promise,
        ...[...this.blockFlights.values()].map((flight) => flight.promise),
      ]);
    }
  }

  /** Drops cached results so the next sync refetches. */
  invalidate(): void {
    this.cache.clear();
    this.loadedKey = undefined;
    if (this.mode === "range") this.resetBlocks();
  }

  destroy(): void {
    this.cancelFlight();
    for (const flight of this.blockFlights.values()) flight.controller.abort(cancelledError());
    this.blockFlights.clear();
    this.cache.clear();
  }

  // -------------------------------------------------------------------------------------------
  // Range mode
  // -------------------------------------------------------------------------------------------

  get blockSize(): number {
    return this.options.blockSize ?? 100;
  }

  /** Loads the blocks covering `[start, end)`. */
  ensureRange(start: number, end: number): void {
    if (this.mode !== "range" || !this.rangeQuery) return;
    const size = this.blockSize;
    const last = this.totalCount === undefined ? start : Math.min(end, this.totalCount) - 1;
    for (
      let block = Math.floor(Math.max(0, start) / size);
      block <= Math.floor(Math.max(0, last) / size);
      block += 1
    ) {
      this.loadBlock(block);
    }
  }

  view(): ResultView<TData> {
    return new RangeResultView(this);
  }

  entryAt(index: number): OutputEntry<TData> | undefined {
    if (this.totalCount === undefined || index < 0 || index >= this.totalCount) return undefined;
    const size = this.blockSize;
    const ids = this.blocks.get(Math.floor(index / size));
    const id = ids?.[index % size];
    const record = id === undefined ? undefined : this.host.store.get(id);
    if (record) return record;
    let placeholder = this.placeholders.get(index);
    if (!placeholder) {
      placeholder = { kind: "placeholder", id: `__placeholder__:${index}`, index };
      this.placeholders.set(index, placeholder);
    }
    return placeholder;
  }

  indexOf(id: RowId): number {
    for (const [block, ids] of this.blocks) {
      const at = ids.indexOf(id);
      if (at !== -1) return block * this.blockSize + at;
    }
    return -1;
  }

  private syncRange(split: QuerySplit<TData>): void {
    if (split.remoteKey === this.rangeKey) return;
    this.rangeKey = split.remoteKey;
    this.rangeQuery = split.remote;
    this.resetBlocks();
    this.loadBlock(0);
  }

  private resetBlocks(): void {
    this.generation += 1;
    for (const flight of this.blockFlights.values()) {
      flight.controller.abort(cancelledError());
      this.options.dataSource.cancel?.(flight.requestId);
    }
    this.blockFlights.clear();
    const evicted = [...this.blocks.values()].flat();
    this.blocks.clear();
    this.placeholders.clear();
    this.totalCount = undefined;
    if (evicted.length > 0) this.host.mergeRows([], evicted, 0);
    this.rangeVersion += 1;
  }

  private loadBlock(block: number): void {
    if (!this.rangeQuery || this.blocks.has(block) || this.blockFlights.has(block)) {
      const ids = this.blocks.get(block);
      if (ids !== undefined) {
        this.blocks.delete(block);
        this.blocks.set(block, ids);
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
    this.host.metrics.data.remote.requests += 1;
    const promise = this.options.dataSource
      .fetch(query, { requestId, signal: controller.signal, range })
      .then((result) => {
        if (generation !== this.generation || controller.signal.aborted) {
          this.host.metrics.data.remote.staleDiscards += 1;
          return;
        }
        this.blockFlights.delete(block);
        if (result.totalCount !== undefined) this.totalCount = result.totalCount;
        else if (result.rows.length < size) this.totalCount = range.start + result.rows.length;
        else this.totalCount = Math.max(this.totalCount ?? 0, range.end + size);
        const ids = result.rows.map((row, i) => this.host.getRowId(row, range.start + i));
        this.blocks.set(block, ids);
        const evicted = this.evictBlocks(block);
        this.host.mergeRows(result.rows, evicted, range.start);
        this.rangeVersion += 1;
        this.host.onStatus(this.loading);
        this.host.onLoaded();
      })
      .catch((error: unknown) => {
        if (generation !== this.generation) return;
        this.blockFlights.delete(block);
        this.host.onStatus(this.loading);
        if (!isAbortLike(error) && !controller.signal.aborted) {
          this.host.onError(
            new GridEngineError("DATA_SOURCE", `Loading rows ${range.start}-${range.end} failed.`, {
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
      const [block, ids] = oldest;
      this.blocks.delete(block);
      if (block === keep) {
        this.blocks.set(block, ids);
        continue;
      }
      evicted.push(...ids);
    }
    if (evicted.length === 0) return evicted;
    // Rows can shift between fetches, so an id may also belong to a block that stays loaded.
    const kept = new Set<RowId>();
    for (const ids of this.blocks.values()) for (const id of ids) kept.add(id);
    return evicted.filter((id) => !kept.has(id));
  }

  // -------------------------------------------------------------------------------------------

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
    this.host.metrics.data.remote.cancelled += 1;
    this.flight = undefined;
  }

  private nextRequestId(): string {
    this.seq += 1;
    return `remote-${this.seq}`;
  }
}

class RangeResultView<TData> implements ResultView<TData> {
  constructor(private readonly remote: RemoteController<TData>) {}

  get count(): number {
    return this.remote.totalCount ?? 0;
  }

  get totalCount(): number {
    return this.remote.totalCount ?? 0;
  }

  get rootCount(): number {
    return this.remote.totalCount ?? 0;
  }

  get offset(): number {
    return 0;
  }

  entryAt(index: number): OutputEntry<TData> | undefined {
    return this.remote.entryAt(index);
  }

  depthAt(): number {
    return 0;
  }

  indexOf(id: RowId): number {
    return this.remote.indexOf(id);
  }

  absoluteIndexOf(id: RowId): number {
    return this.remote.indexOf(id);
  }
}
