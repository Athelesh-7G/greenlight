// Persistent highlights (DEC-305/306). Voice points at a real control it must not press (a tap-only button, the Set
// button of a voice-filled price) with a highlight that STAYS until the person taps that control, the screen changes
// (the control leaves the page or becomes unusable, or the route changes), or 60 s pass. Navigation gets a soft
// outline for 1.2 s instead. Highlights never click anything.

export const HIGHLIGHT_MS = 60_000;
export const NAV_OUTLINE_MS = 1_200;
const CHECK_MS = 500;
export const HIGHLIGHT_CLASS = 'voice-highlight';
export const NAV_CLASS = 'voice-nav';

interface Live {
  readonly el: HTMLElement;
  readonly path: string;
  readonly timer: number;
  readonly off: () => void;
}
const live = new Map<HTMLElement, Live>();
let checker: number | null = null;

const visible = (el: HTMLElement) => el.isConnected && !el.closest('[hidden], [inert], [aria-hidden="true"]') && !(el as HTMLButtonElement).disabled;

function stopChecker() {
  if (checker !== null && live.size === 0) {
    window.clearInterval(checker);
    checker = null;
  }
}
function check() {
  for (const h of Array.from(live.values())) if (!visible(h.el) || window.location.pathname !== h.path) clearHighlight(h.el);
}

export function clearHighlight(el: HTMLElement): void {
  const h = live.get(el);
  if (!h) return;
  live.delete(el);
  window.clearTimeout(h.timer);
  h.off();
  el.classList.remove(HIGHLIGHT_CLASS);
  el.removeAttribute('data-voice-highlight');
  stopChecker();
}

export function clearAllHighlights(): void {
  for (const el of Array.from(live.keys())) clearHighlight(el);
}

export function isHighlighted(el: Element): boolean {
  return live.has(el as HTMLElement);
}

/** Scrolls the control into view (smooth unless the person prefers reduced motion). */
export function bringIntoView(el: HTMLElement): void {
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
}

/** Highlights a control until it is tapped, the screen changes, or 60 s pass. Never clicks it. */
export function highlight(el: HTMLElement, opts: { focus?: boolean } = {}): void {
  clearHighlight(el);
  bringIntoView(el);
  if (opts.focus !== false) el.focus?.({ preventScroll: true });
  el.classList.add(HIGHLIGHT_CLASS);
  el.setAttribute('data-voice-highlight', 'true');
  const onTap = () => clearHighlight(el);
  el.addEventListener('click', onTap, { once: true });
  const timer = window.setTimeout(() => clearHighlight(el), HIGHLIGHT_MS);
  live.set(el, { el, path: window.location.pathname, timer, off: () => el.removeEventListener('click', onTap) });
  if (checker === null) checker = window.setInterval(check, CHECK_MS);
}

/** A soft outline for 1.2 s on a place voice navigated to. */
export function navOutline(el: HTMLElement): void {
  bringIntoView(el);
  el.classList.add(NAV_CLASS);
  window.setTimeout(() => el.classList.remove(NAV_CLASS), NAV_OUTLINE_MS);
}
