# Benchmarks

```bash
pnpm bench                                              # 10K / 100K / 1M (about 2 min, 12GB heap recommended)
pnpm --filter @grid-engine/benchmarks bench:quick       # 10K / 100K
NODE_OPTIONS="--expose-gc --max-old-space-size=12288" pnpm bench   # includes memory measurement
```

Results are written to `benchmarks/results/latest.md` and `latest.json` (not committed).
Times are medians of repeated runs on the main thread. Scenarios live in [`benchmarks/src/run.ts`](../../benchmarks/src/run.ts).

- Raw results: [2026-11-30 full](2026-11-30-full.md), [quick run before optimization](2026-11-30-quick-before-optimization.md)
- Environment: Node 26.13.1, Intel i7-10700 (16 threads), 64 GB
- A rerun on 2026-12-01 (Node 26.14.0, no engine changes) reproduced these figures within run-to-run noise.

## Summary (100K rows)

| Scenario                                |                      Compared to | Grid Engine | Notes                                                            |
| --------------------------------------- | -------------------------------: | ----------: | ---------------------------------------------------------------- |
| Filter + sort, first run                |                    native 7.9 ms |     15.6 ms | Engine is slower (row identity, cache writes, result flattening) |
| Return to the same query                |                    native 7.9 ms |      1.6 ms | Cache hit                                                        |
| Edit 1 row (filter/sort column)         |          native recompute 7.4 ms |      1.9 ms | Incremental merge                                                |
| Edit 1 row (unrelated column)           |          native recompute 7.4 ms |     0.05 ms | Cache stays valid                                                |
| Group + aggregate, first run            |                   native 12.4 ms |     46.5 ms | Engine is slower ([limitations](../status.md))                   |
| Edit 1 row while grouped                |                                — |     0.43 ms | Partition reuse + delta                                          |
| TanStack v9 sort change (100-row page)  |         default row model 251 ms |      8.3 ms | 30×                                                              |
| TanStack v9 edit 1 row                  |         default row model 413 ms |     10.3 ms | 40×                                                              |
| TanStack v8 sort change (all rows)      |         default row model 354 ms |     97.1 ms | 3.6×                                                             |
| Read on-screen cells, 10K × 500 columns | rows-only virtualization 0.61 ms |  2D 0.03 ms | 21×                                                              |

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

The v8 scenario that builds all rows was not measured at 1M because it exceeded a 12GB heap (the default v8 alone takes about 6.4 s).

## Playground scrolling (browser, 1M rows)

Production build in headless Edge at 1600×1000 and a 75 Hz frame clock (13.3 ms budget). The playground
before is the 2026-11-30 version; after renders rows in a viewport-sized layer (see `DataTable.tsx`).

| Scenario                                                     |           Before |       After |
| ------------------------------------------------------------ | ---------------: | ----------: |
| Vertical scroll, 400 px per frame: frames over 20 ms         |      21–29 / 119 | 14–16 / 119 |
| Horizontal scroll, 60 px per frame: frames over 20 ms        |           0 / 59 |      0 / 59 |
| Fast wheel at 4× CPU slowdown: screenshots with missing rows |         5–8 / 14 |      0 / 14 |
| Data painted below row 460,000                               | No (pinned only) |         Yes |
| Last reachable row                                           |    about 932,000 |     999,999 |

Chrome stops painting ordinary content beyond 2^24 px and caps an element at about 33.5M px, while a
million 36 px rows are 36M px tall. Rows are therefore placed in a sticky layer with small coordinates,
and above 30M px the scrollbar maps proportionally onto the real offset. Because the browser can no
longer scroll that layer ahead of rendering, rows are never missing during a fast scroll; under load
the scroll stays complete and lowers its frame rate instead.

## Custom functions in engine mode (browser)

Playground production build (`vite build` + preview) in headless Edge 158, 2026-12-01, same machine.
Wall time from the table state change to the rendered result, in ms; "first" includes the worker
copying the fields a function reads, "repeat" is a new filter value or direction afterwards (two
runs, both shown). Registered functions are referenced by name and run in the worker
(`startTableWorkerRuntime`); "main" is the same table without a worker (time-sliced main thread,
the fallback path for inline functions).

| 1M rows                                         | worker first |  worker repeat | main repeat |
| ----------------------------------------------- | -----------: | -------------: | ----------: |
| Filter, built-in `between` (price)              |      125–209 |        130–153 |     120–153 |
| Filter, registered `inRange` (quantity)         |    1097–1144 |        384–417 |     456–606 |
| Sort, built-in (symbol)                         |      722–809 |        556–593 |     658–740 |
| Sort, registered `deskPriority` (desk)          |    1857–2212 |        827–975 |   1268–1438 |
| Global search, built-in `contains`              |    1544–1744 |        245–309 |     333–428 |
| Global search, registered `tradeSearch`         |    2596–3028 |        501–566 |     637–667 |
| OR rule (`customFilters` closure) + price       |          143 |        136–185 |           — |
| Inline `filterFn` closure (trader starts with)  |            — | 435–439 (main) |           — |
| Registered direction-aware sort (odd lots last) |    2586–2868 |      3125–3535 |   2335–2347 |

| 100K rows                                       | worker first | worker repeat | main repeat |
| ----------------------------------------------- | -----------: | ------------: | ----------: |
| Filter, built-in `between` (price)              |        39–62 |         27–39 |       23–43 |
| Filter, registered `inRange` (quantity)         |       95–168 |         41–55 |       28–54 |
| Sort, built-in (symbol)                         |        72–83 |         60–78 |       62–69 |
| Sort, registered `deskPriority` (desk)          |      187–200 |        93–114 |     128–133 |
| Global search, built-in `contains`              |       93–114 |         41–51 |       34–41 |
| Global search, registered `tradeSearch`         |      218–228 |         67–93 |      78–107 |
| Inline `filterFn` closure (trader starts with)  |            — |  40–45 (main) |           — |
| Registered direction-aware sort (odd lots last) |      227–236 |       201–204 |     199–236 |

- A registered function costs about 2–3× a built-in operator per row; in the worker it stays off
  the main thread. The first query on a column also copies its fields to the worker.
- Inline closures run on the main thread, time-sliced above 200K rows. A registered sort function
  compares engine rows on every comparison (the odd-lots sort compares `getValue` numbers), so it
  is the most expensive sort; in the worker it keeps the main thread free, not faster.
- Built-in-only tables do not use any of this: the scenarios above in "Summary" and "1M rows"
  were re-measured against 0.1.0 in the same session (two runs each) and stayed within noise.

## Interpretation

- **The first run is slower than a native array.** In exchange, the engine provides row identity, snapshots, per-stage caches, and index maintenance. The gains come from repeated queries and data changes.
- **The TanStack Table path** shows the largest difference. The default row model recreates every row object and processes every row whenever data changes. The engine path creates only the rows of the result (page) and reuses unchanged row objects.
- **2D virtualization** helps more as columns grow (1.7× at 50 columns, 17× at 500 columns).

## Before and after Phase 7 optimization (100K rows)

| Scenario                           |    Before |    After | What changed                                                                    |
| ---------------------------------- | --------: | -------: | ------------------------------------------------------------------------------- |
| Filter + sort full scan            |   21.0 ms |  15.4 ms | slot→record array, comparators specialized per key type                         |
| Edit 1 row while grouped           |   33.8 ms |  0.47 ms | Partition reuse, compute only dirty groups                                      |
| Full group run                     |   95.5 ms |  47.4 ms | Merge child aggregates, remove array allocation, create row→group lazily        |
| v8 + engine sort change            |  643.7 ms |  88.8 ms | Row object reuse keyed by data, depth, and parent                               |
| v9 playground sort click long task | 78–335 ms | 74–99 ms | Precompute `sortDescFirst` (TanStack auto inference builds the whole row model) |

"Before" values come from a quick run on the same machine. The index path was slower than a scan for a filter with 25% selectivity, so it is now used only when candidates are under 1/8 of all rows (which is why the index scenario in the table above is `filter:scan`). Selective filters that do choose an index are verified by the planner tests in `query.test.ts`.
