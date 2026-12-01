# @grid-engine/adapter-tanstack-table-v8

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

- Initial release. TanStack Table v8 integration with the same `engine` and `compatibility` modes as the v9 adapter.
  - `useEngineTable` for React. Without React, use `createTableSync`.
  - Pagination runs in the engine only with `processing: { pagination: true }`, because v8 always carries a default pagination state.
