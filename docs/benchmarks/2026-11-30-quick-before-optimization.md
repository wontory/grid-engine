# Benchmark results

- Date: 2026-11-30
- Node: v26.13.1
- CPU: Intel(R) Core(TM) i7-10700 CPU @ 2.90GHz (16 threads)
- Memory: 64 GB
- Mode: quick
- Duration: 31 s
- Note: Times are medians of repeated runs on the main thread; lower is better.

## Query: filter + sort, 10K rows

| Case                                            |   Median |      p95 | Samples | Note                                       |
| ----------------------------------------------- | -------: | -------: | ------: | ------------------------------------------ |
| native Array filter + sort                      | 0.587 ms | 1.200 ms |      15 |                                            |
| engine full run (no cache, scan)                | 1.646 ms | 2.356 ms |      15 |                                            |
| engine full run (hash index + sorted index)     | 1.011 ms | 1.723 ms |      15 | filter:hash(status)~2501 sort:index(score) |
| engine cache hit (query switched back)          | 0.087 ms | 0.105 ms |      15 |                                            |
| update 1 row, filter+sort columns (incremental) | 0.142 ms | 0.206 ms |     200 |                                            |
| update 1 row, unrelated column (incremental)    | 0.013 ms | 0.023 ms |     200 |                                            |
| native recompute after 1 row update             | 0.462 ms | 0.467 ms |      15 |                                            |
| update 1% of rows in one batch                  | 0.264 ms | 0.323 ms |       5 |                                            |

## Query: filter + sort, 100K rows

| Case                                            |   Median |      p95 | Samples | Note                                        |
| ----------------------------------------------- | -------: | -------: | ------: | ------------------------------------------- |
| native Array filter + sort                      | 7.892 ms |  10.6 ms |      15 |                                             |
| engine full run (no cache, scan)                |  21.0 ms |  28.8 ms |      15 |                                             |
| engine full run (hash index + sorted index)     |  18.9 ms |  28.1 ms |      15 | filter:hash(status)~25010 sort:index(score) |
| engine cache hit (query switched back)          | 1.371 ms | 1.686 ms |      15 |                                             |
| update 1 row, filter+sort columns (incremental) | 1.583 ms | 2.578 ms |     200 |                                             |
| update 1 row, unrelated column (incremental)    | 0.048 ms | 0.052 ms |     200 |                                             |
| native recompute after 1 row update             | 7.096 ms |  10.8 ms |      15 |                                             |
| update 1% of rows in one batch                  | 7.964 ms | 9.969 ms |       5 |                                             |

## Group + aggregate (sum, mean, max), 10K rows

| Case                                                    |   Median |      p95 | Samples | Note |
| ------------------------------------------------------- | -------: | -------: | ------: | ---- |
| native Map group + reduce                               | 1.317 ms | 1.483 ms |      15 |      |
| engine full grouping                                    | 6.035 ms | 9.407 ms |      15 |      |
| update 1 row amount (delta for sum/mean, max per group) | 1.762 ms | 2.574 ms |     100 |      |

## Group + aggregate (sum, mean, max), 100K rows

| Case                                                    |  Median |      p95 | Samples | Note |
| ------------------------------------------------------- | ------: | -------: | ------: | ---- |
| native Map group + reduce                               | 12.5 ms |  14.6 ms |      15 |      |
| engine full grouping                                    | 95.5 ms | 119.5 ms |      15 |      |
| update 1 row amount (delta for sum/mean, max per group) | 33.8 ms |  40.7 ms |      87 |      |

## TanStack Table row model, 10K rows

| Case                                                 |   Median |      p95 | Samples | Note |
| ---------------------------------------------------- | -------: | -------: | ------: | ---- |
| v9 default row models: sort change (page of 100)     |  12.1 ms |  13.7 ms |      10 |      |
| v9 default row models: 1 row edited (new data array) |  23.6 ms |  25.1 ms |      10 |      |
| v9 + engine: sort change (page of 100)               | 0.529 ms | 0.620 ms |      10 |      |
| v9 + engine: 1 row edited (engine.data.update)       | 0.533 ms | 0.690 ms |      50 |      |
| v8 default row models: sort change (all rows)        |  19.8 ms |  28.0 ms |      10 |      |
| v8 + engine: sort change (all rows)                  |  58.3 ms |  81.3 ms |      10 |      |

## TanStack Table row model, 100K rows

| Case                                                 |   Median |       p95 | Samples | Note |
| ---------------------------------------------------- | -------: | --------: | ------: | ---- |
| v9 default row models: sort change (page of 100)     | 261.8 ms |  291.0 ms |      10 |      |
| v9 default row models: 1 row edited (new data array) | 407.3 ms |  440.0 ms |       8 |      |
| v9 + engine: sort change (page of 100)               | 9.442 ms |   10.4 ms |      10 |      |
| v9 + engine: 1 row edited (engine.data.update)       |  11.6 ms |   17.2 ms |      50 |      |
| v8 default row models: sort change (all rows)        | 358.5 ms |  377.8 ms |       9 |      |
| v8 + engine: sort change (all rows)                  | 643.7 ms | 1092.7 ms |       5 |      |

## Access: 100K rows × 50 columns (5.0M cells)

| Case                                                   |   Median |      p95 | Samples | Note |
| ------------------------------------------------------ | -------: | -------: | ------: | ---- |
| row-only virtualization: visible rows × all columns    | 2.266 ms | 7.899 ms |      50 |      |
| two-dimensional window: visible rows × visible columns | 3.116 ms | 7.979 ms |      50 |      |
| 10,000 random getByIndex + getValue                    | 0.554 ms | 0.734 ms |      20 |      |

## Access: 2K rows × 500 columns (1.0M cells)

| Case                                                   |   Median |      p95 | Samples | Note |
| ------------------------------------------------------ | -------: | -------: | ------: | ---- |
| row-only virtualization: visible rows × all columns    | 1.227 ms | 2.119 ms |      50 |      |
| two-dimensional window: visible rows × visible columns | 0.163 ms | 0.218 ms |      50 |      |
| 10,000 random getByIndex + getValue                    | 0.604 ms | 0.652 ms |      20 |      |

## Memory (heap delta), 100K rows

| Case                                               | Median | p95 | Samples | Note      |
| -------------------------------------------------- | -----: | --: | ------: | --------- |
| engine: store + indexes + active query             |     15 |     |       1 | value: MB |
| TanStack v9 core row model (all rows materialized) |     54 |     |       1 | value: MB |
