import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const src = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Workspace packages are consumed from source, so the playground needs no build step.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@grid-engine\/core\/worker$/,
        replacement: src("../../packages/core/src/worker/index.ts"),
      },
      { find: /^@grid-engine\/core$/, replacement: src("../../packages/core/src/index.ts") },
      {
        find: /^@grid-engine\/adapter-tanstack-table\/worker$/,
        replacement: src("../../packages/adapter-tanstack-table/src/worker.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table\/functions$/,
        replacement: src("../../packages/adapter-tanstack-table/src/functions.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table\/react$/,
        replacement: src("../../packages/adapter-tanstack-table/src/react/index.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table$/,
        replacement: src("../../packages/adapter-tanstack-table/src/index.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-virtual\/react$/,
        replacement: src("../../packages/adapter-tanstack-virtual/src/react/index.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-virtual$/,
        replacement: src("../../packages/adapter-tanstack-virtual/src/index.ts"),
      },
      { find: /^@grid-engine\/react$/, replacement: src("../../packages/react/src/index.ts") },
    ],
    dedupe: [
      "react",
      "react-dom",
      "@tanstack/react-table",
      "@tanstack/table-core",
      "@tanstack/react-virtual",
    ],
  },
  worker: { format: "es" },
});
