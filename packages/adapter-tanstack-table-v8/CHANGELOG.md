# @grid-engine/adapter-tanstack-table-v8

## 0.1.0

### Minor Changes

- Initial release. TanStack Table v8 integration with the same `engine` and `compatibility` modes as the v9 adapter.
  - `useEngineTable` for React. Without React, use `createTableSync`.
  - Pagination runs in the engine only with `processing: { pagination: true }`, because v8 always carries a default pagination state.
