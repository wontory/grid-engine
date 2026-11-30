# Architecture Decision Records

| #                                        | Decision                                                     |
| ---------------------------------------- | ------------------------------------------------------------ |
| [0001](0001-row-storage.md)              | Row storage: id Map + slot array + immutable record          |
| [0002](0002-dependency-based-cache.md)   | Column-version cache invalidation                            |
| [0003](0003-optimized-row-model-path.md) | Optimized row model path as a public extension point         |
| [0004](0004-worker-execution.md)         | Worker execution with a columnar replica for filter and sort |
| [0005](0005-adapter-per-table-major.md)  | One adapter per TanStack Table major version                 |
| [0006](0006-state-ownership.md)          | The table owns table state, the engine owns data             |
