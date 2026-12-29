# @grid-engine/adapter-tanstack-table

TanStack Table v9 integration for Grid Engine.

Part of [Grid Engine](https://github.com/wontory/grid-engine): a data engine that cuts the cost of storing, processing and querying data in large data grids, under TanStack Table and TanStack Virtual.

```bash
pnpm add @grid-engine/core @grid-engine/adapter-tanstack-table @tanstack/react-table
```

```tsx
import { useEngineTable } from '@grid-engine/adapter-tanstack-table/react';
import { rowSortingFeature, tableFeatures } from '@tanstack/react-table';

const features = tableFeatures({ rowSortingFeature });

function Orders() {
  const table = useEngineTable(engine, { features, columns });
  return table.getRowModel().rows.map((row) => <OrderRow key={row.id} row={row} />);
}
```

- The table keeps its state (sorting, filters, grouping, selection, column layout) and the engine does the processing. Only rows in the result are created.
- `mode: 'compatibility'` runs TanStack's own row models on the engine data, and `processing` hands single stages back to the table.
- `engineFunctions()` from `/functions` runs your own `filterFn` and `sortFn`, and `startTableWorkerRuntime()` from `/worker` runs registered ones in a Web Worker.
- Per-column engine options, such as indexes and aggregates, go in `meta.engine`.
- Built-in filter and sort names use the engine's comparators, which can [order some values differently](https://github.com/wontory/grid-engine/blob/main/docs/guide.md#differences-from-tanstack).
- For TanStack Table v8 use [`@grid-engine/adapter-tanstack-table-v8`](https://github.com/wontory/grid-engine/tree/main/packages/adapter-tanstack-table-v8).

The guide covers [all table options](https://github.com/wontory/grid-engine/blob/main/docs/guide.md#tanstack-table), [custom functions](https://github.com/wontory/grid-engine/blob/main/docs/guide.md#custom-table-functions) and [use without a framework](https://github.com/wontory/grid-engine/blob/main/docs/guide.md#without-a-framework).

Documentation, examples and the demo: https://github.com/wontory/grid-engine

MIT License
