# Architecture

## Layers and code locations

```text
Your app (UI, interaction, table state)
  │
  ├─ @grid-engine/adapter-tanstack-table(-v8)   table state → engine query, engine result → Row Model
  ├─ @grid-engine/adapter-tanstack-virtual      engine access API → Virtualizer options, 2D window
  ├─ @grid-engine/react                         subscription and lifecycle hooks
  │
  └─ @grid-engine/core
       data/        RowStore, ChangeSet, ColumnRegistry
       query/       normalize, filter/sort/group stage, pipeline
       index/       Hash / Sorted / Block index
       cache/       LRU
       execution/   Scheduler, WorkerExecutor, protocol
       worker/      worker runtime, inline worker
       expansion/   KeyedLoader, Tree/Detail controllers
       remote/      DataSource, hybrid split, range mode
       access/      RowView, ColumnAccessor, subscription hub
       engine/      createGridEngine: layer assembly, commits, snapshots, metrics
```

Layers share only `EngineContext` (store, columns, indexes, metrics, versions), so each one can be read and tested on its own.

## A query

```text
normalize → filter → sort → group and aggregate → flatten (expansion, detail rows) → paginate
```

Each stage keeps its result, and a change recomputes only what it affects.

| Stage | First run | After an edit |
| --- | --- | --- |
| filter | Read an index or scan. In trees, keep the ancestors of matches | Check only the affected rows and merge them by position |
| sort | Read each sort key once, then sort row indexes | Take out the changed rows and insert them again |
| group | Split into groups, then aggregate. Parents combine their children | Recompute only the groups that changed. Sums, counts and means use the difference |
| flatten | List the rows in expansion order | Replace only the changed rows if the order is the same |
| paginate | A window over the result | No copy |

A change to the query reuses results too. Expanding or turning a page starts from the sorted rows, and a narrower filter (`contains 'ab'` → `'abc'`) checks only the rows that already matched.

## Rows and columns

- **Rows**: a Map finds a row by id, and an array of slots holds the base order. A delete leaves a hole in constant time, and the array is compacted when holes exceed a quarter. Slot order breaks ties in every sort.
- **Records** are never changed. An update creates a new one, so results and snapshots that already exist keep showing the rows they were built from.
- **Edits**: a batch is one commit and one notification, and only its net effect counts. If it throws, an undo log restores the rows.
- **Columns** know which top-level fields they read and carry a version. An edit gives a new version only to the columns that read the edited fields. Values from an `accessorFn` are cached per row object.

## Cache and indexes

- **Cache**: filter and sort results are stored with the versions of the columns they read, and stay valid while those match. Editing an unrelated column clears nothing. The active query is stored again after each edit, so returning to it is immediate.
- **Indexes**: `equals` and `in` use a hash index, and ranges use a sorted or block index. If more than 1/8 of all rows could match, a scan is faster and is used instead. `engine.query.explain(query)` shows the choice.

## Execution

- **Small data**, or a query without filters, sorts and groups, runs synchronously.
- **The worker** takes filters and sorts from 50,000 rows (`workerThreshold`), when they can be sent to it: `accessorKey` columns with built-in operators, or functions registered in the worker. It keeps a copy of only the columns it needs, gets a patch for each commit, and returns row positions.
- **Without a worker**, queries over 200,000 rows (`asyncThreshold`) run on the main thread in time slices.
- **Edits during a run** are collected and applied to its result when it arrives. Nothing is thrown away and computed again.
- **The scheduler** has three priorities, cancellation and a queue limit. A newer task replaces an older one with the same key.

## Expansion

- **Trees** come from `getSubRows` or `getParentId`, or load on demand through `childDataSource`. Deleting a parent deletes its children and cancels their loading.
- **Details** come from `getDetail`, or load through `detailDataSource`. With `includeDetailRows` they are rows of the result, so virtualization measures them too.
- **Loading** works the same for both: one request per row, retries with a growing delay, cancellation, a size limit and late responses ignored.

The table owns the expansion state. The engine reads `expanded` from the query and loads what it needs.

## Remote data

- **Split queries**: `DataSource.capabilities` and the query's `execution.remote` decide per stage what the server does. The server paginates only when no local stage changes the order or the set of rows.
- **`'all'` mode** compares the response with the store by id. Unchanged rows keep their identity and cache.
- **`'range'` mode** loads only the blocks in view. Rows that have not arrived are placeholders, and the oldest blocks are dropped to bound memory.

Repeated requests are shared, results are cached for `staleTime`, and responses to an older query are ignored.

## Reading the result

- **Row views** are created when they are read, and the same row at the same index returns the same object.
- **Columns**: the engine takes order, visibility, pinning and sizing from the table, and works out the left, center and right regions with their offsets.
- **Snapshots**: `getSnapshot()` returns a new object only when the result changes, and a snapshot keeps the rows and values of its moment.
- **Subscriptions** exist for the engine, a row or a cell. A cell notifies only when its value changes, and always after the result is up to date.

## State ownership

| State | Owner |
| --- | --- |
| sorting, filters, grouping, expanded, pagination, selection, column order/visibility/sizing/pinning | Table or app |
| data, versions, query execution state, loading state, cache, indexes | Engine |

The adapter only maps table state to the engine query and column layout. It does not reimplement table features.

## Design decisions

- **Rows are immutable records in a Map plus a slot array.** Ids resolve in O(1), your own objects come back unchanged, and a result being rendered cannot be corrupted by a later edit. Columnar storage filters numbers faster but does not fit arbitrary row objects, so only the worker keeps a columnar copy. The price is one new object per update.
- **Caches are checked by column version, not cleared on every edit.** Editing a column that is neither filtered nor sorted leaves everything valid. A derived column without `dependsOn` counts as reading every field.
- **TanStack Table is extended only through its public API.** Its default row model rebuilds every row when the data changes. The adapters plug into the `coreRowModel` slot (v9) or `getCoreRowModel` (v8), create only the rows in the result, and reuse a row while its data, depth and parent stay the same.
- **The worker gets columns, not rows.** Cloning row objects for every query costs more than the worker saves. Later edits are sent as patches, and if the worker fails the query runs on the main thread.
- **Each TanStack Table major version has its own adapter.** You install one package and never get the other version as a peer. Shared logic exists twice, and the same integration tests cover both.
- **The table owns table state and the engine owns data.** Controlled state and external atoms keep working, several tables can share one engine, and unmounting a component does not destroy the engine unless you set `destroyOnUnmount`.
