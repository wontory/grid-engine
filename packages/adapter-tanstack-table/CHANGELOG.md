# @grid-engine/adapter-tanstack-table

## 0.1.0

### Minor Changes

- Initial release. TanStack Table v9 integration.
  - `mode: "engine"`: the engine filters, sorts, groups, expands and paginates through a custom core row model. Only rows in the result are created, and unchanged row objects are reused.
  - `mode: "compatibility"`: TanStack's row models run on engine data, while the engine provides identity, child rows and mutations.
  - Table state stays with the table and is mirrored into the engine. A React hook (`useEngineTable`) and framework-free helpers are both available.
