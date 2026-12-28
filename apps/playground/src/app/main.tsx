import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app';
// Fonts named by the font tokens: UI text (regular, medium) and code.
import '@fontsource/noto-sans/400.css';
import '@fontsource/noto-sans/500.css';
import '@fontsource/jetbrains-mono/400.css';

// Panda CSS entry (layers are generated).
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element.');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
