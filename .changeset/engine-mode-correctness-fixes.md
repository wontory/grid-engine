---
"@grid-engine/core": patch
"@grid-engine/adapter-tanstack-table": patch
"@grid-engine/adapter-tanstack-table-v8": patch
---

Function filters and sorts (column `filterFn` / `sortFn`, global filter functions and core column
`filterFn`) now depend on the whole row unless the column declares `dependsOn` (`[]` for the value
only), so updating another field no longer leaves a stale result; undeclared registered functions
run on the main thread instead of the worker.
The table's `defaultColumn` is applied under each column before the adapters read `filterFn`,
`sortFn` / `sortingFn`, `sortUndefined`, `invertSorting`, `enableSorting`, `enableGlobalFilter`
and `sortDescFirst`.
The first sort direction follows TanStack's order (column, then the table's `sortDescFirst`, then
inference); `withEngineAccessors` takes the table options for this.
Filter and sort state for columns the table does not have (or that cannot sort) is ignored, as in
TanStack's row models, instead of reaching the engine as implicit columns.
