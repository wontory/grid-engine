# Implementation status and limits

Where each roadmap phase is implemented. Every item is verified by unit or integration tests (`pnpm test`: 13 files, 102 tests. Bugs found in an independent code review are pinned by 13 regression tests that fail without the fix).

| Phase | Item                                                                                                                                             | Location                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| 0     | Survey of TanStack Table v8/v9 and Virtual public APIs, row model cost                                                                           | [technical-spike.md](technical-spike.md)                                |
| 0     | Benchmark baseline, storage candidate comparison                                                                                                 | [benchmarks](benchmarks/README.md), [ADR 0001](adr/0001-row-storage.md) |
| 0     | ADRs, initial API                                                                                                                                | [adr](adr), [api.md](api.md)                                            |
| 1     | Lifecycle, Store, Row Identity, Version, Mutation (batch / rollback / conflict), Row/Column/Cell Access, subscriptions                           | `core/src/data`, `core/src/access`, `core/src/engine`                   |
| 2     | Filter (17 operators, global, custom), Sort, Group (multi-level), Aggregate (11 built-in + custom), Pagination, Projection                       | `core/src/query`                                                        |
| 2     | Row ID / Hash / Sorted / Block (zone map) / Parent-Child indexes, access path selection                                                          | `core/src/index`, `query/filter-stage.ts`                               |
| 3     | Per-stage cache (column-version dependencies), LRU and memory limits, incremental filter, sort, and aggregate (delta), narrowing                 | `query/pipeline.ts`, `query/group-stage.ts`, `cache/lru.ts`             |
| 4     | Tree (eager nested / parent ref / lazy), Detail (sync / async), eager and lazy loading, loading / error / retry, dedup, cache, parent lifecycle  | `core/src/expansion`                                                    |
| 5     | TanStack Table v9 and v8 adapters (Compatibility / Optimized), Virtual adapter (Row / Column / 2D, pinned columns, dynamic sizes, range loading) | `packages/adapter-*`                                                    |
| 6     | Worker execution, scheduler (priority / latest-wins / backpressure / cancellation / time slicing), React hooks, fine-grained subscriptions       | `core/src/execution`, `core/src/worker`, `packages/react`               |
| 7     | Measurement-driven optimization (scan, sort comparators, group reuse, row object reuse), docs, playground, build that passes publint             | [benchmarks](benchmarks/README.md), `apps/playground`                   |
| —     | Remote data: hybrid split, all / range modes, dedup, cache, cancellation, stale protection, remote aggregates                                    | `core/src/remote`                                                       |

## Known limitations

- **Group + tree**: grouping applies only to root rows. Tree children are not included in group aggregates.
- **Filters on tree data** are not incremental. The filter stage is re-run (correctness first). Tree filters and queries that involve user functions do not run in the worker.
- **Group rows in the Optimized Row Model** have empty `subRows` ([ADR 0003](adr/0003-optimized-row-model-path.md)). Render group rows with `row.getIsGrouped()` and `cell.getValue()`.
- **Snapshot consistency** is guaranteed only for the rows visible in the result. Reading a row that is not visible through `getById` returns its current value. Range mode reads the store directly.
- **Aggregate deltas** (sum / mean) can accumulate floating-point error. Rebuilding the partition resets it.
- **Remote grouping**: group membership is computed locally, and only the aggregate values can come from the remote (`FetchResult.aggregates`).
- **Worker**: if a non-numeric value arrives in a numeric column, the whole replica is resynced. Grouping and aggregation run on the main thread (time slicing). In the playground, grouping 200K rows × 63 aggregate columns takes about 1.1s in total, and the longest blocking stretch is about 200ms.
- **Incremental sort and flatten** copy the result array, so they scale with row count (about 1.9ms for 100K rows, about 58ms for 1M rows. A native full recompute takes about 7ms and 133ms). This is the cost of keeping snapshots immutable.
- **Full grouping** is slower than a native single pass (1M rows, 2 levels, 3 aggregates: about 655ms vs 126ms). The reason is that partitioning and aggregation are separate steps and `leafIds` is built for each group. An incremental update for one changed row takes about 9ms.
- **A failure inside a nested batch** rolls back only the change made by that call. The commit of the outer batch is then handled with a full recompute instead of an incremental one.
- **Queries that use Date-valued columns** run on the main thread, not in the worker (so that text filters give the same result as `String(date)`).
