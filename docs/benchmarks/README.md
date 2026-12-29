# Benchmarks

```bash
pnpm bench                                              # 10K / 100K / 1M rows (about 2 min, 12 GB heap recommended)
pnpm --filter @grid-engine/benchmarks bench:quick       # 10K / 100K
NODE_OPTIONS="--expose-gc --max-old-space-size=12288" pnpm bench   # collects garbage before measuring memory
```

Results are written to `benchmarks/results/latest.md` and `latest.json` (not committed). Times are medians of repeated runs on the main thread. Scenarios live in [`benchmarks/src/run.ts`](../../benchmarks/src/run.ts).

- Raw results: [2026-11-30 full](2026-11-30-full.md), [2026-12-29 playground](2026-12-29-playground.md)
- Environment: Node 26.13.1, Intel i7-10700 (16 threads), 64 GB; the playground sections ran on an Apple M1 Pro (10 threads), 16 GB

## Summary (100K rows)

| Scenario | Compared to | Grid Engine | Notes |
| --- | --: | --: | --- |
| Filter + sort, first run | native 7.9 ms | 15.6 ms | Engine is slower (row identity, cache writes, result flattening) |
| Return to the same query | native 7.9 ms | 1.6 ms | Cache hit |
| Edit 1 row (filter/sort column) | native recompute 7.4 ms | 1.9 ms | Incremental merge |
| Edit 1 row (unrelated column) | native recompute 7.4 ms | 0.05 ms | Cache stays valid |
| Group + aggregate, first run | native 12.4 ms | 46.5 ms | Engine is slower ([limitations](../guide.md#limitations)) |
| Edit 1 row while grouped | — | 0.43 ms | Partition reuse + delta |
| TanStack v9 sort change (100-row page) | default row model 251 ms | 8.3 ms | 30× |
| TanStack v9 edit 1 row | default row model 413 ms | 10.3 ms | 40× |
| TanStack v8 sort change (all rows) | default row model 354 ms | 97.1 ms | 3.6× |
| Read on-screen cells, 10K × 500 columns | rows-only virtualization 0.61 ms | 2D 0.03 ms | 21× |

## 1M rows

| Scenario                               |              Compared to | Grid Engine |
| -------------------------------------- | -----------------------: | ----------: |
| Filter + sort, first run               |            native 132 ms |      213 ms |
| Edit 1 row (filter/sort column)        |  native recompute 133 ms |     57.9 ms |
| Edit 1 row (unrelated column)          |                        — |     0.26 ms |
| Edit 1 row while grouped               |                        — |      9.1 ms |
| TanStack v9 sort change (100-row page) |                 3,389 ms |      269 ms |
| TanStack v9 edit 1 row                 |                 7,021 ms |      286 ms |
| Memory (heap growth)                   | v9 core row model 549 MB |      152 MB |

The v8 scenario that builds all rows was not measured at 1M because it exceeded a 12 GB heap.

## Playground scrolling (browser, 1M rows)

Production build of the playground in headless Chromium 161 at 1600×1000 and 60 Hz, 2026-12-29. Three runs per direction. The rows are drawn in a layer the size of the viewport (see `trade-grid.tsx`).

| Scenario                                                     |    Result |
| ------------------------------------------------------------ | --------: |
| Vertical scroll, 400 px per frame: frames over 20 ms         | 0–2 / 120 |
| Horizontal scroll, 60 px per frame: frames over 20 ms        |    0 / 60 |
| Fast wheel at 4× CPU slowdown: screenshots with missing rows |    0 / 14 |
| Last reachable row                                           |   999,999 |

Chrome stops painting ordinary content beyond 2^24 px and caps an element at about 33.5M px, while a million 36 px rows are 36M px tall. Rows are therefore placed in a sticky layer with small coordinates, and above 30M px the scrollbar maps proportionally onto the real offset. Because the browser can no longer scroll that layer ahead of rendering, rows are never missing during a fast scroll; under load the scroll stays complete and lowers its frame rate instead.

## Custom functions in engine mode (browser)

Same build, browser and machine. Time from the table state change to the painted result, in ms: the median of five runs, each on a new engine. "First" includes the worker copying the fields a function reads; "repeat" is a new filter value or direction afterwards. Registered functions are referenced by name and run in the worker (`startTableWorkerRuntime`); "main" is the same table without a worker (time-sliced main thread, the fallback path for inline functions). Inline functions run there even with a worker.

| 1M rows | Worker first | Worker repeat | Main first | Main repeat |
| --- | --: | --: | --: | --: |
| Filter, built-in `between` (price) | 116 | 91 | 80 | 100 |
| Filter, registered `inRange` (quantity) | 575 | 436 | 610 | 456 |
| Filter, built-in `contains` (trader) | 165 | 81 | 116 | 106 |
| Sort, built-in (symbol) | 469 | 431 | 600 | 576 |
| Sort, registered `deskPriority` (desk) | 1,313 | 808 | 1,808 | 1,091 |
| Global search, registered `tradeSearch` | 3,779 | 645 | 557 | 506 |
| OR rule (`customFilters` closure) + price | 86 | 103 | 64 | 78 |
| Inline `filterFn` closure (trader starts with) | — | — | 632 | 596 |
| Registered direction-aware sort (odd lots last) | 3,046 | 2,794 | 3,508 | 2,796 |

| 200K rows | Worker first | Worker repeat | Main first | Main repeat |
| --- | --: | --: | --: | --: |
| Filter, built-in `between` (price) | 46 | 32 | 30 | 32 |
| Filter, registered `inRange` (quantity) | 113 | 78 | 106 | 108 |
| Filter, built-in `contains` (trader) | 45 | 32 | 33 | 34 |
| Sort, built-in (symbol) | 102 | 95 | 95 | 97 |
| Sort, registered `deskPriority` (desk) | 274 | 174 | 325 | 204 |
| Global search, registered `tradeSearch` | 229 | 145 | 98 | 87 |
| OR rule (`customFilters` closure) + price | 31 | 32 | 27 | 29 |
| Inline `filterFn` closure (trader starts with) | — | — | 104 | 129 |
| Registered direction-aware sort (odd lots last) | 602 | 540 | 571 | 446 |

- A registered sort takes about 2× as long as a built-in one. A registered filter takes about 2–3× as long at 200K rows and 5× at 1M, where drawing is a smaller part of the total. In the worker it stays off the main thread. The first query on a column also copies its fields to the worker.
- Inline closures run on the main thread, time-sliced above 200K rows. A registered sort function compares engine rows on every comparison (the odd-lots sort compares `getValue` numbers), so it is the most expensive sort; in the worker it keeps the main thread free, not faster.

## Interpretation

- **The first run is slower than a native array.** In exchange, the engine provides row identity, snapshots, per-stage caches and index maintenance. The gains come from repeated queries and data changes.
- **The TanStack Table path** shows the largest difference. The default row model recreates every row object and processes every row whenever data changes. The engine path creates only the rows of the result (page) and reuses unchanged row objects.
- **2D virtualization** helps more as columns grow (1.7× at 50 columns, 21× at 500 columns).
