# @grid-engine/adapter-tanstack-table-v8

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
