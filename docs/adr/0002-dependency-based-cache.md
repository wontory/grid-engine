# ADR 0002: Column-version cache invalidation

- Status: Accepted

## Context

If every data change clears the whole cache, the common case of editing an unrelated column still recomputes filters and sorts from scratch.

## Decision

- Each column has `deps` (the top-level fields it depends on) and a monotonically increasing `version`. `accessorKey` columns derive deps from the key. `accessorFn` columns without `dependsOn` are treated as depending on every field.
- On commit, only the versions of columns affected by the set of updated fields are bumped. Insert / delete / reorder bump the structure version.
- Stage results (filter, filter+sort) are stored in an LRU together with the list of columns read, the versions of those columns, and the structure version. Validity is checked by comparing versions on lookup.
- An active query is updated incrementally and stored again with the new versions.

## Consequences

- Editing a column unrelated to sorting and filtering leaves every cache valid.
- A column whose definition changed (new accessor) gets a new version and is invalidated naturally.
- Derived columns without `dependsOn` behave conservatively (correctness first).
