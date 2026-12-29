---
'@grid-engine/core': patch
'@grid-engine/react': patch
'@grid-engine/adapter-tanstack-table': patch
'@grid-engine/adapter-tanstack-table-v8': patch
'@grid-engine/adapter-tanstack-virtual': patch
---

Fixes:

- Filtering no longer misses rows after the context changes, or after a new value for a column with its own `filterFn`.
- In range mode, an earlier snapshot stays as it was and the order version follows the rows.
- `useEngineTable` and `useEngineQuery` pass their data and query to a new engine when the `engine` argument changes, and the table shows its rows.
- `bindVirtualizer` keeps the virtualizer's own `onChange`.
- The v8 `createTableSync` keeps the table's `rowCount` current.
- Deleting a parent with a very large number of children works.
- Unsubscribing from a cell twice and cancelling a finished task do nothing.

`EngineTableOptionsInput`, `RowVirtualizerInput` and `ColumnVirtualizerInput` are now called `EngineTableOptions`, `RowVirtualizerOptions` and `ColumnVirtualizerOptions`. The old names still work and are deprecated.
