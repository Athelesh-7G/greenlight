// guide-heroes-open (DEC-400, DEC-402, DEC-403): the Live next-step guide.
// - A "Guide" switch in the app bar on both sides: default ON, remembered per browser (localStorage; in memory when
//   storage throws). OFF hides the next-step bar, its blue outline and the first-run tour; it changes nothing else.
// - Never in the Guided demo: no /sample route and no sample-mode case shows the bar, the outline or the tour (the
//   demo keeps its own pink walkthrough).
// - Reveal: when the bar names a control, the page brings it into view (switching the garage tab when the control is
//   in a hidden tab panel) and makes it focusable. Nothing is ever pressed.
import { useEffect, useSyncExternalStore } from 'react';

export const GUIDE_KEY = 'gl-guide';
let memory: boolean | null = null;
const subs = new Set<() => void>();

export function readGuideOn(): boolean {
  if (memory !== null) return memory;
  try {
    const v = window.localStorage.getItem(GUIDE_KEY);
    return v === null ? true : v !== 'off';
  } catch {
    return true;
  }
}

export function setGuideOn(on: boolean): void {
  memory = on;
  try {
    window.localStorage.setItem(GUIDE_KEY, on ? 'on' : 'off');
  } catch {
    /* kept in memory for this page */
  }
  for (const f of Array.from(subs)) f();
}

/** Test seam: forget the in-memory value (the stored one is untouched). */
export function resetGuideMemory(): void {
  memory = null;
  for (const f of Array.from(subs)) f();
}

function subscribe(f: () => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}

export function useGuideOn(): boolean {
  return useSyncExternalStore(subscribe, readGuideOn, () => true);
}

/** The guide (bar, outline, tour) exists only in Live: never on a /sample route, never for a sample-mode case. */
export function guideAllowed(mode: string | undefined, path: string = typeof window === 'undefined' ? '/' : window.location.pathname): boolean {
  return mode !== 'sample' && !/^\/sample(\/|$)/.test(path);
}

/** The app-bar switch. A real switch: role="switch", aria-checked, a visible "Guide" label, Space/Enter by default. */
export function GuideToggle() {
  const on = useGuideOn();
  return (
    <button type="button" role="switch" aria-checked={on} className={`guide-toggle${on ? ' on' : ''}`} onClick={() => setGuideOn(!on)} data-action="guide-toggle" title={on ? 'Guide on: the next step is shown and outlined' : 'Guide off'}>
      <span className="guide-toggle-track" aria-hidden="true">
        <span className="guide-toggle-knob" />
      </span>
      <span className="guide-toggle-label" lang="en">
        Guide
      </span>
    </button>
  );
}

// ---------------- reveal ----------------

const TAB_PANELS = new Set(['findings', 'conversation', 'session']);

/** Every element for a target, hidden or not (data-action first, else data-guide-target). */
export function targetCandidates(target: string, doc: Document = document): HTMLElement[] {
  const a = Array.from(doc.querySelectorAll<HTMLElement>(`[data-action="${CSS.escape(target)}"]`));
  return a.length > 0 ? a : Array.from(doc.querySelectorAll<HTMLElement>(`[data-guide-target="${CSS.escape(target)}"]`));
}

/** The garage tab ('findings' | 'conversation' | 'session') whose hidden panel holds this element, or null. */
export function hiddenTabOf(el: HTMLElement): string | null {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const p = n.getAttribute('data-panel');
    if (p && TAB_PANELS.has(p) && n.hidden) return p;
  }
  return null;
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Fully visible in the viewport (below the sticky app bar)? */
export function inView(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--appbar-h')) || 0;
  return r.top >= top && r.bottom <= window.innerHeight;
}

/** Brings a control into view (smooth; instant with reduced motion) and makes it focusable. Never clicks it. */
export function revealEl(el: HTMLElement, opts: { force?: boolean } = {}): void {
  if (opts.force || !inView(el)) el.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  const focusable = el.matches('a[href], button, input, select, textarea, summary, [tabindex]');
  if (!focusable) el.setAttribute('tabindex', '-1');
  // Focus only when nothing else has it, so typing or a screen reader's place is never taken away.
  const active = document.activeElement;
  if (!active || active === document.body) el.focus?.({ preventScroll: true });
}

/**
 * Reveal a target: when its control is visible, bring it into view; when it sits in a hidden garage tab panel, ask
 * `onTab` to open that tab first (the next attempt then scrolls). Returns true once the control was revealed.
 */
export function revealTarget(target: string, usable: (t: string) => HTMLElement | null, onTab?: (tab: string) => void): boolean {
  const el = usable(target);
  if (el) {
    revealEl(el);
    return true;
  }
  if (onTab) {
    for (const c of targetCandidates(target)) {
      const tab = hiddenTabOf(c);
      if (tab) {
        onTab(tab);
        break;
      }
    }
  }
  return false;
}

/** Re-try revealing `target` for a short while after it changes (the page may still be rendering it). */
export function useRevealOnChange(target: string | null, enabled: boolean, usable: (t: string) => HTMLElement | null, onTab?: (tab: string) => void): void {
  useEffect(() => {
    if (!target || !enabled) return;
    let tries = 0;
    let id = 0;
    const attempt = () => {
      if (revealTarget(target, usable, onTab) || ++tries >= 20) return;
      id = window.setTimeout(attempt, 150);
    };
    id = window.setTimeout(attempt, 60);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, enabled]);
}
