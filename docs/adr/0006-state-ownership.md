# ADR 0006: The table owns table state, the engine owns data

- Status: Accepted

## Decision

- The Table or the Consumer owns sorting / filters / grouping / expanded / pagination / selection / column state. The engine only **receives** it as `EngineQuery` and `ColumnLayout`.
- The engine owns data, versions, query execution state, loading state, cache, and indexes.
- The adapter applies the engine query. Setting the same query again does nothing, so it is safe to call on every render.
- The engine is not destroyed when a React component unmounts (only when `destroyOnUnmount` is set explicitly). It is not destroyed on the fake unmount/remount that StrictMode triggers.

## Consequences

- Consumers keep using the state management of TanStack (controlled / uncontrolled, external atoms).
- One engine can be shared by several tables and components.
