<img src="apps/playground/public/logo.svg" width="64" height="64" alt="" />

# Grid Engine

A standalone data engine that cuts the cost of storing, processing, and querying data in large data grids.
It is not a UI library. It sits under TanStack Table / TanStack Virtual and takes over the data processing path.

- **Framework-agnostic core**: core does not depend on React or TanStack.
- **Incremental by default**: when a row changes, only the filters, sorts, groups, and aggregates that row affects are recomputed.
- **Dependency-based cache**: each stage result is cached together with the versions of the columns it read. Changing an unrelated column leaves the cache valid.
- **Lazy materialization**: only the rows and cells on screen are created and read.
- **Execution**: large filters and sorts run in a Web Worker (columnar replica). Everything else runs on the main thread with time slicing.
- **Existing features kept**: TanStack Table features such as Row Selection and Column Visibility/Ordering/Sizing/Pinning work as before.

## Packages

| Package                                                                        | Role                                                                                                                                |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| [`@grid-engine/core`](packages/core)                                           | Storage, query pipeline, indexes, cache, execution (scheduler, worker), remote data, Tree/Detail extensions, Row/Column/Cell access |
| [`@grid-engine/adapter-tanstack-table`](packages/adapter-tanstack-table)       | TanStack Table **v9** integration (+ `/react`)                                                                                      |
| [`@grid-engine/adapter-tanstack-table-v8`](packages/adapter-tanstack-table-v8) | TanStack Table **v8** integration (+ `/react`)                                                                                      |
| [`@grid-engine/adapter-tanstack-virtual`](packages/adapter-tanstack-virtual)   | TanStack Virtual integration: row, column, and 2D virtualization (+ `/react`)                                                       |
| [`@grid-engine/react`](packages/react)                                         | React bindings (hooks built on `useSyncExternalStore`)                                                                              |

## Quick start

```bash
pnpm add @grid-engine/core @grid-engine/adapter-tanstack-table @tanstack/react-table
```

```tsx
import { createGridEngine } from "@grid-engine/core";
import { useEngineTable } from "@grid-engine/adapter-tanstack-table/react";
import { rowSortingFeature, tableFeatures } from "@tanstack/react-table";

const engine = createGridEngine<Person>({ data: people, getRowId: (row) => row.id });
const features = tableFeatures({ rowSortingFeature });

function PeopleTable() {
  // The table owns sorting and filter state. The engine does the processing.
  const table = useEngineTable(engine, { features, columns });
  return <Rows rows={table.getRowModel().rows} />;
}

// Apply edits through the engine mutation API
engine.data.update(personId, { age: 31 });
```

A larger example lives in [`apps/playground`](apps/playground). It covers 2D virtualization, pinned columns, worker sorting, grouping, search, and live updates on 200K to 1M rows and 66 columns.

## Documentation

- [Architecture](docs/architecture.md): layers, data flow, consistency model
- [API overview](docs/api.md)
- [Technical Spike (Phase 0)](docs/technical-spike.md): survey of the public APIs of TanStack Table v8/v9 and TanStack Virtual
- [Architecture Decision Records](docs/adr)
- [Implementation status and limits](docs/status.md): mapping to roadmap Phases 0-7
- [Benchmarks](docs/benchmarks/README.md)

## Development

```bash
pnpm install
pnpm test          # vitest
pnpm typecheck     # tsc
pnpm lint          # oxlint
pnpm fmt           # oxfmt
pnpm build         # tsdown
pnpm dev           # playground
pnpm bench         # benchmarks (supports --quick: pnpm --filter @grid-engine/benchmarks bench:quick)
```

Commit messages follow Conventional Commits. On commit, lefthook runs oxfmt, oxlint, tsc, and commitlint.

## Releasing

Packages are versioned with [Changesets](https://github.com/changesets/changesets). All `@grid-engine/*` packages share one version.

1. Run `pnpm changeset` in your branch, pick the bump, and commit the generated file with your change.
2. When it lands on `main`, the Release workflow opens a `chore: version packages` pull request that bumps versions and updates the changelogs.
3. Merging that pull request publishes the new versions to npm through trusted publishing and creates the git tags and GitHub releases.

## License

MIT
