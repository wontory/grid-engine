import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Workspace packages are consumed from source, so the playground needs no build step.
export default defineConfig({
  plugins: [react()],
  // `@/<layer>/<slice>`: Feature-Sliced Design imports, the same map as tsconfig `paths`.
  resolve: {
    alias: [{ find: /^@\//, replacement: fileURLToPath(new URL('./src/', import.meta.url)) }],
    dedupe: [
      'react',
      'react-dom',
      '@tanstack/react-table',
      '@tanstack/table-core',
      '@tanstack/react-virtual',
    ],
  },
  worker: { format: 'es' },
});
