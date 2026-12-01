---
"@grid-engine/core": minor
"@grid-engine/adapter-tanstack-table": minor
"@grid-engine/adapter-tanstack-table-v8": minor
---

Engine mode can run the table's own filter, sort and global filter functions. They are opt-in
through the new `/functions` entry (`extensions: [engineFunctions()]`, `engineCustomFilters`),
run on lightweight engine rows, and run in the worker when registered by name (`/worker` entry,
`startTableWorkerRuntime`). Sort functions with `handlesDirection` receive the direction.
`processing` now hands single stages back to the table, `sortUndefined` (numeric values included)
and `invertSorting` map onto the engine, and the React hooks accept `data` and `syncInRender`.
Core adds named comparators (main thread, sorted index and worker), `sortUndefined: "low" |
"high" | false`, query `context`, worker forms for custom stages (`startWorkerRuntime({
extension, comparators })`), `engine.data.getPosition` and `engine.deferEvents`.
`engineFilteredRowModel` was removed in favor of engine mode.
