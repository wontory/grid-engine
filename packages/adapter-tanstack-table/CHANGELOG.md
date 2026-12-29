# @grid-engine/adapter-tanstack-table

## 0.3.6

### Patch Changes

- Updated dependencies [[`0a6a5b2`](https://github.com/wontory/grid-engine/commit/0a6a5b29a9947406283829fb2e3339d7c9d8af2a)]:
  - @grid-engine/core@0.3.6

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
- Updated dependencies [[`be2a281`](https://github.com/wontory/grid-engine/commit/be2a281bd790c551e529e7842921e27603791559)]:
  - @grid-engine/core@0.3.5

## 0.3.4

### Patch Changes

- [`cc2b8a9`](https://github.com/wontory/grid-engine/commit/cc2b8a9ce13852da2ffe041e142f31941817c22b) Thanks [@wontory](https://github.com/wontory)! - Every error the packages throw is now a `GridEngineError`. The new code `INVALID_STATE` covers calls made in the wrong place, such as `useGridEngineContext` outside its provider.
- Updated dependencies [[`cc2b8a9`](https://github.com/wontory/grid-engine/commit/cc2b8a9ce13852da2ffe041e142f31941817c22b)]:
  - @grid-engine/core@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies [[`f218df4`](https://github.com/wontory/grid-engine/commit/f218df437c313db2337fa1fcbd0210b08ab05832)]:
  - @grid-engine/core@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies [[`074192f`](https://github.com/wontory/grid-engine/commit/074192f2588208173edfab466457ba7318818668)]:
  - @grid-engine/core@0.3.2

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
- Updated dependencies [[`19c870b`](https://github.com/wontory/grid-engine/commit/19c870bf2353753bd378be002b711db3f974d0f0)]:
  - @grid-engine/core@0.3.1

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

### Patch Changes

- Updated dependencies [[`c2ac9db`](https://github.com/wontory/grid-engine/commit/c2ac9db74330b1955e4514eebbf8e52ac0d5f410)]:
  - @grid-engine/core@0.3.0

## 0.2.0

### Minor Changes

- [`e3fa6ce`](https://github.com/wontory/grid-engine/commit/e3fa6ce3b7c7f92f6dda4d33e314c2ca69ff3f37) Thanks [@wontory](https://github.com/wontory)! - Add `engineFilteredRowModel`, a filter-stage row model: the table keeps its own core row model while the engine filters and sorts with the table's own filter and sorting functions.

### Patch Changes

- Updated dependencies []:
  - @grid-engine/core@0.2.0

## 0.1.0

### Minor Changes

- Initial release. TanStack Table v9 integration.
  - `mode: "engine"`: the engine filters, sorts, groups, expands and paginates through a custom core row model. Only rows in the result are created, and unchanged row objects are reused.
  - `mode: "compatibility"`: TanStack's row models run on engine data, while the engine provides identity, child rows and mutations.
  - Table state stays with the table and is mirrored into the engine. A React hook (`useEngineTable`) and framework-free helpers are both available.
