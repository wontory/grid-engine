# @grid-engine/react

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

- Updated dependencies [[`19c870b`](https://github.com/wontory/grid-engine/commit/19c870bf2353753bd378be002b711db3f974d0f0)]:
  - @grid-engine/core@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [[`c2ac9db`](https://github.com/wontory/grid-engine/commit/c2ac9db74330b1955e4514eebbf8e52ac0d5f410)]:
  - @grid-engine/core@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @grid-engine/core@0.2.0

## 0.1.0

### Minor Changes

- Initial release. React bindings built on `useSyncExternalStore`.
  - `useGridEngine` and `createGridEngineContext` to create an engine and share it with a subtree.
  - Subscriptions scoped to what a component reads, from version and snapshot down to a single cell (`useEngineCell`), so unrelated changes do not re-render it.
