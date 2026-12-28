import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
// The fonts named by the text styles, in the weights they use.
// oxlint-disable-next-line import/no-unassigned-import -- registers @font-face rules
import '@fontsource/jetbrains-mono/400.css';
// oxlint-disable-next-line import/no-unassigned-import -- registers @font-face rules
import '@fontsource/noto-sans/400.css';
// oxlint-disable-next-line import/no-unassigned-import -- registers @font-face rules
import '@fontsource/noto-sans/500.css';

// oxlint-disable-next-line import/no-unassigned-import -- Panda CSS entry (layers are generated)
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element.');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
