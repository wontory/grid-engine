export interface StageTimings {
  filter: number;
  sort: number;
  group: number;
  flatten: number;
  total: number;
}

export interface EngineMetrics {
  queries: {
    full: number;
    incremental: number;
    cacheHits: number;
    cacheMisses: number;
    worker: number;
    remote: number;
    lastStrategy: string;
    lastTimings: StageTimings;
  };
  cache: { entries: number; cost: number; evictions: number; invalidations: number };
  mutations: { commits: number; rows: number; lastCommitMs: number };
  notifications: { global: number; rows: number; cells: number };
  worker: { requests: number; lastLatencyMs: number; staleDiscards: number };
  remote: {
    requests: number;
    deduped: number;
    cacheHits: number;
    staleDiscards: number;
    cancelled: number;
  };
  memory: { rows: number; indexedColumns: number; cachedIds: number };
}

const emptyTimings = (): StageTimings => ({ filter: 0, sort: 0, group: 0, flatten: 0, total: 0 });

/** Mutable counters. `snapshot()` returns a copy for consumers. */
export class Metrics {
  readonly data: EngineMetrics = {
    queries: {
      full: 0,
      incremental: 0,
      cacheHits: 0,
      cacheMisses: 0,
      worker: 0,
      remote: 0,
      lastStrategy: "none",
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
