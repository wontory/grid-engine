<img src="apps/playground/public/logo.svg" width="64" height="64" alt="" />

# Grid Engine

[![CI](https://github.com/wontory/grid-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/wontory/grid-engine/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/@grid-engine/core)](https://www.npmjs.com/package/@grid-engine/core) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A standalone data engine that cuts the cost of storing, processing, and querying data in large data grids. It is not a UI library. It sits under TanStack Table / TanStack Virtual and takes over the data processing path.

**[Demo](https://grid-engine-playground.vercel.app)** · [Documentation](#documentation) · [Packages](#packages)

## Features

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

## Installation

```bash
pnpm add @grid-engine/core @grid-engine/adapter-tanstack-table @tanstack/react-table
```

For TanStack Table v8 use `@grid-engine/adapter-tanstack-table-v8` instead. Add `@grid-engine/adapter-tanstack-virtual` for virtualization and `@grid-engine/react` for the React hooks.

## Quick start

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

## Playground

A larger example lives in [`apps/playground`](apps/playground) and runs at [grid-engine-playground.vercel.app](https://grid-engine-playground.vercel.app). It covers 2D virtualization, pinned columns, worker sorting, grouping, search, and live updates on 200K to 1M rows and 66 columns.

## Documentation

- [Guide](docs/guide.md): the full API by topic
  - [data](docs/guide.md#data-enginedata), [query](docs/guide.md#query-enginequery), [access](docs/guide.md#access-engineaccess), [expansion](docs/guide.md#expansion-engineexpansion), [remote data](docs/guide.md#remote-data), [adapters](docs/guide.md#adapters), [limitations](docs/guide.md#limitations)
- [Architecture](docs/architecture.md): layers, data flow and design decisions
- [Benchmarks](docs/benchmarks/README.md)

## Development

```bash
pnpm install       # also installs the git hooks (lefthook)
pnpm test          # vitest
pnpm typecheck     # tsc
pnpm lint          # oxlint
pnpm fmt           # oxfmt
pnpm build         # tsdown
pnpm bench         # benchmarks (supports --quick: pnpm --filter @grid-engine/benchmarks bench:quick)
pnpm dev           # playground
```

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org) (`feat: ...`, `fix: ...`, `docs: ...`). On commit, lefthook runs oxfmt, oxlint, tsc, and commitlint.

## Releasing

Packages are versioned with [Changesets](https://github.com/changesets/changesets). All `@grid-engine/*` packages share one version.

1. Run `pnpm changeset` in your branch, pick the bump, and commit the generated file with your change.
2. When it lands on `main`, the Release workflow opens a `chore: version packages` pull request that bumps versions and updates the changelogs.
3. Merging that pull request publishes the new versions to npm through trusted publishing and creates the git tags and GitHub releases.

## License

[MIT](LICENSE)
