# @grid-engine/adapter-tanstack-table-v8

TanStack Table **v8** integration for Grid Engine. For v9 use
[`@grid-engine/adapter-tanstack-table`](../adapter-tanstack-table).

```bash
pnpm add @grid-engine/core @grid-engine/adapter-tanstack-table-v8 @tanstack/react-table@8
```

```tsx
import { useEngineTable } from "@grid-engine/adapter-tanstack-table-v8/react";

function Orders() {
  const table = useEngineTable(engine, { columns });
  return table.getRowModel().rows.map((row) => <OrderRow key={row.id} row={row} />);
}
```

- `mode: "engine"` (default): `getCoreRowModel` reads the engine result and the table's processing
  is turned off with the `manual*` options.
- `mode: "compatibility"`: TanStack's row models run on the engine data.

v8 always carries pagination state (page size 10), so the engine paginates only when asked to:

```ts
useEngineTable(engine, { columns, processing: { pagination: true } });
```

Without React, call the function returned by `createTableSync(engine, table)` after each state
change (for example from `onStateChange`).

## Filter-stage mode

`engineFilteredRowModel` plugs the engine into the filtered row model slot only. The table keeps
its default core row model over your own `data`, so `getCoreRowModel()`, row selection and other
features see every row, while the engine filters and sorts with the table's own functions
(function `filterFn` / `sortingFn`, `globalFilterFn` with any global filter value,
`resolveFilterValue`, `sortUndefined`, `invertSorting`) and keeps the results cached: updating one
row object re-filters and re-positions only that row.

```ts
import { engineFilteredRowModel } from "@grid-engine/adapter-tanstack-table-v8";

const engine = createGridEngine<Order>({ getRowId, execution: { mode: "sync" } });

const table = useReactTable({
  data,
  columns,
  getRowId,
  getCoreRowModel: getCoreRowModel(),
  getFilteredRowModel: engineFilteredRowModel(engine),
  // No getSortedRowModel: the filtered rows arrive sorted.
});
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
