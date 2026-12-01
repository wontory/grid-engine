# @grid-engine/adapter-tanstack-table

TanStack Table **v9** integration for Grid Engine. For v8 use
[`@grid-engine/adapter-tanstack-table-v8`](../adapter-tanstack-table-v8).

```bash
pnpm add @grid-engine/core @grid-engine/adapter-tanstack-table @tanstack/react-table
```

## React

```tsx
import { useEngineTable } from "@grid-engine/adapter-tanstack-table/react";
import { rowSortingFeature, columnGroupingFeature, tableFeatures } from "@tanstack/react-table";

const features = tableFeatures({ rowSortingFeature, columnGroupingFeature });

function Orders() {
  const table = useEngineTable(engine, { features, columns });
  return table.getRowModel().rows.map((row) => <OrderRow key={row.id} row={row} />);
}
```

## Modes

- `mode: "engine"` (default, Optimized Row Model Path): the engine filters, sorts, groups, expands
  and paginates. A custom core row model is plugged into the `coreRowModel` feature slot and the
  table's own processing is turned off with the `manual*` options. Only rows in the result are
  created, and unchanged row objects are reused across results.
- `mode: "compatibility"`: TanStack's own row models run on `engine.data.getRootData()`; the
  engine provides data, identity, child rows (lazy loading included) and mutations.

Table state (sorting, filters, grouping, expanded, pagination, selection, column order,
visibility, sizing and pinning) stays with the table and is mirrored into the engine.

## Framework-free

```ts
import {
  connectTableToEngine,
  createEngineTableOptions,
  engineCoreRowModel,
  withEngineAccessors,
} from "@grid-engine/adapter-tanstack-table";

const features = tableFeatures({ rowSortingFeature, coreRowModel: engineCoreRowModel(engine) });
const table = constructTable({
  features,
  columns: withEngineAccessors(columns),
  ...createEngineTableOptions(engine),
});
const disconnect = connectTableToEngine(engine, table);
```

## Filter-stage mode

`engineFilteredRowModel` plugs the engine into the `filteredRowModel` slot only. The table keeps
its default core row model over your own `data`, so `getCoreRowModel()`, row selection and other
features see every row, while the engine filters and sorts with the table's own functions
(function `filterFn` / `sortFn`, `globalFilterFn` with any global filter value,
`resolveFilterValue`, `sortUndefined`, `invertSorting`) and keeps the results cached: updating one
row object re-filters and re-positions only that row.

```ts
import { engineFilteredRowModel } from "@grid-engine/adapter-tanstack-table";

const engine = createGridEngine<Order>({ getRowId, execution: { mode: "sync" } });

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  filteredRowModel: engineFilteredRowModel(engine),
  // No sortedRowModel: the filtered rows arrive sorted.
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text },
});
const table = constructTable({ features, data, columns, getRowId });
```

- Create the engine with `execution: { mode: "sync" }` and the same `getRowId` as the table (ids
  must not depend on the row index). The engine is dedicated to the table.
- Rows are flat: `subRows` are ignored for filtering and sorting.
- Keep columns and filter functions stable; identity changes refilter and resort every row.
- `createRowFilter`, `createRowComparator` and `filterDeps` replace or extend the default
  filtering and sorting (`createDefaultRowFilter` and `createDefaultRowComparator` are exported to
  wrap).

Choose it over `mode: "engine"` when the table must keep its own core row model (selection over
all rows, custom row models) or when filters and sorts are functions the engine cannot express;
choose it over `mode: "compatibility"` when filtering and sorting large data on every change is
the cost to avoid.

## Column options

```ts
{ accessorKey: "amount", meta: { engine: { index: ["sorted", "block"], aggregationFn: "sum" } } }
```

Group and detail rows: `getEngineRowKind(row.original)` / `getEngineRowView(row.original)`.
Group rows have no `subRows`; render them with `row.getIsGrouped()` and `cell.getValue()`.
