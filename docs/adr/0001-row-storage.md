# ADR 0001: Row storage

- Status: Accepted

## Context

Large row sets need O(1) lookup by id, stable row identity after sorting and filtering, and results that later mutations cannot corrupt while they are being computed or rendered. Consumer data objects must be exposed unchanged (TanStack `row.original`).

## Decision

- Keep a `Map<RowId, RowRecord>` (the Row ID Index), a slot array that forms the base order, and a record array that corresponds to the slots.
- `RowRecord` is immutable. An update creates a new data object and a new record with `{ ...data, ...patch }`.
- A delete leaves a hole in the slot array. When holes exceed 1/4, the array is compacted, and compaction bumps the slot epoch (the signal for worker replicas to resync).
- Only rows that have children hold a child list. Root rows are the slots with `parentId === null` (flat data does not keep a separate O(n) root list).

## Consequences

- Result arrays hold record references, so a snapshot sees the rows as of computation time without copying.
- Position (the slot number) is monotonic, so it serves as the stable tiebreaker for every sort.
- Derived-value caches can be a WeakMap keyed by the data object. An update produces a new object, so it misses naturally.
- Downside: each update allocates one object. In return, no dirty tracking is needed.
