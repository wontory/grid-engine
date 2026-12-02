# Technical Spike (Phase 0)

Surveyed on 2026-11-30. Target versions are TanStack Table 9.3.1 / 8.21.3 and TanStack Virtual (virtual-core) 3.19.
Findings come from reading the declaration files and sources of the installed packages directly.

## TanStack Table v9

### Row model structure

- Every feature is opt-in. Only the APIs and state of features registered in `tableFeatures({...})` exist.
- Processing stages run core → filtered → grouped → sorted → expanded → paginated, and each stage is a feature slot (`filteredRowModel: createFilteredRowModel()` and so on).
- **The core row model is also a slot**: `tableFeatures({ coreRowModel })`. The signature is `(table) => () => RowModel` (`TableFeatures.d.ts`).
  - This is the **public entry point** for supplying engine results as TanStack rows. The Optimized Row Model Path plugs in here.
- The default `createCoreRowModel` **rebuilds every row with `constructRow`** whenever `options.data` changes. Editing one row needs a new data array, so everything is rebuilt each time.
- `constructRow(table, id, original, rowIndex, depth, subRows?, parentId?)` is a **public export**. Row methods live on a shared prototype, so creating a row is cheap, but one object is still created per row.
- `manualFiltering / manualSorting / manualGrouping / manualExpanding / manualPagination` skip the matching stage. They do not send requests to a server or an engine.
- `rowCount` is used to compute the page count under manual pagination.

### State

- `table.store` is a ReadonlyStore from `@tanstack/store`. It has `subscribe`, so state changes can be observed without a framework.
- **Pitfall found**: calling `table.setOptions` inside a store notification callback breaks later store subscriptions (reentrancy). The adapter defers the `rowCount` update to a microtask.
- Column pinning state is **`{ start, end }`** (logical direction), not the `{ left, right }` of v8. The adapter converts it to the engine left/right.
- Column options such as `size` and `aggregationFn` appear in the types only when the matching feature (`columnSizingFeature`, `rowAggregationFeature`) is registered. Engine aggregation can also be set through `meta.engine.aggregationFn`.

### Pitfall in automatic sort-direction inference (found by profiling the playground)

- `column.getToggleSortingHandler()` calls `getAutoSortDir` to choose the first sort direction.
  - v9 reads the first 10 rows of `getFilteredRowModel().flatRows`. v8 reads the value of the first row.
- Without `columnDef.sortDescFirst` or `options.sortDescFirst`, this path runs. In engine mode, it **builds row objects for the entire result** (200K rows, about 190ms per sort click).
- The adapter `withEngineAccessors(columns, engine, tableOptions)` sets the direction ahead of time when neither the column, `defaultColumn` nor the table sets `sortDescFirst`, using the same rule as TanStack: ascending if the values of the first rows of engine data are strings, descending otherwise.
- Result: in the playground, the main-thread long task on a sort click dropped from 78-335ms to 74-99ms (most of the remainder is React development-mode overhead).

### Group rows

- Group rows are identified by the public fields `row.groupingColumnId` and `row.groupingValue` (`Row_ColumnGrouping`). The TanStack grouped row model uses the same fields.
- Cell values are read through `row.getValue(columnId)` → `column.accessorFn(row.original)`. The adapter **wraps the accessor** so that it returns the aggregate value when the original is a group row (an engine marker). It does not touch the internal `_valuesCache`.

## TanStack Table v8

- The same setup is possible with the `getCoreRowModel` option (`(table) => () => RowModel`) and the public `createRow`.
- v8 includes every feature by default, so **pagination state (pageSize 10) always exists**. Tables that do not paginate still carry it, so the adapter makes engine pagination opt-in (`processing.pagination`).
- Without a framework there is no store, so call the sync function from `onStateChange` (`createTableSync`).
- The column id rule is the same in v8 and v9: `id ?? accessorKey.replaceAll(".", "_") ?? header(string)`.

## Conclusion for the two paths

| Path                | Setup                                                                                            | Benefit                                                                                             | Cost                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Compatibility       | `data = engine.data.getRootData()`, `getSubRows`, `getRowCanExpand`, default TanStack row models | Existing usage unchanged                                                                            | Full core row model rebuild, processing stage costs remain |
| Optimized Row Model | `coreRowModel` slot (v9) / `getCoreRowModel` (v8) + `manual*`                                    | Creates only result rows, reuses unchanged row objects, reuses engine cache and incremental results | Group rows have empty `subRows` (see limitations below)    |

Both paths are implemented with public APIs only: no Proxy, no manipulation of internal objects, no private APIs.

### Measurements (100K rows, [benchmarks](benchmarks/README.md))

- The default v9 row model takes about 270ms to change sorting and about 405ms to edit one row (new data array → core row model rebuild).
- v9 + engine (100-row page) takes about 10ms for both a sort change and a row edit.
- The default v8 takes about 345ms for a sort change (all rows), and v8 + engine takes about 92ms. Row objects are reused, so changing sorting creates no new rows.

## TanStack Virtual

- The inputs it needs are `count`, `estimateSize(index)`, `getItemKey(index)`, `horizontal`, `paddingStart/End`, `overscan`, `rangeExtractor`, and `onChange`.
- Using the **row id** for `getItemKey` lets the measured-size cache (`itemSizeCache`, keyed by item key) follow rows across sort, expansion, and filter changes.
- Pinned columns: only the center region is virtualized, and the left and right pinned widths are passed as `paddingStart/End`. Item offsets then already include the pinned regions.
- Without a framework, call `measure()` after `setOptions` when column sizes change. Headless tests call `_didMount/_willUpdate` directly (there is no public mount API).
- In remote range mode, the visible range from `instance.range` in `onChange` is passed to the engine `ensureRange`.

## Storage candidates compared

| Candidate                                                 | Verdict                                                                                                                     |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Plain object array + compute every time                   | Baseline. O(n log n) per query, full recompute for every change                                                             |
| Columnar TypedArray storage                               | Fast numeric filter and sort, but does not fit arbitrary object rows, derived columns, or preserving consumer data identity |
| **id Map + slot array + immutable record (adopted)**      | Row identity, snapshot consistency, O(1) lookup. Scans use the slot → record array to avoid Map lookups                     |
| Columnar replica for the worker (adopted as a supplement) | Replicates only the needed columns as `Float64Array`/arrays and transfers them. Handles filter and sort only                |

Details are in the [ADRs](adr).
