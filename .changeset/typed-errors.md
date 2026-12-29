---
'@grid-engine/core': patch
'@grid-engine/react': patch
'@grid-engine/adapter-tanstack-table': patch
'@grid-engine/adapter-tanstack-table-v8': patch
---

Every error the packages throw is now a `GridEngineError`. The new code `INVALID_STATE` covers calls made in the wrong place, such as `useGridEngineContext` outside its provider.
