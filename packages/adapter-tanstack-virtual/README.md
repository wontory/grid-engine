# @grid-engine/adapter-tanstack-virtual

TanStack Virtual integration for Grid Engine: row, column and two-dimensional virtualization with pinned columns.

Part of [Grid Engine](https://github.com/wontory/grid-engine): a data engine that cuts the cost of storing, processing and querying data in large data grids, under TanStack Table and TanStack Virtual.

```bash
pnpm add @grid-engine/core @grid-engine/adapter-tanstack-virtual @tanstack/react-virtual
```

```tsx
import { useEngineGrid } from '@grid-engine/adapter-tanstack-virtual/react';
import { useRef } from 'react';

function Grid() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { window } = useEngineGrid(engine, {
    getScrollElement: () => scrollRef.current,
    rows: { estimateSize: 32 },
  });
  // window.rows × (window.left, window.center, window.right): only the visible cells.
}
```

- Row keys are row ids, so measured heights follow rows across sorting and expansion.
- The center region is virtualized horizontally; pinned widths become `paddingStart/End`.
- In remote range mode the visible range loads rows (`engine.access.rows.ensureRange`).
- Framework-agnostic: `rowVirtualizerOptions`, `columnVirtualizerOptions`, `bindVirtualizer`, `getGridWindow`.

Documentation, examples and the demo: https://github.com/wontory/grid-engine

MIT License
