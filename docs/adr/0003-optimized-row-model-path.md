# ADR 0003: Optimized row model path as a public extension point

- Status: Accepted

## Context

The default core row model of TanStack Table rebuilds every row whenever data changes. We need to hand over engine-processed results while keeping TanStack features (selection, pinning, sizing, and so on).

## Decision

- v9 plugs the engine row model into the `tableFeatures({ coreRowModel })` slot. v8 plugs it into the `getCoreRowModel` option. Rows are built with the public `constructRow` / `createRow`.
- Processing stages are turned off with the `manual*` options, and table state is moved into the engine query.
- Row objects are reused when (data object, depth, parent) are the same. A sort-only change creates no new rows.
- `original` of group, detail, and placeholder rows is an engine marker object. Aggregate values are provided by wrapping the accessor.
- No Proxy, no `_`-prefixed internal fields, no manipulation of internal objects.

## Consequences

- Only rows in the result are created. With pagination, only the rows of the current page are created.
- Limitation: `subRows` of a group row is empty (so that child row objects of collapsed groups are never created). Render with `row.getIsGrouped()` and `cell.getValue()` instead of `cell.getIsAggregated()`. Propagating parent row selection to children applies only to expanded children.
- `row.index` is fixed at creation time (same meaning as for TanStack core rows). Use `row.id` for identification.
