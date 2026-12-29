# @grid-engine/react

React bindings for Grid Engine.

Part of [Grid Engine](https://github.com/wontory/grid-engine): a data engine that cuts the cost of storing, processing and querying data in large data grids, under TanStack Table and TanStack Virtual.

```bash
pnpm add @grid-engine/core @grid-engine/react
```

```tsx
import { createGridEngine } from '@grid-engine/core';
import type { GridEngine } from '@grid-engine/core';
import { useEngineCell, useEngineRowCount, useGridEngine } from '@grid-engine/react';

function Orders() {
  // Created once; not destroyed on unmount unless `destroyOnUnmount` is set.
  const engine = useGridEngine(() => createGridEngine<Order>({ data }));
  const count = useEngineRowCount(engine);
  return <span>{count} rows</span>;
}

function AmountCell({ engine, id }: { engine: GridEngine<Order>; id: number }) {
  // Re-renders only when this cell's value changes.
  const amount = useEngineCell(engine, id, 'amount');
  return <td>{String(amount)}</td>;
}
```

Sharing an engine with a subtree, typed for its rows:

```tsx
import { createGridEngineContext } from '@grid-engine/react';

const { GridEngineProvider, useGridEngineContext } = createGridEngineContext<Order>();

function Summary() {
  const engine = useGridEngineContext(); // GridEngine<Order>
  return <span>{engine.data.size} orders</span>;
}
```

- Hooks are built on `useSyncExternalStore` and subscribe only to what they read, down to one cell.
- `useGridEngine` keeps the engine on unmount unless `destroyOnUnmount` is set.

Context and hooks: `createGridEngineContext`, `useGridEngine`, `useEngineVersion`, `useEngineSnapshot`, `useEngineRowCount`, `useEngineRow`, `useEngineRowAt`, `useEngineCell`, `useEngineQuery`, `useEngineQueryState`, `useEngineChildrenState`, `useEngineDetailState`.

Documentation, examples and the demo: https://github.com/wontory/grid-engine

MIT License
