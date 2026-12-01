import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const src = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@grid-engine\/core\/worker$/,
        replacement: src("./packages/core/src/worker/index.ts"),
      },
      { find: /^@grid-engine\/core$/, replacement: src("./packages/core/src/index.ts") },
      {
        find: /^@grid-engine\/adapter-tanstack-table\/worker$/,
        replacement: src("./packages/adapter-tanstack-table/src/worker.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table\/functions$/,
        replacement: src("./packages/adapter-tanstack-table/src/functions.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table\/react$/,
        replacement: src("./packages/adapter-tanstack-table/src/react/index.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table$/,
        replacement: src("./packages/adapter-tanstack-table/src/index.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table-v8\/worker$/,
        replacement: src("./packages/adapter-tanstack-table-v8/src/worker.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table-v8\/functions$/,
        replacement: src("./packages/adapter-tanstack-table-v8/src/functions.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table-v8\/react$/,
        replacement: src("./packages/adapter-tanstack-table-v8/src/react/index.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-table-v8$/,
        replacement: src("./packages/adapter-tanstack-table-v8/src/index.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-virtual\/react$/,
        replacement: src("./packages/adapter-tanstack-virtual/src/react/index.ts"),
      },
      {
        find: /^@grid-engine\/adapter-tanstack-virtual$/,
        replacement: src("./packages/adapter-tanstack-virtual/src/index.ts"),
      },
      { find: /^@grid-engine\/react$/, replacement: src("./packages/react/src/index.ts") },
    ],
  },
  test: {
    include: ["packages/*/test/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
