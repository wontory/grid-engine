# @grid-engine/react

React bindings for Grid Engine, built on `useSyncExternalStore`.

```bash
pnpm add @grid-engine/core @grid-engine/react
```

```tsx
import { createGridEngine } from "@grid-engine/core";
import { useEngineCell, useEngineRowCount, useGridEngine } from "@grid-engine/react";

function Orders() {
  // Created once; not destroyed on unmount unless `destroyOnUnmount` is set.
  const engine = useGridEngine(() => createGridEngine({ data }));
  const count = useEngineRowCount(engine);
  return <span>{count} rows</span>;
}

function AmountCell({ id }: { id: number }) {
  // Re-renders only when this cell's value changes.
  const amount = useEngineCell(engine, id, "amount");
  return <td>{String(amount)}</td>;
}
```

Sharing an engine with a subtree, typed for its rows:

```tsx
import { createGridEngineContext } from "@grid-engine/react";

const { GridEngineProvider, useGridEngineContext } = createGridEngineContext<Order>();

function Summary() {
  const engine = useGridEngineContext(); // GridEngine<Order>
  return <span>{engine.data.size} orders</span>;
}
```

Hooks: `useGridEngine`, `createGridEngineContext`, `useEngineVersion`, `useEngineSnapshot`,
`useEngineRowCount`, `useEngineRow`, `useEngineRowAt`, `useEngineCell`, `useEngineQuery`,
`useEngineQueryState`, `useEngineChildrenState`, `useEngineDetailState`.
