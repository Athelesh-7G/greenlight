import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/600.css';
import '@fontsource/noto-sans-tamil/400.css';
import '@fontsource/noto-sans-tamil/600.css';
import './styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root missing');

// The server renders the Live status into the static shell; read it before React replaces the shell
// so the first paint already shows the right state.
const shellLive = rootEl.querySelector('[data-live]')?.getAttribute('data-live');
const initialLive = shellLive === 'true' ? true : shellLive === 'false' ? false : null;

createRoot(rootEl).render(
  <StrictMode>
    <App initialLive={initialLive} />
  </StrictMode>,
);
