# Grid Engine guide

The full API by topic, beyond the [quick start](../README.md#quick-start). For how it works inside, see [Architecture](architecture.md).

- [Creating an engine](#creating-an-engine)
- [Data (`engine.data`)](#data-enginedata)
- [Query (`engine.query`)](#query-enginequery)
- [Access (`engine.access`)](#access-engineaccess)
- [Expansion (`engine.expansion`)](#expansion-engineexpansion)
- [Remote data](#remote-data)
- [Execution, lifecycle, and observability](#execution-lifecycle-and-observability)
- [Errors](#errors)
- [Adapters](#adapters)
- [Limitations](#limitations)

## Creating an engine

```ts
import { createGridEngine } from "@grid-engine/core";

const engine = createGridEngine<Order, OrderDetail>({
  data, // initial data (optional)
  getRowId: (row) => row.id, // default: row.id
  columns: [
    { id: "status", accessorKey: "status", index: "hash" },
    { id: "amount", accessorKey: "amount", index: ["sorted", "block"], aggregationFn: "sum" },
    { id: "total", accessorFn: (o) => o.price * o.qty, dependsOn: ["price", "qty"] },
  ],
  tree: { getSubRows: (row) => row.children }, // or getParentId / childDataSource
  detail: { detailDataSource: { getDetail: (id, ctx) => api.detail(id, ctx.signal) } },
  remote: { dataSource, mode: "all" }, // or "range"
  execution: {
    worker: () => new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" }),
  },
  cache: { maxEntries: 32, maxCachedIds: 5_000_000 },
  memory: { maxRows: 2_000_000 },
  onError: (error) => report(error),
});
```

Worker file:

```ts
// engine.worker.ts
import { startWorkerRuntime } from "@grid-engine/core/worker";
startWorkerRuntime();
```

## Data (`engine.data`)

| Method                                                                                            | Description                                                                  |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `insert(rowOrRows, { parentId? })`                                                                | Insert. Throws `DUPLICATE_ID` if the id already exists                       |
| `update(id, patch \| (row) => row, { expectedVersion? })`                                         | Tracks only changed fields. Throws `MUTATION_CONFLICT` on a version mismatch |
| `updateMany`, `upsert`, `delete(idOrIds)`                                                         | Bulk operations. Deleting a parent also deletes its children                 |
| `replace(rows, { diff = true })`                                                                  | Keyed-diff replace. Unchanged rows keep their identity and cache             |
| `batch(fn)`                                                                                       | One commit, one notification. Rolls everything back on an exception          |
| `get`, `has`, `getVersion`, `resolveId`, `getRootData`, `getChildren`, `getColumnVersion`, `size` | Lookups                                                                      |
| `getPosition(id)`                                                                                 | Base-order position (storage slot) of a row                                  |

## Query (`engine.query`)

```ts
engine.query.set({
  filters: [{ columnId: "status", operator: "equals", value: "open" }],
  globalFilter: "acme",
  sorting: [{ columnId: "amount", desc: true }],
  grouping: ["region"],
  expanded: { "region:EU": true },
  includeDetailRows: true,
  pagination: { pageIndex: 0, pageSize: 100 },
  execution: { location: "auto", remote: { sorting: false } },
});

await engine.query.execute(query); // resolves when the result is visible (worker / time slicing / remote)
engine.query.explain(query); // access path, cache hit, execution location
engine.query.getState(); // idle | running | error, location
```

A column `filterFn` receives the row, so it depends on the whole row unless the column declares `dependsOn` (with `accessorKey`, the fields read besides the value). Custom stages: `customFilters: [{ key, predicate, dependsOn, worker? }]`, and columns with a function or named `sortingFn` (plus `workerSort?`). `worker: { spec, fields }` lets the stage run in the worker through a runtime extension (`startWorkerRuntime({ extension })`); the replica holds the listed top-level fields. `context: { key, value }` is external state for custom functions: the key is part of the cache keys and the value is sent to the worker extension when the key changes. Stages without a worker form run on the main thread, applied to the worker's output for the rest of the query.

Columns: `sortUndefined` is `"first" | "last"` (both directions), `"low" | "high"` (placed like the lowest / highest values, flipped with the direction) or `false` (nil values go to the comparator).

Named comparators: `sortingFn: { name, compare(a, b, { desc }), key?, handlesDirection? }`. `key(value)` runs once per row and sort; `handlesDirection: true` makes the result final for the rule's direction (no automatic reversal, no sorted index). A named comparator backs a sorted index and runs in the worker when registered there by name: `startWorkerRuntime({ comparators: [byTier] })` (or `createInlineWorker({ comparators })`).

Operators: `equals notEquals contains notContains startsWith endsWith gt gte lt lte between in notIn isEmpty isNotEmpty arrIncludes`.
When the operator is omitted, the column `filterFn` is used. If there is none, the operator is inferred from the value (string: contains, `[min, max]`: between, array: in).

## Access (`engine.access`)

```ts
const { rows, columns, cells } = engine.access;
rows.getCount();
rows.getByIndex(i);
rows.getById(id);
rows.getIndexById(id);
rows.ensureRange(start, end);
rows.getFilteredIds(); // ids passing the filter stage, base order
rows.isFiltered(id);
columns.setLayout({ order, visibility, pinning: { left, right }, sizing });
columns.getRegion("center");
columns.findIndexAtOffset(scrollLeft);
cells.getValue(rowId, columnId);
cells.getValueAt(rowIndex, columnIndex);
rows.subscribe(id, listener);
cells.subscribe(id, columnId, listener);
```

`RowView`: `id, index, kind ("data" | "group" | "detail" | "placeholder"), depth, parentId, data, version, groupingColumnId, groupingValue, leafCount, leafIds, aggregates, canExpand, isExpanded, getValue(columnId)`.

## Expansion (`engine.expansion`)

`canExpand, hasDetail, getChildrenState, getDetailState, loadChildren, loadDetail, retryChildren, retryDetail, sync(expanded)`.
`LoadState`: `{ status: "idle" | "loading" | "success" | "error", data, error, attempts, updatedAt }`.

## Remote data

```ts
const dataSource: DataSource<Order> = {
  capabilities: { filtering: true, sorting: true, pagination: true },
  fetch: async (query, { signal, range, requestId }) => {
    const response = await fetch(`/orders?${toParams(query)}`, { signal });
    return response.json(); // { rows, totalCount?, aggregates? }
  },
};
```

## Execution, lifecycle, and observability

- `engine.execution.schedule(task, { priority, key, signal })`, `whenIdle()`
- `engine.subscribe(listener)`, `engine.on("error", listener)`
- `engine.deferEvents(fn)`: change events and row / cell notifications caused inside `fn` are delivered in a microtask (work done during a UI render)
- `engine.getSnapshot()`: returns a new object only when the result changes. Keeps the result exactly as it was at computation time
- `engine.getVersion()`: `{ data, structure, result, columns }`. Returns a new object only when a version changes
- `engine.getMetrics()`: queries (full / incremental / cache / worker / remote, last strategy, per-stage timings), cache, commits, notifications, worker, remote, memory
- `engine.destroy()`: cleans up subscriptions, workers, loading, and cache. Later calls throw `DESTROYED`

## Errors

`GridEngineError.code`: `DESTROYED CANCELLED STALE BACKPRESSURE DATA_SOURCE QUERY WORKER LOAD MUTATION_CONFLICT NOT_FOUND DUPLICATE_ID MEMORY_LIMIT INVALID_ARGUMENT UNSUPPORTED`.
Use `isAbortLike(error)` to filter out cancelled and superseded work.

## Adapters

- TanStack Table v9: `useEngineTable(engine, { features, columns, mode, processing, extensions, data, syncInRender })`, or without a framework `engineCoreRowModel`, `createEngineTableOptions`, `connectTableToEngine(engine, table, { extensions })`
- TanStack Table v8: `useEngineTable(engine, { columns, mode, processing, extensions, data, syncInRender })`, or `createEngineTableOptions`, `createTableSync(engine, table, { extensions })`
- `processing: { filtering?, sorting?, grouping?, expanding?, pagination? }` hands single stages back to the table (register its row model for them)
- Opt-in `/functions` entry: `engineFunctions({ context, getColumnCanGlobalFilter })` runs function or registered `filterFn` / `sortFn` (v8 `sortingFn`) / `globalFilterFn` on engine rows (`EngineRow`: `id, index, original, depth, parentId, getValue, getUniqueValues`); `engineCustomFilters((state) => CustomFilter[])`; `getEngineContext(row)`. A sort function with `handlesDirection = true` receives `{ desc }` and its result is final
- `/worker` entry: `startTableWorkerRuntime({ columns, filterFns, sortFns })` (v8 `sortingFns`) runs registered functions in the worker
- Per-column engine options go in `meta: { engine: { index, dependsOn, aggregationFn, filterOperator } }`. `dependsOn` also lists the fields a column's filter and sort functions read (`[]` for the value only); without it those stages depend on the whole row and run on the main thread
- Column options follow TanStack's resolution: `defaultColumn` under each column, then the column, then table options such as `sortDescFirst`. Without a framework, pass the table options to `withEngineAccessors(columns, engine, { defaultColumn, sortDescFirst })`
- Identifying group and detail rows: `getEngineRowKind(row.original)`, `getEngineRowView(row.original)`
- TanStack Virtual: `useEngineRowVirtualizer`, `useEngineColumnVirtualizer`, `useEngineGrid`, or `rowVirtualizerOptions`, `columnVirtualizerOptions`, `bindVirtualizer`, `getGridWindow`
- React: `useGridEngine`, `createGridEngineContext`, `useEngineVersion`, `useEngineSnapshot`, `useEngineRowCount`, `useEngineRow`, `useEngineRowAt`, `useEngineCell`, `useEngineQuery`, `useEngineQueryState`, `useEngineChildrenState`, `useEngineDetailState`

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
