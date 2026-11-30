# ADR 0005: One adapter per TanStack Table major version

- Status: Accepted

## Context

TanStack Table v9 is structured differently from v8 (feature registration, store, column pinning `{ start, end }`, row model slot). Users of both versions must be supported.

## Decision

- Ship `@grid-engine/adapter-tanstack-table` (v9) and `@grid-engine/adapter-tanstack-table-v8` separately. Each has its own version of `@tanstack/table-core` as a peer.
- Code common to both versions (state-to-query mapping, column conversion, row model builder) also lives inside each adapter, with no shared package. Users install one package, and no peer dependency on the other major version comes along.
- Group row markers use `Symbol.for`, so the two adapters recognize the markers of one another when mixed.

## Consequences

- A fix to shared logic in one version must be applied to the other adapter too. The integration tests of both adapters cover the same scenarios.
