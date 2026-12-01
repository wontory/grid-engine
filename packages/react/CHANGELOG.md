# @grid-engine/react

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @grid-engine/core@0.2.0

## 0.1.0

### Minor Changes

- Initial release. React bindings built on `useSyncExternalStore`.
  - `useGridEngine` and `createGridEngineContext` to create an engine and share it with a subtree.
  - Subscriptions scoped to what a component reads, from version and snapshot down to a single cell (`useEngineCell`), so unrelated changes do not re-render it.
