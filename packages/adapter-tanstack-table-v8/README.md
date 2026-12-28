# @grid-engine/adapter-tanstack-table-v8

TanStack Table **v8** integration for Grid Engine. For v9 use
[`@grid-engine/adapter-tanstack-table`](../adapter-tanstack-table).

Part of [Grid Engine](https://github.com/wontory/grid-engine): a data engine that cuts the cost of storing, processing and querying data in large data grids, under TanStack Table and TanStack Virtual.

```bash
pnpm add @grid-engine/core @grid-engine/adapter-tanstack-table-v8 @tanstack/react-table@8
```

## React

```tsx
import { useEngineTable } from "@grid-engine/adapter-tanstack-table-v8/react";

function Orders() {
  const table = useEngineTable(engine, { columns });
  return table.getRowModel().rows.map((row) => <OrderRow key={row.id} row={row} />);
}
```

## Modes

- `mode: "engine"` (default): `getCoreRowModel` reads the engine result and the table's processing
  is turned off with the `manual*` options.
- `mode: "compatibility"`: TanStack's row models run on the engine data.

v8 always carries pagination state (page size 10), so the engine paginates only when asked to:

```ts
useEngineTable(engine, { columns, processing: { pagination: true } });
```

## Framework-free

Call the function returned by `createTableSync(engine, table)` after each state
change (for example from `onStateChange`), and build the columns with
`withEngineAccessors(columns, engine, { defaultColumn, sortDescFirst })` when the table sets those
options: it fills a `filterFn` and a first sort direction only where neither the column,
`defaultColumn` nor the table sets one. Filter and sort state for columns the table does not have
(or that cannot sort) is ignored, as in TanStack's row models.

## Custom functions in engine mode

The main entry maps built-in names onto the engine's own operators and comparators. To run the
table's own functions in engine mode, add one extension from the `/functions` entry:

```tsx
import { engineFunctions } from "@grid-engine/adapter-tanstack-table-v8/functions";

const extensions = [engineFunctions()]; // stable: module scope or useMemo
useEngineTable(engine, { columns, extensions, sortingFns, globalFilterFn: "search" });
```

`engineFunctions()` runs function and registered (in the table's `filterFns` / `sortingFns` options, TanStack's built-ins included)
column `filterFn` / `sortingFn` and the table's `globalFilterFn`, with `resolveFilterValue`.
Only an explicit `false` from a column `filterFn` removes a row; the global filter keeps a row when
any searchable column matches. Built-in names keep their engine operators, indexes and worker paths.
Options: `context` (below) and `getColumnCanGlobalFilter` (limits the searched columns).

Functions receive an **engine row** (`EngineRow<TData>`), not a TanStack `Row`: `id`, `index`
(base position in the engine data), `original`, `depth` (`0`), `parentId`, `getValue(columnId)`
(cached per row and column) and `getUniqueValues(columnId)`. There are no feature methods. One
engine row exists per data object and is reused across queries. `EngineRow` is a structural subset
of `Row`, so functions typed for it are valid `filterFn` / `sortingFn` values, and TanStack's own
built-ins (they only call `getValue`) work on it:

```ts
import { sortingFns as tanstackSortingFns } from "@tanstack/react-table";
import type { EngineRow } from "@grid-engine/adapter-tanstack-table-v8/functions";

function inRange(row: EngineRow<Order>, columnId: string, [min, max]: [number, number]) {
  const value = Number(row.getValue(columnId));
  return value >= min && value <= max;
}

// Exact TanStack order: register TanStack's function under a name of your own.
export const sortingFns = { tanstackAlphanumeric: tanstackSortingFns.alphanumeric };
```

### In the worker

Inline functions run on the main thread (time-sliced above `asyncThreshold`; a development warning
says which column fell back and why). To run them in the worker, register them by name and start
the worker with the same columns and registries, imported from a module both sides share:

```ts
// table-functions.ts (imported by the app and the worker)
export const filterFns = { inRange };
export const sortingFns = { byPriority };

// app
useEngineTable(engine, { columns, extensions, filterFns, sortingFns });
const columns = [
  // The functions read only the column value.
  { accessorKey: "amount", filterFn: "inRange", meta: { engine: { dependsOn: [] } } },
  { accessorKey: "status", sortingFn: "byPriority", meta: { engine: { dependsOn: [] } } },
];

// engine.worker.ts
import { startTableWorkerRuntime } from "@grid-engine/adapter-tanstack-table-v8/worker";
startTableWorkerRuntime({ columns, filterFns, sortingFns, globalFilterFn: "search" });
```

- Functions receive the whole row, so a function stage depends on the whole row unless the column
  declares the top-level fields its functions read in `meta.engine.dependsOn` (`[]` when they
  read only the column value; an accessorKey's own field is always included). Undeclared stages
  are recomputed for any update of a row and run on the main thread (with a worker, a
  development warning says so). Built-in names keep their precise dependencies.
- A stage runs in the worker when its function is registered and the column declares
  `dependsOn`. The worker replicates those fields only; registered functions may read only those
  fields, the filter value and the context.
- `engineFunctions({ context })` is external state the functions read through
  `getEngineContext(row)`. It must be structured-clone data; it is sent to the worker when it
  changes (by identity), and a new context recomputes custom stages.
- In the worker, `row.index` is the storage slot and `row.id` comes from the `getRowId` option of
  `startTableWorkerRuntime` (default: the slot).
- Serializable stages of a query keep running in the worker; the rest is applied on the main
  thread to the worker's output.

## Escape hatches

| Need                                    | One line                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| Any filter or sort logic, in the worker | `filterFns: { inRange }` + `{ accessorKey: "amount", filterFn: "inRange" }`           |
| Ordering that depends on the direction  | `byTier.handlesDirection = true` (receives `{ desc }`, result is final)               |
| Nil values handled by the comparator    | `{ accessorKey: "rank", sortingFn: "byRank", sortUndefined: false }`                  |
| Rules table state cannot express        | `engineCustomFilters((state) => [{ key: "or", predicate: (r) => r.a > 1 \|\| r.b }])` |
| External state in functions             | `engineFunctions({ context: { holidays } })` + `getEngineContext(row)`                |
| Same-render results (sync engine)       | `useEngineTable(engine, { ..., syncInRender: true })`                                 |
| TanStack's own row models               | `useEngineTable(engine, { ..., mode: "compatibility" })`                              |
| A single stage back to the table        | `processing: { sorting: false }` + `getSortedRowModel()`                              |
| Anything else                           | `engine.query.set({ ... })`, `engine.data`, `engine.access.rows`                      |

A direction-aware sort function, registered once (it runs in the worker too):

```ts
// Odd lots (under 100) last in both directions; the rest follows the direction.
export function oddLotsLast(rowA: EngineRow<Trade>, rowB: EngineRow<Trade>, id: string, { desc }) {
  const a = Number(rowA.getValue(id));
  const b = Number(rowB.getValue(id));
  if (a < 100 !== b < 100) return a < 100 ? 1 : -1;
  return desc ? b - a : a - b;
}
oddLotsLast.handlesDirection = true;
```

## Requirements and how to opt out

| The engine expects                                                                            | Opt out / alternative                                                                                         |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Engine mode: the core row model holds result rows only                                        | `processing: { stage: false }` per stage, `mode: "compatibility"`, or read `engine.data` directly             |
| Stable row ids: the engine's `getRowId`, else the row's `id` field, else its position         | Pass `getRowId` when rows have no `id`; position ids change when rows move, and so do selection and row reuse |
| Immutable updates: `replace(data, { diff: true })` (and the `data` option) diffs by reference | Mutate through `engine.data.update` / `insert` / `remove`, or `replace(data)` without `diff`                  |
| Table state reaches the engine after render (layout effect)                                   | `syncInRender: true` with a synchronous engine, or call the state sync yourself                               |
| Worker functions registered by name, with `meta.engine.dependsOn`                             | Other functions keep working on the main thread (time-sliced, dev warning)                                    |
| Built-in names use the engine's comparators                                                   | Register any comparator (TanStack's own included) by another name                                             |

## Selection

Selection belongs to the table. In engine mode the selected row model covers result rows
(selected rows hidden by a filter or another page are not in it). The full selection is the
table state plus the engine data:

```ts
// Selection keys are strings; map them back first when the engine's ids are numbers.
const selected = Object.keys(table.getState().rowSelection).flatMap(
  (id) => engine.data.get(id) ?? [],
);
```

Use `engine.data.size` (all rows) next to `table.getRowCount()` (result rows) to tell "no data"
from "no results".

## Rendering and data

`syncInRender: true` applies table state (and the `data` option) when the table reads its rows,
so `getRowModel()` reflects new state in the same render when the engine runs synchronously
(`execution: { mode: "sync" }`, or below the async threshold without a worker). Engine events it
causes are delivered after the render (`engine.deferEvents`). Asynchronous engines (worker or
time-sliced runs) still deliver results in a later render.

## Differences from TanStack

- Built-in names (`alphanumeric`, `text`, `basic`, `datetime`, `auto`, and the case-sensitive
  variants) use the engine's comparators: mixed digit / letter strings and case can order
  differently, `auto` infers from the first non-nil value, and `null` is placed like `undefined`.
  Register TanStack's function by another name for its exact order.
- `sortUndefined` maps onto engine placement: `1` (default) / `-1` like the highest / lowest
  values, `"first"` / `"last"` in both directions, `false` hands nil values to the comparator.
- Filter meta (`addMeta`) is not stored, and TanStack's default `getColumnCanGlobalFilter`
  (first-row type check) is not applied; pass your own to `engineFunctions`.
- Each custom stage reads every row through an engine row: about 2–3× the cost of a built-in
  operator (see `docs/benchmarks/README.md`).

## Column options

```ts
{ accessorKey: 'amount', meta: { engine: { index: ['sorted', 'block'], aggregationFn: 'sum' } } }
```

Group and detail rows: `getEngineRowKind(row.original)` / `getEngineRowView(row.original)`.
Group rows have no `subRows`; render them with `row.getIsGrouped()` and `cell.getValue()`.

Documentation, examples and the demo: https://github.com/wontory/grid-engine

MIT License
