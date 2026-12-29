# Contributing to Grid Engine

Bug reports, ideas and pull requests are welcome. For a larger change, open an issue first so the direction is clear before you spend time on it.

## Setup

You need Node.js 22.22.2 or later and [pnpm](https://pnpm.io).

```bash
pnpm install       # also installs the git hooks (lefthook)
pnpm dev           # playground
```

The other commands are listed in the [README](README.md#development), and [Architecture](docs/architecture.md) explains how the code is organised.

## Pull requests

1. Add or update tests for the behavior you change, and the [guide](docs/guide.md) if the public API changes.
2. Run the checks that CI runs: `pnpm fmt:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`.
3. If a published package changes, run `pnpm changeset`, pick the bump and commit the generated file. Changes to the docs, playground or benchmarks do not need one.

For a performance change, include `pnpm bench` results from before and after, measured on the same machine.

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org), and commitlint checks them on commit. The scope is optional and one of `core`, `table`, `table-v8`, `virtual`, `react`, `playground`, `bench`, `docs`, `repo` and `deps`.

Pull requests are squashed into one commit, so give the pull request title the same format.

## Security

Do not report vulnerabilities in a public issue. See [SECURITY.md](SECURITY.md).
