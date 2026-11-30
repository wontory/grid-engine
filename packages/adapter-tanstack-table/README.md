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

## Column options

```ts
{ accessorKey: "amount", meta: { engine: { index: ["sorted", "block"], aggregationFn: "sum" } } }
```

Group and detail rows: `getEngineRowKind(row.original)` / `getEngineRowView(row.original)`.
Group rows have no `subRows`; render them with `row.getIsGrouped()` and `cell.getValue()`.
