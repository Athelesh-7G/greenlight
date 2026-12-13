import './design/fonts.css';
import './design/tokens.css';
import './styles.css';
import './design/components.css';
import './design/home.css';
import './design/sample.css';
import './design/b8.css';
import './design/hero.css';
import './design/b9.css';
import './design/b10.css';
import './design/heroes.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { installThemeSync } from './lib/theme.ts';
import { installWorkspaceScale } from './lib/workspace-scale.ts';
import { enableLivePopovers } from './ui/popover.tsx';

// B8: the two guided-demo panes are framed apps; their own app bar scrolls with the pane (the demo has its own bar).
if (/^\/sample\/(garage|customer)/.test(window.location.pathname)) document.documentElement.dataset['embedded'] = 'yes';

installThemeSync();
installWorkspaceScale();

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root missing');

// The server renders the Live status into the static shell; read it before React replaces the shell
// so the first paint already shows the right state.
const shellLive = rootEl.querySelector('[data-live]')?.getAttribute('data-live');
const initialLive = shellLive === 'true' ? true : shellLive === 'false' ? false : null;
// Batch E (E4, E5): the in-viewport (i) popover with outside-tap dismissal, on Live servers only and never inside the
// Guided demo (/sample...), whose appearance and behaviour stay exactly as approved.
if (initialLive === true && !window.location.pathname.startsWith('/sample')) enableLivePopovers();

createRoot(rootEl).render(
  <StrictMode>
    <App initialLive={initialLive} />
  </StrictMode>,
);
