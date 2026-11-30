# ADR 0004: Worker execution with a columnar replica for filter and sort

- Status: Accepted

## Context

Filter and sort are the main source of main-thread blocking, and their cost grows with row count. Structured-cloning row objects on every query costs more than it saves. Functions (accessorFn, user comparators) cannot be sent to a worker.

## Decision

- The worker keeps a slot-ordered columnar replica of only the columns a query needs. Numeric columns are transferred as `Float64Array`.
- Each commit sends only the changed slots as a patch. A full resync happens when the slot epoch changes or a non-numeric value arrives in a numeric column.
- Only accessorKey columns with filters and sorts built from built-in operators and comparators go to the worker. Grouping, aggregation, and flattening run on the main thread with time slicing.
- Results come back as a slot `Int32Array` and are converted to ids. Commits that arrive during execution are collected and applied as an incremental patch.
- If the worker fails, the query is re-run on the main thread.

## Consequences

- Sort and filter computation does not block the main thread. In the playground, sorting 200K rows takes about 33ms (including the worker round trip and flattening the result).
- Replica memory grows by the columns used in queries.
- Tree-data filters and queries that involve user functions run on the main thread.
