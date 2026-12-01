# @grid-engine/core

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
