# @grid-engine/adapter-tanstack-virtual

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @grid-engine/core@0.2.0

## 0.1.0

### Minor Changes

- Initial release. TanStack Virtual integration.
  - Row, column and two-dimensional virtualization with pinned columns (`useEngineGrid`).
  - Row keys are row ids, so measured heights follow rows across sorting and expansion.
  - In remote range mode, the visible range loads its rows.
  - Framework-free helpers: `rowVirtualizerOptions`, `columnVirtualizerOptions`, `bindVirtualizer`, `getGridWindow`.
