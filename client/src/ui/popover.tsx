// Batch E (E4, E5; DEC-191, DEC-192): the (i) popover in LIVE pages. A card or a scrolling column could clip the
// popover (`.ws-col` has container-type, so even position: fixed stayed inside it), and it closed only when its own (i)
// was tapped again. In Live pages the open body is rendered into document.body (a React portal, so context and
// handlers stay), placed next to its icon and kept inside the viewport with 12 px on each side (flipping left or up),
// width min(320 px, 100vw - 24 px), text wrapping. It closes on a pointerdown outside it (iOS Safari included), on
// Escape, and when another (i) opens. The Guided demo and the keyless app never enable this: their markup is unchanged.
// The Live garage is drawn at CSS zoom 0.8 when wide (DEC-154): placement is done in CSS pixels of the zoomed page.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';

export const POP_MARGIN = 12;
export const POP_MAX_WIDTH = 320;
const GAP = 6;

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
export interface Placement {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly maxHeight: number;
  readonly side: 'below' | 'above';
}

export const popoverWidth = (viewportWidth: number): number => Math.max(0, Math.min(POP_MAX_WIDTH, viewportWidth - 2 * POP_MARGIN));

/** Where an open popover goes: below its icon (above if it does not fit below and fits above), starting at the icon's
 * left edge ('start') or ending at its right edge ('end'), flipped to the other side when it would overflow, and always
 * clamped inside the viewport with POP_MARGIN on every side. All values in one coordinate space (CSS pixels). */
export function placePopover(anchor: Rect, height: number, viewport: { width: number; height: number }, align: 'start' | 'end' = 'start'): Placement {
  const width = popoverWidth(viewport.width);
  const minLeft = POP_MARGIN;
  const maxLeft = Math.max(POP_MARGIN, viewport.width - POP_MARGIN - width);
  const startLeft = anchor.left;
  const endLeft = anchor.right - width;
  const fits = (l: number) => l >= minLeft && l <= maxLeft;
  let left = align === 'end' ? (fits(endLeft) ? endLeft : fits(startLeft) ? startLeft : endLeft) : fits(startLeft) ? startLeft : fits(endLeft) ? endLeft : startLeft;
  left = Math.min(Math.max(left, minLeft), maxLeft);
  const maxHeight = Math.max(0, viewport.height - 2 * POP_MARGIN);
  const h = Math.min(height, maxHeight);
  const below = anchor.bottom + GAP;
  const above = anchor.top - GAP - h;
  let top: number;
  let side: Placement['side'] = 'below';
  if (below + h <= viewport.height - POP_MARGIN) top = below;
  else if (above >= POP_MARGIN) {
    top = above;
    side = 'above';
  } else top = Math.max(POP_MARGIN, viewport.height - POP_MARGIN - h);
  return { left: Math.round(left), top: Math.round(top), width, maxHeight, side };
}

// ---- the Live switch (set once at start; tests may toggle it) ----
let enabled = false;
export function enableLivePopovers(on = true): void {
  enabled = on;
  if (on) installListeners();
}
export const livePopoversEnabled = (): boolean => enabled;

// ---- every open Live popover: one at a time; outside pointerdown and Escape close it ----
interface OpenEntry {
  readonly details: HTMLDetailsElement;
  readonly body: () => HTMLElement | null;
}
const open = new Set<OpenEntry>();
let installed = false;
function closeEntry(e: OpenEntry, focus = false): void {
  open.delete(e);
  if (e.details.open) e.details.open = false;
  if (focus) e.details.querySelector('summary')?.focus();
}
function installListeners(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener(
    'pointerdown',
    (ev) => {
      const t = ev.target as Node | null;
      for (const e of [...open]) if (!(t && (e.details.contains(t) || e.body()?.contains(t)))) closeEntry(e);
    },
    true,
  );
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || open.size === 0) return;
    const all = [...open];
    all.forEach((e, i) => closeEntry(e, i === all.length - 1));
  });
}

/** Test helper: forget every open popover (the DOM is torn down between tests). */
export function resetPopoversForTest(): void {
  open.clear();
}

/** The (i) popover behaviour for one <details>. Off (Guided, keyless): the body renders inline, exactly as before.
 * On (Live): the open body is portalled into document.body and positioned; see the file header. */
export function useInfoPopover(align: 'start' | 'end' = 'start'): {
  readonly ref: RefObject<HTMLDetailsElement | null>;
  readonly onToggle: (e: SyntheticEvent<HTMLDetailsElement>) => void;
  readonly renderBody: (body: ReactElement, kind?: 'prov' | 'note') => ReactNode;
} {
  const ref = useRef<HTMLDetailsElement | null>(null);
  const wrap = useRef<HTMLDivElement | null>(null);
  const entry = useRef<OpenEntry | null>(null);
  const [isOpen, setOpen] = useState(false);
  const live = enabled;
  const onToggle = useCallback(
    (e: SyntheticEvent<HTMLDetailsElement>) => {
      if (!live) return;
      const d = e.currentTarget;
      if (d.open) {
        for (const other of [...open]) if (other.details !== d) closeEntry(other);
        const en: OpenEntry = { details: d, body: () => wrap.current };
        entry.current = en;
        open.add(en);
      } else if (entry.current) open.delete(entry.current);
      setOpen(d.open);
    },
    [live],
  );
  const place = useCallback(() => {
    const s = ref.current?.querySelector('summary');
    const w = wrap.current;
    if (!s || !w) return;
    // The page may be drawn with CSS zoom (the wide Live garage, DEC-154): rects are in screen pixels, styles in CSS
    // pixels. The wrapper's own screen width over its CSS width gives the factor; placement runs in CSS pixels.
    w.style.width = `${POP_MAX_WIDTH}px`;
    const z = w.getBoundingClientRect().width / (w.offsetWidth || 1) || 1;
    const vp = { width: window.innerWidth / z, height: window.innerHeight / z };
    w.style.width = `${popoverWidth(vp.width)}px`;
    const r = s.getBoundingClientRect();
    const p = placePopover({ left: r.left / z, top: r.top / z, right: r.right / z, bottom: r.bottom / z }, w.offsetHeight, vp, align);
    w.style.left = `${p.left}px`;
    w.style.top = `${p.top}px`;
    w.style.maxHeight = `${p.maxHeight}px`;
    w.dataset['side'] = p.side;
  }, [align]);
  useLayoutEffect(() => {
    if (!live || !isOpen) return;
    place();
    const again = () => place();
    window.addEventListener('resize', again);
    window.addEventListener('scroll', again, true);
    return () => {
      window.removeEventListener('resize', again);
      window.removeEventListener('scroll', again, true);
    };
  }, [live, isOpen, place]);
  useEffect(
    () => () => {
      if (entry.current) open.delete(entry.current);
    },
    [],
  );
  const renderBody = (body: ReactElement, kind: 'prov' | 'note' = 'note'): ReactNode => {
    if (!live) return body;
    if (!isOpen || typeof document === 'undefined') return null;
    const side = ref.current?.closest<HTMLElement>('[data-side]')?.dataset['side'];
    return createPortal(
      <div ref={wrap} className="infotip-pop" data-infotip-pop={kind} {...(side ? { 'data-side': side } : {})} style={{ position: 'fixed', left: 0, top: 0 }}>
        {body}
      </div>,
      document.body,
    );
  };
  return { ref, onToggle, renderBody };
}
