export interface StageTimings {
  readonly filter: number;
  readonly sort: number;
  readonly group: number;
  readonly flatten: number;
  readonly total: number;
}

export interface EngineMetrics {
  readonly queries: {
    readonly full: number;
    readonly incremental: number;
    readonly cacheHits: number;
    readonly cacheMisses: number;
    readonly worker: number;
    readonly remote: number;
    readonly lastStrategy: string;
    readonly lastTimings: StageTimings;
  };
  readonly cache: {
    readonly entries: number;
    readonly cost: number;
    readonly evictions: number;
    readonly invalidations: number;
  };
  readonly mutations: {
    readonly commits: number;
    readonly rows: number;
    readonly lastCommitMs: number;
  };
  readonly notifications: {
    readonly global: number;
    readonly rows: number;
    readonly cells: number;
  };
  readonly worker: {
    readonly requests: number;
    readonly lastLatencyMs: number;
    readonly staleDiscards: number;
  };
  readonly remote: {
    readonly requests: number;
    readonly deduped: number;
    readonly cacheHits: number;
    readonly staleDiscards: number;
    readonly cancelled: number;
  };
  readonly memory: {
    readonly rows: number;
    readonly indexedColumns: number;
    readonly cachedIds: number;
  };
}

/** The counters while the engine counts: the same fields, writable. */
type Counters<T> = { -readonly [K in keyof T]: T[K] extends object ? Counters<T[K]> : T[K] };

const emptyTimings = (): StageTimings => ({ filter: 0, sort: 0, group: 0, flatten: 0, total: 0 });

/** Mutable counters. `snapshot()` returns a copy for consumers. */
export class Metrics {
  readonly data: Counters<EngineMetrics> = {
    queries: {
      full: 0,
      incremental: 0,
      cacheHits: 0,
      cacheMisses: 0,
      worker: 0,
      remote: 0,
      lastStrategy: 'none',
      lastTimings: emptyTimings(),
    },
    cache: { entries: 0, cost: 0, evictions: 0, invalidations: 0 },
    mutations: { commits: 0, rows: 0, lastCommitMs: 0 },
    notifications: { global: 0, rows: 0, cells: 0 },
    worker: { requests: 0, lastLatencyMs: 0, staleDiscards: 0 },
    remote: { requests: 0, deduped: 0, cacheHits: 0, staleDiscards: 0, cancelled: 0 },
    memory: { rows: 0, indexedColumns: 0, cachedIds: 0 },
  };

  snapshot(): EngineMetrics {
    const { queries, cache, mutations, notifications, worker, remote, memory } = this.data;
    return {
      queries: { ...queries, lastTimings: { ...queries.lastTimings } },
      cache: { ...cache },
      mutations: { ...mutations },
      notifications: { ...notifications },
      worker: { ...worker },
      remote: { ...remote },
      memory: { ...memory },
    };
  }
}
