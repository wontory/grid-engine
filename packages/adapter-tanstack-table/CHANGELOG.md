# @grid-engine/adapter-tanstack-table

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
