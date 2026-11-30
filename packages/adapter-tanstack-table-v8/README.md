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
