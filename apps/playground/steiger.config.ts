import fsd from '@feature-sliced/steiger-plugin';
import { defineConfig } from 'steiger';

export default defineConfig([
  ...fsd.configs.recommended,
  {
    // The playground has a single page, so every widget and feature has exactly one consumer.
    // Merging them into the page would only make it harder to read.
    rules: { 'fsd/insignificant-slice': 'off' },
  },
]);
