# @grid-engine/core

Framework-agnostic data engine for large data grids: row storage with stable identity, an incremental query pipeline (filter, sort, group, aggregate, expand, paginate), indexes, dependency-based caching, a scheduler with Web Worker execution, remote data sources, tree and detail expansion, and row / column / cell access for virtualization.

Part of [Grid Engine](https://github.com/wontory/grid-engine): a data engine that cuts the cost of storing, processing and querying data in large data grids, under TanStack Table and TanStack Virtual.

```bash
pnpm add @grid-engine/core
```

```ts
import { createGridEngine } from '@grid-engine/core';

const engine = createGridEngine<Order>({
  data: orders,
  getRowId: (order) => order.id,
  columns: [
    { id: 'status', accessorKey: 'status', index: 'hash' },
    { id: 'amount', accessorKey: 'amount', aggregationFn: 'sum' },
  ],
});

engine.query.set({
  filters: [{ columnId: 'status', operator: 'equals', value: 'open' }],
  sorting: [{ columnId: 'amount', desc: true }],
});

engine.access.rows.getCount();
engine.access.rows.getByIndex(0)?.getValue('amount');

// Only the affected rows are re-evaluated.
engine.data.update(orderId, { amount: 120 });
```

Worker execution:

```ts
// engine.worker.ts
import { startWorkerRuntime } from '@grid-engine/core/worker';
startWorkerRuntime();

// app
createGridEngine({
  data,
  execution: {
    worker: () => new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }),
  },
});
```

Documentation, examples and the demo: https://github.com/wontory/grid-engine

MIT License
