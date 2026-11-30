// B10 Phase 4: inside the guided demo, the panes are framed apps. /verify itself must never be framed (CSP
// frame-ancestors 'none'), so a Verify link inside a pane would navigate the frame to a page that refuses to load
// ("refused to connect"). Instead, a pane asks the demo page to open ITS Verify module with this case's record.
// Same origin only; outside the demo the links stay ordinary links.

export const OPEN_VERIFY = 'gl-open-verify';

/** True when this document is a pane of the guided demo (/sample/run/<id>) on the same origin. */
export function inGuidedDemo(): boolean {
  try {
    return window.parent !== window && /^\/sample\/run\//.test(window.parent.location.pathname);
  } catch {
    return false;
  }
}

/** Ask the demo page to open its Verify module. Returns false when not in the demo (the caller navigates normally). */
export function requestDemoVerify(code: string | null = null): boolean {
  if (!inGuidedDemo()) return false;
  window.parent.postMessage({ type: OPEN_VERIFY, code }, window.location.origin);
  return true;
}

export const SHOW_PHONE = 'gl-show-phone';

/** True when the demo page shows one pane at a time (below its two-pane width). */
export function demoIsSinglePane(): boolean {
  try {
    return inGuidedDemo() && window.parent.innerWidth < 1024;
  } catch {
    return false;
  }
}

/** Ask the demo page to switch to Deepak's phone (single-pane layouts). */
export function requestShowPhone(): void {
  if (inGuidedDemo()) window.parent.postMessage({ type: SHOW_PHONE }, window.location.origin);
}
