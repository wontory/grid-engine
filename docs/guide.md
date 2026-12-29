# Grid Engine guide

The full API by topic, beyond the [quick start](../README.md#quick-start). For how it works inside, see [Architecture](architecture.md).

- [Creating an engine](#creating-an-engine)
- [Data (`engine.data`)](#data-enginedata)
- [Query (`engine.query`)](#query-enginequery)
- [Access (`engine.access`)](#access-engineaccess)
- [Expansion (`engine.expansion`)](#expansion-engineexpansion)
- [Remote data](#remote-data)
- [Execution, lifecycle and observability](#execution-lifecycle-and-observability)
- [TanStack Table](#tanstack-table)
- [Custom table functions](#custom-table-functions)
- [Table options and differences](#table-options-and-differences)
- [TanStack Virtual](#tanstack-virtual)
- [React](#react)
- [Errors](#errors)
- [Limitations](#limitations)

## Creating an engine

```ts
import { createGridEngine } from '@grid-engine/core';

const engine = createGridEngine<Order, OrderDetail>({
  data, // initial data (optional)
  getRowId: (row) => row.id, // default: row.id
  columns: [
    { id: 'status', accessorKey: 'status', index: 'hash' },
    { id: 'amount', accessorKey: 'amount', index: ['sorted', 'block'], aggregationFn: 'sum' },
    { id: 'total', accessorFn: (order) => order.price * order.qty, dependsOn: ['price', 'qty'] },
  ],
  tree: { getSubRows: (row) => row.children }, // or getParentId / childDataSource
  detail: { detailDataSource: { getDetail: (id, ctx) => api.detail(id, ctx.signal) } },
  remote: { dataSource, mode: 'all' }, // or 'range'
  execution: {
    worker: () => new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }),
  },
  cache: { maxEntries: 32, maxCachedIds: 5_000_000 },
  memory: { maxRows: 2_000_000 },
  onError: (error) => report(error),
});
```

Worker file:

```ts
// engine.worker.ts
import { startWorkerRuntime } from '@grid-engine/core/worker';

startWorkerRuntime();
```

Every option is optional. The `cache` numbers are the defaults, and `maxRows` has no limit by default.

If the worker fails to load, the error goes to `onError` and queries run on the main thread.

## Data (`engine.data`)

| Method | Description |
| --- | --- |
| `insert(rowOrRows, { parentId? })` | Insert. Throws `DUPLICATE_ID` if the id already exists |
| `update(id, patch \| (row) => row, { expectedVersion? })` | Tracks only changed fields. Throws `MUTATION_CONFLICT` on a version mismatch |
| `setField(id, field, value, { expectedVersion? })` | Sets one field, typed by the row type |
| `updateMany`, `upsert`, `delete(idOrIds)` | Bulk operations. Deleting a parent also deletes its children |
| `replace(rows, { diff = true })` | Keyed-diff replace. Unchanged rows keep their identity and cache |
| `batch(fn)` | One commit, one notification. Rolls everything back on an exception |
| `get`, `has`, `getVersion`, `resolveId`, `getRootData`, `getChildren`, `getColumnVersion`, `size` | Lookups |
| `getPosition(id)` | Base-order position (storage slot) of a row |

## Query (`engine.query`)

```ts
engine.query.set({
  filters: [{ columnId: 'status', operator: 'equals', value: 'open' }],
  globalFilter: 'acme',
  sorting: [{ columnId: 'amount', desc: true }],
  grouping: ['region'],
  expanded: { 'region:EU': true },
  includeDetailRows: true,
  pagination: { pageIndex: 0, pageSize: 100 },
  execution: { location: 'auto', remote: { sorting: false } },
});

await engine.query.execute(query); // resolves when the result is visible (worker / time slicing / remote)
engine.query.explain(query); // access path, cache hit, execution location
engine.query.getState(); // idle | running | error, location
```

### Operators

`equals notEquals contains notContains startsWith endsWith gt gte lt lte between in notIn isEmpty isNotEmpty arrIncludes`

A filter without an operator uses the column's `filterFn`. If there is none, the value decides: a string means `contains`, `[min, max]` means `between`, and an array means `in`.

### Your own filters and sorts

```ts
import { createGridEngine } from '@grid-engine/core';
import type { NamedComparator } from '@grid-engine/core';

const byTier: NamedComparator = {
  name: 'byTier',
  key: (value) => TIERS.indexOf(String(value)), // once per row and sort
  compare: (a, b) => Number(a) - Number(b),
};

const engine = createGridEngine<Order>({
  data,
  columns: [
    {
      id: 'amount',
      accessorKey: 'amount',
      filterFn: (value, minimum) => Number(value) >= Number(minimum), // the row comes third
      dependsOn: [], // reads nothing besides the column's own field
    },
    { id: 'tier', accessorKey: 'tier', sortingFn: byTier, sortUndefined: 'last' },
  ],
});

engine.query.set({
  customFilters: [
    {
      key: 'large-or-loss',
      predicate: (row) => row.amount >= 4500 || row.profit <= -9000,
      dependsOn: ['amount', 'profit'],
    },
  ],
});
```

- **`dependsOn`**: a column `filterFn` also receives the whole row, so any edit to the row runs it again. List the fields it reads besides the column's own, and only edits to those do.
- **`sortUndefined`**: `'first'` and `'last'` hold in both directions. `'low'` and `'high'` place empty values like the lowest or highest value, so they follow the direction. `false` passes them to the comparator.
- **Named comparators** can back a sorted index. Set `handlesDirection: true` when `compare(a, b, { desc })` handles the direction itself: its result is then final, and no sorted index is used.

### Running them in the worker

Functions run on the main thread by default, on the worker's output for the rest of the query. To move one to the worker:

- **Named comparators**: register the same one in the worker with `startWorkerRuntime({ comparators: [byTier] })`, or `createInlineWorker({ comparators })`.
- **Other stages**: give a custom filter `worker: { spec, fields }`, or a column `workerSort`, and handle the spec in `startWorkerRuntime({ extension })`. The worker holds only the listed top-level fields.
- **`context: { key, value }`** passes outside state to custom functions. The key is part of the cache keys, and the value is sent to the worker when the key changes.

## Access (`engine.access`)

```ts
const { rows, columns, cells } = engine.access;
rows.getCount();
rows.getByIndex(index);
rows.getById(id);
rows.getIndexById(id);
rows.ensureRange(start, end);
rows.getRange(start, end);
rows.getTotalCount(); // rows before pagination
columns.setLayout({ order, visibility, pinning: { left, right }, sizing });
columns.getRegion('center');
columns.findIndexAtOffset(scrollLeft);
cells.getValue(rowId, columnId);
cells.getValueAt(rowIndex, columnIndex);
rows.subscribe(id, listener);
cells.subscribe(id, columnId, listener);
```

`RowView`: `id, index, kind ('data' | 'group' | 'detail' | 'placeholder'), depth, parentId, data, version, groupingColumnId, groupingValue, leafCount, leafIds, aggregates, canExpand, isExpanded, getValue(columnId)`.

## Expansion (`engine.expansion`)

`canExpand, hasDetail, getChildrenState, getDetailState, loadChildren, loadDetail, retryChildren, retryDetail, sync(expanded)`. `LoadState`: `{ status: 'idle' | 'loading' | 'success' | 'error', data, error, attempts, updatedAt }`.

## Remote data

```ts
import type { DataSource } from '@grid-engine/core';

const dataSource: DataSource<Order> = {
  capabilities: { filtering: true, sorting: true, pagination: true },
  fetch: async (query, { signal, range, requestId }) => {
    const response = await fetch(`/orders?${toParams(query)}`, { signal });
    return response.json(); // { rows, totalCount?, aggregates? }
  },
};
```

## Execution, lifecycle and observability

- `engine.execution.schedule(task, { priority, key, signal })`, `whenIdle()`.
- `engine.subscribe(listener)`, `engine.on('error', listener)`.
- `engine.deferEvents(fn)`: change events and row / cell notifications caused inside `fn` are delivered in a microtask (work done during a UI render).
- `engine.getSnapshot()`: returns a new object only when the result changes. Keeps the result exactly as it was at computation time.
- `engine.getVersion()`: `{ data, structure, result, columns }`. Returns a new object only when a version changes.
- `engine.getMetrics()`: queries (full / incremental / cache / worker / remote, last strategy, per-stage timings), cache, commits, notifications, worker, remote, memory.
- `engine.destroy()`: cleans up subscriptions, workers, loading and cache. Later calls throw `DESTROYED`.

## TanStack Table

The adapters for v9 (`@grid-engine/adapter-tanstack-table`) and v8 (`@grid-engine/adapter-tanstack-table-v8`) work the same way. The examples use v9. In v8, import from the v8 package, and:

- There is no `features`: pass `filterFns` and `sortingFns` as table options.
- `sortFn` and `sortFns` are called `sortingFn` and `sortingFns`.
- Pagination is opt-in, because v8 always carries pagination state (page size 10): `processing: { pagination: true }`.

```tsx
import { useEngineTable } from '@grid-engine/adapter-tanstack-table/react';

const table = useEngineTable(engine, {
  features,
  columns,
  mode: 'engine', // or 'compatibility'
  processing: { sorting: false }, // hands single stages back to the table
  extensions, // see "Custom table functions"
  data, // optional: replaces the engine data when it changes
  syncInRender: false,
});
```

- **`mode: 'engine'`** (default): the engine filters, sorts, groups, expands and paginates. The table's own processing is turned off with the `manual*` options. Only rows in the result are created, and unchanged row objects are reused.
- **`mode: 'compatibility'`**: TanStack's own row models run on `engine.data.getRootData()`. The engine provides data, identity, child rows (lazy loading included) and mutations.
- **`processing`**: `{ filtering?, sorting?, grouping?, expanding?, pagination? }`. Register TanStack's row model for each stage you hand back.
- **`syncInRender: true`** applies table state and `data` when the table reads its rows, so `getRowModel()` is up to date in the same render. This needs an engine that runs synchronously: `execution: { mode: 'sync' }`, or data below the async threshold without a worker. Engine events it causes are delivered after the render. Other engines still deliver results in a later one.

Table state (sorting, filters, grouping, expanded, pagination, selection, column order, visibility, sizing and pinning) stays with the table and is mirrored into the engine. State for columns the table does not have, or cannot sort, is ignored as in TanStack's row models.

### Columns

```ts
const columns = [
  {
    accessorKey: 'amount',
    meta: { engine: { index: ['sorted', 'block'], aggregationFn: 'sum' } },
  },
];
```

- `meta.engine` takes `index`, `dependsOn`, `aggregationFn` and `filterOperator`.
- Options resolve as in TanStack: `defaultColumn`, then the column, then table options such as `sortDescFirst`.
- `getEngineRowKind(row.original)` and `getEngineRowView(row.original)` tell group and detail rows apart.

### Selection

Selection belongs to the table. In engine mode the selected row model covers result rows only, so rows hidden by a filter or on another page are not in it. The full selection is the table state plus the engine data:

```ts
// v8: table.getState().rowSelection
const { rowSelection } = table.store.state;
// Selection keys are strings; map them back first when the engine's ids are numbers.
const selected = Object.keys(rowSelection).flatMap((id) => engine.data.get(id) ?? []);
```

Compare `engine.data.size` (all rows) with `table.getRowCount()` (result rows) to tell "no data" from "no results".

### Without a framework

```ts
import {
  connectTableToEngine,
  createEngineTableOptions,
  engineCoreRowModel,
  withEngineAccessors,
} from '@grid-engine/adapter-tanstack-table';

const features = tableFeatures({ rowSortingFeature, coreRowModel: engineCoreRowModel(engine) });
const tableOptions = { defaultColumn, sortDescFirst: false }; // if the table sets them
const table = constructTable({
  ...tableOptions,
  features,
  columns: withEngineAccessors(columns, engine, tableOptions),
  ...createEngineTableOptions(engine),
});
const disconnect = connectTableToEngine(engine, table); // takes { extensions } as a third argument
```

- `withEngineAccessors` fills in a `filterFn` and a first sort direction where neither the column, `defaultColumn` nor the table sets one. Pass it the table's `defaultColumn` and `sortDescFirst`; `useEngineTable` does this itself.
- In v8, use `createTableSync(engine, table, { extensions })` instead of `connectTableToEngine`, and call the function it returns after each state change, for example from `onStateChange`.

## Custom table functions

The main entry maps built-in names onto the engine's own operators and comparators. To run the table's own functions in engine mode, add one extension from the `/functions` entry:

```tsx
import { engineFunctions } from '@grid-engine/adapter-tanstack-table/functions';
import { useEngineTable } from '@grid-engine/adapter-tanstack-table/react';

const extensions = [engineFunctions()]; // stable: module scope or useMemo
useEngineTable(engine, { features, columns, extensions, globalFilterFn: 'search' });
```

- It runs a column's `filterFn` and `sortFn` (inline, or registered in the table's `filterFns` and `sortFns`) and the table's `globalFilterFn`, with `resolveFilterValue`. In v8, TanStack's built-ins are registered too.
- Only an explicit `false` from a column `filterFn` removes a row. The global filter keeps a row when any searchable column matches.
- Built-in names keep their engine operators, indexes and worker paths.
- Options: `context` (see below) and `getColumnCanGlobalFilter`, which limits the searched columns.

Functions receive an **engine row** (`EngineRow<TData>`), not a TanStack `Row`:

- It has `id`, `index` (base position in the engine data), `original`, `depth` (`0`), `parentId`, `getValue(columnId)` (cached per row and column) and `getUniqueValues(columnId)`, but no feature methods.
- There is one engine row per data object, reused across queries.
- `EngineRow` is a structural subset of `Row`, so functions typed for it are valid `filterFn` and `sortFn` values. TanStack's own built-ins only call `getValue`, so they work on it.

```ts
import type { EngineRow } from '@grid-engine/adapter-tanstack-table/functions';
import { sortFn_alphanumeric } from '@tanstack/react-table';

function inRange(row: EngineRow<Order>, columnId: string, [min, max]: [number, number]) {
  const value = Number(row.getValue(columnId));
  return value >= min && value <= max;
}

// Exact TanStack order: register TanStack's function under a name of your own.
export const sortFns = { tanstackAlphanumeric: sortFn_alphanumeric };
```

### Table functions in the worker

Inline functions run on the main thread, time-sliced above `asyncThreshold`. A development warning says which column fell back and why. To run functions in the worker, register them by name and start the worker with the same columns and registries, from a module both sides import:

```ts
// table-functions.ts (imported by the app and the worker)
export const filterFns = { inRange };
export const sortFns = { byPriority };

// app
const features = tableFeatures({ columnFilteringFeature, rowSortingFeature, filterFns, sortFns });
const columns = [
  // The functions read only the column value.
  { accessorKey: 'amount', filterFn: 'inRange', meta: { engine: { dependsOn: [] } } },
  { accessorKey: 'status', sortFn: 'byPriority', meta: { engine: { dependsOn: [] } } },
];

// engine.worker.ts
import { startTableWorkerRuntime } from '@grid-engine/adapter-tanstack-table/worker';

startTableWorkerRuntime({ columns, filterFns, sortFns, globalFilterFn: 'search' });
```

- **`dependsOn`** lists the top-level fields a column's functions read: `[]` when they read only the column value. An `accessorKey`'s own field is always included. Without it, the stage depends on the whole row: any edit to a row runs it again, and it stays on the main thread. Built-in names keep their precise dependencies.
- **The worker** runs a stage when its function is registered and the column declares `dependsOn`. It holds only those fields, so registered functions may read only them, the filter value and the context.
- **`engineFunctions({ context })`** is outside state, read through `getEngineContext(row)`. It must be structured-clone data. It is sent to the worker when it changes (by identity), and a new context recomputes custom stages.
- **Row identity in the worker**: `row.index` is the storage slot, and `row.id` comes from the `getRowId` option of `startTableWorkerRuntime` (default: the slot).
- Stages that can be sent to the worker keep running there. The rest is applied to its output on the main thread.

### Sorts that handle the direction

Set `handlesDirection`, and the function receives `{ desc }` and its result is final. Registered once, it runs in the worker too:

```ts
import type { EngineRow } from '@grid-engine/adapter-tanstack-table/functions';

// Odd lots (under 100) last in both directions; the rest follows the direction.
export function oddLotsLast(
  rowA: EngineRow<Trade>,
  rowB: EngineRow<Trade>,
  id: string,
  { desc }: { desc: boolean },
) {
  const a = Number(rowA.getValue(id));
  const b = Number(rowB.getValue(id));
  if (a < 100 !== b < 100) return a < 100 ? 1 : -1;
  return desc ? b - a : a - b;
}
oddLotsLast.handlesDirection = true;
```

## Table options and differences

| To get | Use |
| --- | --- |
| Any filter or sort logic, in the worker | `filterFns: { inRange }` + `{ accessorKey: 'amount', filterFn: 'inRange' }` |
| Ordering that depends on the direction | `byTier.handlesDirection = true` (receives `{ desc }`, result is final) |
| Nil values handled by the comparator | `{ accessorKey: 'rank', sortFn: 'byRank', sortUndefined: false }` |
| Rules table state cannot express | `engineCustomFilters((state) => [{ key: 'or', predicate: (row) => row.large \|\| row.loss }])` |
| External state in functions | `engineFunctions({ context: { holidays } })` + `getEngineContext(row)` |
| Same-render results (sync engine) | `useEngineTable(engine, { ..., syncInRender: true })` |
| TanStack's own row models | `useEngineTable(engine, { ..., mode: 'compatibility' })` |
| A single stage back to the table | `processing: { sorting: false }` + `features.sortedRowModel` |
| Anything else | `engine.query.set({ ... })`, `engine.data`, `engine.access.rows` |

### What the engine expects

| The engine expects | Opt out / alternative |
| --- | --- |
| Engine mode: the core row model holds result rows only | `processing: { stage: false }` per stage, `mode: 'compatibility'`, or read `engine.data` directly |
| Stable row ids: the engine's `getRowId`, else the row's `id` field, else its position | Pass `getRowId` when rows have no `id`; position ids change when rows move, and so do selection and row reuse |
| Immutable updates: `replace(data, { diff: true })` (and the `data` option) diffs by reference | Mutate through `engine.data.update` / `insert` / `delete`, or `replace(data, { diff: false })` |
| Table state reaches the engine after render (layout effect) | `syncInRender: true` with a synchronous engine, or call the state sync yourself |
| Worker functions registered by name, with `meta.engine.dependsOn` | Other functions keep working on the main thread (time-sliced, dev warning) |
| Built-in names use the engine's comparators | Register any comparator (TanStack's own included) by another name |

### Differences from TanStack

- Built-in names (`alphanumeric`, `text`, `basic`, `datetime`, `auto` and the case-sensitive variants) use the engine's comparators: mixed digit / letter strings and case can order differently, `auto` infers from the first non-nil value, and `null` is placed like `undefined`. Register TanStack's function by another name for its exact order.
- `sortUndefined` maps onto engine placement: `1` (default) / `-1` like the highest / lowest values, `'first'` / `'last'` in both directions, `false` hands nil values to the comparator.
- Filter meta (`addMeta`) is not stored, and TanStack's default `getColumnCanGlobalFilter` (first-row type check) is not applied; pass your own to `engineFunctions`.
- Each custom stage reads every row through an engine row: about 2× the time of a built-in sort and 2–5× that of a built-in filter ([benchmarks](benchmarks/README.md#custom-functions-in-engine-mode-browser)).

## TanStack Virtual

```tsx
import { useEngineGrid } from '@grid-engine/adapter-tanstack-virtual/react';

const { rowVirtualizer, window } = useEngineGrid(engine, {
  getScrollElement: () => scrollRef.current,
  rows: { estimateSize: 32, overscan: 6 },
  columns: { overscan: 3 },
});
```

- `useEngineRowVirtualizer` and `useEngineColumnVirtualizer` virtualize one direction only.
- Without a framework: `rowVirtualizerOptions`, `columnVirtualizerOptions`, `bindVirtualizer`, `getGridWindow`.

## React

```tsx
import { createGridEngine } from '@grid-engine/core';
import { useEngineCell, useEngineRowCount, useGridEngine } from '@grid-engine/react';

const engine = useGridEngine(() => createGridEngine<Order>({ data }));
const count = useEngineRowCount(engine);
const amount = useEngineCell(engine, id, 'amount'); // re-renders only when this value changes
```

- `createGridEngineContext<Order>()` shares an engine with a subtree, typed for its rows.
- Rows and cells: `useEngineRowCount`, `useEngineRow`, `useEngineRowAt`, `useEngineCell`.
- Queries and versions: `useEngineQuery`, `useEngineQueryState`, `useEngineVersion`, `useEngineSnapshot`.
- Expansion: `useEngineChildrenState`, `useEngineDetailState`.

## Errors

`GridEngineError.code`: `BACKPRESSURE CANCELLED DATA_SOURCE DESTROYED DUPLICATE_ID INVALID_ARGUMENT INVALID_STATE LOAD MEMORY_LIMIT MUTATION_CONFLICT NOT_FOUND QUERY STALE UNSUPPORTED WORKER`. Use `isGridEngineError(error, 'QUERY')` to tell one kind of error from the others and `isAbortLike(error)` to filter out cancelled and superseded work.

## Limitations

- **Trees and groups**: grouping covers root rows only, so tree children are not part of group aggregates.
- **Tree filters** run again in full on every change, on the main thread.
- **Group rows in engine mode** have empty `subRows`. Render them with `row.getIsGrouped()` and `cell.getValue()`.
- **Snapshots** cover the rows visible in the result. `getById` on any other row returns its current value, and range mode always reads the current data.
- **Sums and means** are updated by difference, so floating-point error can build up. Rebuilding the group resets it.
- **Remote grouping**: which row belongs to which group is decided locally. Only aggregate values can come from the server (`FetchResult.aggregates`).
- **The worker** handles filters and sorts. Grouping, aggregates and queries on `Date` columns run on the main thread, in time slices.
- **Editing a sorted column** copies the result array, about 2 ms for 100K rows and 58 ms for 1M rows.
- **First grouping** is slower than a hand-written single pass. Later edits recompute only the groups they touch ([benchmarks](benchmarks/README.md)).
- **An error in a nested batch** undoes only the change of that call, and the outer batch is then recomputed in full.
