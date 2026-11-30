// B10 Phase 1 (DEC-154): the workspace renders at the density the maintainer chose (what browser 80% zoom showed in
// B9), at 100% browser zoom. ONE constant. Applied with CSS `zoom` on the top document of
//   - the two-pane guided demo (/sample/run/<id>) when the window is at least 1024 px wide, and
//   - the standalone garage workspace (/garage...) when the window is at least 1100 px wide.
// A zoomed top document also zooms its framed panes (Chromium and WebKit), exactly like browser zoom, so the panes
// are not zoomed again; they are only marked (html[data-ws-scaled]) so their floors apply (see client/src/design/b10.css).
// Everything else (home, picker, /sample, receipt, /verify, /diag, phones, the standalone customer page) is unscaled.
// The user's own browser zoom is never detected or changed.

export const WORKSPACE_SCALE = 0.8;

/** The scale for a route at a given (unzoomed) window width. */
export function workspaceScaleFor(path: string, width: number): number {
  if (/^\/sample\/run\/[A-Za-z0-9_-]+$/.test(path) && width >= 1024) return WORKSPACE_SCALE;
  if (/^\/garage(\/|$)/.test(path) && width >= 1100) return WORKSPACE_SCALE;
  return 1;
}

function applyTop(): void {
  const html = document.documentElement;
  const s = workspaceScaleFor(window.location.pathname.replace(/\/+$/, '') || '/', window.innerWidth);
  if (s === 1) {
    html.style.removeProperty('zoom');
    html.style.removeProperty('--ws-scale');
    delete html.dataset['wsScaled'];
  } else {
    html.style.setProperty('zoom', String(s));
    html.style.setProperty('--ws-scale', String(s));
    html.dataset['wsScaled'] = 'yes';
  }
  // the framed panes take the parent's mark (same origin), so their floors apply
  for (const f of document.querySelectorAll('iframe')) markFrame(f, s !== 1);
}

function markFrame(f: HTMLIFrameElement, on: boolean): void {
  try {
    const h = f.contentDocument?.documentElement;
    if (!h) return;
    if (on) h.dataset['wsScaled'] = 'yes';
    else delete h.dataset['wsScaled'];
  } catch {
    /* not same-origin: nothing to mark */
  }
}

/** In a framed pane: follow the parent's mark (checked on load and whenever the pane is resized). */
function applyFrame(): void {
  try {
    const on = window.parent.document.documentElement.dataset['wsScaled'] === 'yes';
    if (on) document.documentElement.dataset['wsScaled'] = 'yes';
    else delete document.documentElement.dataset['wsScaled'];
  } catch {
    /* cross-origin parent: never scaled */
  }
}

/** Installs the scale for this document: on load, on resize and on every in-app navigation (popstate). */
export function installWorkspaceScale(): void {
  if (window.parent !== window) {
    applyFrame();
    window.addEventListener('resize', applyFrame);
    return;
  }
  applyTop();
  window.addEventListener('resize', applyTop);
  window.addEventListener('popstate', applyTop);
  // panes that load later are marked as soon as their document exists
  new MutationObserver((records) => {
    if (records.some((r) => [...r.addedNodes].some((n) => n instanceof Element && (n.tagName === 'IFRAME' || !!n.querySelector('iframe'))))) applyTop();
  }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('load', (e) => e.target instanceof HTMLIFrameElement && applyTop(), true);
}
