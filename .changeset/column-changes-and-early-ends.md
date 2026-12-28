---
'@grid-engine/core': patch
---

Changing a column's accessor (`columns.setColumns`) now updates the active result: the query is recomputed, the worker gets the new values, and a run in flight starts over instead of showing rows computed from the old definition.

A query that fails while time-sliced or in the worker ends in the `error` state and rejects with a `QUERY` error, like a synchronous one, instead of staying `running`. `execution.schedule` rejects at once when its signal is already aborted, and `execution.whenIdle` settles when the engine is destroyed.
