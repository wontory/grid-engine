# @grid-engine/adapter-tanstack-virtual

TanStack Virtual integration for Grid Engine: row, column and two-dimensional virtualization with
pinned columns.

```bash
pnpm add @grid-engine/core @grid-engine/adapter-tanstack-virtual @tanstack/react-virtual
```

```tsx
import { useEngineGrid } from "@grid-engine/adapter-tanstack-virtual/react";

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
- Framework-free: `rowVirtualizerOptions`, `columnVirtualizerOptions`, `bindVirtualizer`,
  `getGridWindow`.
