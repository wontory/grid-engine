import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Workspace packages are consumed from source, so the playground needs no build step.
export default defineConfig({
  plugins: [react()],
  resolve: {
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
