---
'@grid-engine/core': patch
---

Changing only how a column is processed (`sortingFn`, `workerSort`, `sortUndefined`, `filterFn`, `aggregationFn` or `globalFilter`) through `columns.setColumns` now updates the active result. Functions are compared by identity, so keep them stable between calls.

A worker that fails to load, or throws outside a query, no longer leaves queries waiting forever: the error is reported once through `onError`, and the running query and all later ones are answered on the main thread.
