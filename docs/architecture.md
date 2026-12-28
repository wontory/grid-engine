# Architecture

## Layers and code locations

```text
Consumer (UI, interaction, table state)
  │
  ├─ @grid-engine/adapter-tanstack-table(-v8)   table state → engine query, engine result → Row Model
  ├─ @grid-engine/adapter-tanstack-virtual      engine access API → Virtualizer options, 2D window
  ├─ @grid-engine/react                         subscription and lifecycle hooks
  │
  └─ @grid-engine/core
       data/        RowStore, ChangeSet, ColumnRegistry          (Data Layer)
       query/       normalize, filter/sort/group stage, pipeline  (Query Layer)
       index/       Hash / Sorted / Block index                  (Index Layer)
       cache/       LRU                                           (Cache Layer)
       execution/   Scheduler, WorkerExecutor, protocol           (Execution Layer)
       worker/      worker runtime, inline worker
       expansion/   KeyedLoader, Tree/Detail controllers
       remote/      DataSource, hybrid split, range mode
       access/      RowView, ColumnAccessor, subscription hub    (Access Layer)
       engine/      createGridEngine: layer assembly, commits, snapshots, metrics
```

Layers share only `EngineContext` (store, columns, indexes, metrics, versions).

## Data Layer

- **RowStore**: an id → record Map (the Row ID Index), a slot array that forms the base order, a record array aligned to the slots (for scanning), and per-parent child lists.
  - Delete is an O(1) operation that leaves a hole in the slot array. The array is compacted when holes exceed 1/4.
  - Slot order (position) is the stable tiebreaker for every sort.
- **RowRecord is immutable.** An update creates a new record, so result arrays and snapshots that already exist keep seeing the rows as of computation time.
- **ChangeSet** is the net effect of several mutations (insert / delete / field-level update). One batch is one commit, and an exception rolls back through an undo log.
- **ColumnRegistry**:
  - Each column has `deps` (the top-level fields its value depends on) and a `version`. Only columns that depend on an updated field get a new version.
  - Values of derived columns (`accessorFn`) are cached in a WeakMap keyed by the row data object.
  - Using an undefined column in a query implicitly creates an `accessorKey: id` column.

## Query Layer: pipeline

```text
normalize → filter → sort → group/aggregate → flatten(expansion, detail rows) → paginate
```

| Stage    | Full execution                                                                               | Incremental execution (on data change)                                      |
| -------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| filter   | Pick an access path (index or scan). For trees, include ancestors                            | Re-evaluate only affected rows and merge by position                        |
| sort     | Extract keys once, then sort an index permutation with a comparator specialized per key type | Remove only the changed rows and reinsert them (binary search / merge)      |
| group    | Partition, then aggregate. Parent aggregates combine child results                           | Reuse partitions and recompute only dirty groups. sum/count/mean use deltas |
| flatten  | Flatten according to expansion state                                                         | If the order is unchanged, replace only the changed records                 |
| paginate | A window (offset, end) over the result array                                                 | No array copy                                                               |

- Reuse also applies when only the query changes.
  - If only expansion or pagination changes, the result is re-flattened or the page range is re-sliced.
  - If a filter becomes narrower (`contains "ab"` → `"abc"`), only the previous result is re-filtered.
- **Cache**: `f:<filterKey>` and `s:<sortKey>` entries are stored with the column versions they read and the structure version.
  - Entries with matching versions are valid. Changing an unrelated column leaves the cache in use.
  - Entries of the active query are stored again with the incrementally updated result, so returning to that query hits immediately.
- **Access path selection (planner)**: equals/in use a hash index. Range conditions use a sorted index or block (zone map). If candidates exceed 1/8 of all rows, it scans. The basis is the benchmarks.
- `engine.query.explain(query)` shows the chosen path and whether the cache hit.

## Execution Layer

- **Scheduler**: supports priorities (user-blocking / normal / background), latest-wins per key, cancellation, queue limits (backpressure), and time slicing (`scheduler.yield` → MessageChannel → setTimeout).
- **Execution location** depends on data size and the query.
  - If the data is small or there is no filter, sort, or group, it runs synchronously.
  - If a worker is available and the row count is at least `workerThreshold` (default 50K), serializable filters and sorts (accessorKey columns, built-in operators) run in the worker.
  - If no worker is available and the row count is at least `asyncThreshold` (default 200K), it runs on the main thread with time slicing.
- **The worker** keeps a columnar replica of only the columns it needs. Numeric columns are transferred as `Float64Array`.
  - Each commit sends a patch. When the slot epoch changes (compaction, reorder), it resyncs everything.
  - Results come back as a slot array (`Int32Array`).
- **Stale results**: commits that arrive during async execution are collected, and when the result arrives they are applied on top of it as an incremental patch. The result is not discarded and recomputed.

## Expansion

- Tree:
  - Eager uses `getSubRows` / `getParentId`. Lazy uses `childDataSource` + `getRowCanExpand`.
  - Child rows enter the store with a `parentId`. Deleting a parent deletes its children and cancels any loading in progress.
- Detail: `getDetail` (synchronous derivation) or `detailDataSource` (async). With `includeDetailRows`, detail rows appear in the result, and virtualization counts their height.
- Tree and Detail share the same **KeyedLoader**: request dedup, loading/error state, retry (backoff), cancellation, LRU, and ignoring stale responses.
- **The table owns expansion state.** The engine takes `expanded` from the query, flattens, and loads the data it needs.

## Remote

- `DataSource.capabilities` and the query `execution.remote` decide, per stage, what runs remotely and what runs locally (hybrid).
  - Remote pagination is used only when no local stage changes order or membership.
- `"all"` mode applies remote results to the store with a keyed diff. Unchanged rows keep their identity and cache.
- `"range"` mode fetches only the blocks of the visible range. Rows not yet loaded stay as placeholders, and a block LRU bounds memory.
- Supports request dedup, result caching (staleTime), cancellation (`AbortSignal` + `cancel`), and generation-based stale-response handling.

## Access Layer and consistency

- Provides `rows.getByIndex / getById / getIndexById / getRange / getIdAt / ensureRange`. A RowView is created only on access, and the same object is returned for the same (entry, index).
- `columns`: takes order / visibility / pinning / sizing from the table and computes the left / center / right regions and offsets (prefix sums). Finding a column by offset uses binary search.
- Provides `cells.getValue(rowId, columnId)` and `getValueAt(rowIndex, columnIndex)`.
- **Snapshots**: `getSnapshot()` creates a new object only when the result changes. Result arrays are not modified after they are built. A holder of a snapshot therefore reads the rows and values as of that moment, regardless of later mutations.
- **Subscriptions**: global (`subscribe`), per row, and per cell. A cell subscription notifies only when the value actually changes (`Object.is`). Notifications go out after the result has been updated.

## State ownership

| State                                                                                               | Owner            |
| --------------------------------------------------------------------------------------------------- | ---------------- |
| sorting, filters, grouping, expanded, pagination, selection, column order/visibility/sizing/pinning | Table / Consumer |
| data, versions, query execution state, loading state, cache, indexes                                | Engine           |

The adapter only maps table state to the engine query and column layout. It does not reimplement table features.

## Design decisions

- **Rows are immutable records in a Map plus a slot array.** Ids resolve in O(1), your own objects come back unchanged, and a result being rendered can't be corrupted by a later edit. Columnar storage filters numbers faster but doesn't fit arbitrary row objects, so only the worker keeps a columnar copy. The price is one new object per update.
- **Caches are checked by column version, not cleared on every edit.** Editing a column that is neither filtered nor sorted leaves everything valid. A derived column without `dependsOn` counts as reading every field.
- **TanStack Table is extended only through its public API.** Its default row model rebuilds every row when the data changes. The adapters plug into the `coreRowModel` slot (v9) or `getCoreRowModel` (v8), create only the rows in the result, and reuse a row while its data, depth and parent stay the same.
- **The worker gets columns, not rows.** Cloning row objects for every query costs more than the worker saves. Later edits are sent as patches, and if the worker fails the query runs on the main thread.
- **Each TanStack Table major version has its own adapter.** You install one package and never get the other version as a peer. Shared logic exists twice, and the same integration tests cover both.
- **The table owns table state and the engine owns data.** Controlled state and external atoms keep working, several tables can share one engine, and unmounting a component doesn't destroy the engine unless you set `destroyOnUnmount`.
