# @grid-engine/core

## 0.3.6

### Patch Changes

- [`0a6a5b2`](https://github.com/wontory/grid-engine/commit/0a6a5b29a9947406283829fb2e3339d7c9d8af2a) Thanks [@wontory](https://github.com/wontory)! - Mark the fields of `EngineMetrics`, `StageTimings` and `RemoteQuery` as `readonly`

## 0.3.5

### Patch Changes

- [`be2a281`](https://github.com/wontory/grid-engine/commit/be2a281bd790c551e529e7842921e27603791559) Thanks [@wontory](https://github.com/wontory)! - Fixes:
  
  - Filtering no longer misses rows after the context changes, or after a new value for a column with its own `filterFn`.
  - In range mode, an earlier snapshot stays as it was and the order version follows the rows.
  - `useEngineTable` and `useEngineQuery` pass their data and query to a new engine when the `engine` argument changes, and the table shows its rows.
  - `bindVirtualizer` keeps the virtualizer's own `onChange`.
  - The v8 `createTableSync` keeps the table's `rowCount` current.
  - Deleting a parent with a very large number of children works.
  - Unsubscribing from a cell twice and cancelling a finished task do nothing.
  
  `EngineTableOptionsInput`, `RowVirtualizerInput` and `ColumnVirtualizerInput` are now called `EngineTableOptions`, `RowVirtualizerOptions` and `ColumnVirtualizerOptions`. The old names still work and are deprecated.

## 0.3.4

### Patch Changes

- [`cc2b8a9`](https://github.com/wontory/grid-engine/commit/cc2b8a9ce13852da2ffe041e142f31941817c22b) Thanks [@wontory](https://github.com/wontory)! - Every error the packages throw is now a `GridEngineError`. The new code `INVALID_STATE` covers calls made in the wrong place, such as `useGridEngineContext` outside its provider.

## 0.3.3

### Patch Changes

- [`f218df4`](https://github.com/wontory/grid-engine/commit/f218df437c313db2337fa1fcbd0210b08ab05832) Thanks [@wontory](https://github.com/wontory)! - Changing only how a column is processed (`sortingFn`, `workerSort`, `sortUndefined`, `filterFn`, `aggregationFn` or `globalFilter`) through `columns.setColumns` now updates the active result. Functions are compared by identity, so keep them stable between calls.
  
  A worker that fails to load, or throws outside a query, no longer leaves queries waiting forever: the error is reported once through `onError`, and the running query and all later ones are answered on the main thread.

## 0.3.2

### Patch Changes

- [`074192f`](https://github.com/wontory/grid-engine/commit/074192f2588208173edfab466457ba7318818668) Thanks [@wontory](https://github.com/wontory)! - Changing a column's accessor (`columns.setColumns`) now updates the active result: the query is recomputed, the worker gets the new values, and a run in flight starts over instead of showing rows computed from the old definition.
  
  A query that fails while time-sliced or in the worker ends in the `error` state and rejects with a `QUERY` error, like a synchronous one, instead of staying `running`. `execution.schedule` rejects at once when its signal is already aborted, and `execution.whenIdle` settles when the engine is destroyed.

## 0.3.1

### Patch Changes

- [`19c870b`](https://github.com/wontory/grid-engine/commit/19c870bf2353753bd378be002b711db3f974d0f0) Thanks [@wontory](https://github.com/wontory)! - Function filters and sorts (column `filterFn` / `sortFn`, global filter functions and core column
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

## 0.3.0

### Minor Changes

- [`c2ac9db`](https://github.com/wontory/grid-engine/commit/c2ac9db74330b1955e4514eebbf8e52ac0d5f410) Thanks [@wontory](https://github.com/wontory)! - Engine mode can run the table's own filter, sort and global filter functions. They are opt-in
  through the new `/functions` entry (`extensions: [engineFunctions()]`, `engineCustomFilters`),
  run on lightweight engine rows, and run in the worker when registered by name (`/worker` entry,
  `startTableWorkerRuntime`). Sort functions with `handlesDirection` receive the direction.
  `processing` now hands single stages back to the table, `sortUndefined` (numeric values included)
  and `invertSorting` map onto the engine, and the React hooks accept `data` and `syncInRender`.
  Core adds named comparators (main thread, sorted index and worker), `sortUndefined: "low" |
  "high" | false`, query `context`, worker forms for custom stages (`startWorkerRuntime({
  extension, comparators })`), `engine.data.getPosition` and `engine.deferEvents`.
  `engineFilteredRowModel` was removed in favor of engine mode.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- Initial release. Framework-agnostic data engine for large data grids.
  - Row storage with stable row identity, and mutations (`insert`, `update`, `setField`, `upsert`, `delete`, `replace` with diffing) that can be batched and are rolled back if a batch throws.
  - Incremental query pipeline: filter, global filter, sort, group, aggregate, expand and paginate. After an update, only the affected rows are evaluated again.
  - Hash and sorted indexes, and result caches invalidated by the columns they depend on.
  - Time-sliced scheduler and Web Worker execution (`@grid-engine/core/worker`).
  - Remote data sources, tree data, lazy child loading and detail rows.
  - Row, column and cell access for virtualization.
