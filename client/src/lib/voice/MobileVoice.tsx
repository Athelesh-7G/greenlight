// DEC-309: the voice controls on the narrow layout (below the 1100 px workspace breakpoint). One round mic button at
// the right edge above the page's bottom action bar, a transient toast for the latest result, a small history button
// and a bottom sheet with the feed. Nothing here may cover the bottom action bar: the bar's visible height is
// published as --gl-bottom-bar-h and every fixed piece sits above it. The wide layout does not use this file.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { FeedEntry, FeedStore } from './feed.ts';
import { VoiceFeed } from './VoiceFeed.tsx';

/** The existing workspace breakpoint (styles.css: the two-column workspace and static sticky bar start at 1100 px). */
export const NARROW_QUERY = '(max-width: 1099px)';
export const TOAST_MS = 4000;
export const BOTTOM_BAR_ATTR = 'data-gl-bottom-bar';
const ROOT_CLASS = 'gl-voice-narrow';

/** The top-level window decides: the guided demo frames both apps in panes narrower than 1100 px on a laptop, and
 *  those panes must keep the wide controls. Falls back to this window if the top is not reachable. */
function topWindow(): Window {
  try {
    if (window.top && typeof window.top.matchMedia === 'function') return window.top;
  } catch {
    /* cross-origin top: use this window */
  }
  return window;
}
function mql(): MediaQueryList | null {
  if (typeof window === 'undefined') return null;
  const w = topWindow();
  return typeof w.matchMedia === 'function' ? w.matchMedia(NARROW_QUERY) : null;
}
const subscribeNarrow = (cb: () => void) => {
  const m = mql();
  m?.addEventListener?.('change', cb);
  return () => m?.removeEventListener?.('change', cb);
};
/** True below the workspace breakpoint. Without matchMedia (tests, old engines) the wide layout is kept. */
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribeNarrow, () => mql()?.matches === true, () => false);
}

/** The part of an element not clipped away by its scrolling/overflow ancestors (top and bottom only). */
function visibleSpan(el: HTMLElement): { top: number; bottom: number } {
  const r = el.getBoundingClientRect();
  let top = r.top;
  let bottom = r.bottom;
  for (let a = el.parentElement; a && a !== el.ownerDocument.body; a = a.parentElement) {
    const o = getComputedStyle(a).overflowY;
    if (o === 'visible' || o === '') continue;
    const c = a.getBoundingClientRect();
    top = Math.max(top, c.top);
    bottom = Math.min(bottom, c.bottom);
  }
  return { top, bottom };
}

/** How far the visible bottom action bar(s) reach up from the bottom of the viewport (0 when none is on screen). */
export function bottomBarOffset(doc: Document = document, viewH: number = window.innerHeight): number {
  let h = 0;
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>(`[${BOTTOM_BAR_ATTR}]`))) {
    const { top, bottom } = visibleSpan(el);
    if (bottom - top < 1 || bottom <= 0 || top >= viewH) continue;
    h = Math.max(h, Math.ceil(viewH - top));
  }
  return h;
}

/** Publishes --gl-bottom-bar-h on <html> (ResizeObserver on the bars, plus scroll/resize/DOM changes). */
export function trackBottomBar(doc: Document = document): () => void {
  const root = doc.documentElement;
  root.classList.add(ROOT_CLASS);
  let frame = 0;
  const update = () => {
    frame = 0;
    root.style.setProperty('--gl-bottom-bar-h', `${bottomBarOffset(doc)}px`);
  };
  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  let watched: HTMLElement[] = [];
  const rewatch = () => {
    const bars = Array.from(doc.querySelectorAll<HTMLElement>(`[${BOTTOM_BAR_ATTR}]`));
    if (bars.length !== watched.length || bars.some((b, i) => b !== watched[i])) {
      ro?.disconnect();
      for (const b of bars) ro?.observe(b);
      watched = bars;
    }
    schedule();
  };
  const mo = typeof MutationObserver === 'function' ? new MutationObserver(rewatch) : null;
  mo?.observe(doc.body, { childList: true, subtree: true });
  // Capture: the narrow workspace scrolls inside its own container, whose scroll events do not reach window.
  doc.addEventListener('scroll', schedule, { capture: true, passive: true });
  window.addEventListener('resize', schedule);
  rewatch();
  update();
  return () => {
    if (frame) window.cancelAnimationFrame(frame);
    ro?.disconnect();
    mo?.disconnect();
    doc.removeEventListener('scroll', schedule, { capture: true });
    window.removeEventListener('resize', schedule);
    root.classList.remove(ROOT_CLASS);
    root.style.removeProperty('--gl-bottom-bar-h');
  };
}

/** The toast's second line for a feed entry: the entry's note, or what its first action is doing. */
export function toastResult(e: FeedEntry): string {
  if (e.note) return e.note;
  const a = e.actions[0];
  if (!a) return '';
  const more = e.actions.length > 1 ? ` (+${e.actions.length - 1})` : '';
  switch (a.status) {
    case 'needs-tap':
      return `${a.label.startsWith('Tap ') ? a.label : `Tap ${a.label}`}${more}`;
    case 'failed':
      return `Failed: ${a.label}${more}`;
    case 'ignored':
      return `Not done: ${a.label}${more}`;
    case 'done':
      return `Done: ${a.label}${more}`;
    default:
      return `Doing: ${a.label}${more}`;
  }
}

const MicIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2Z" fill="currentColor" />
  </svg>
);

export function NarrowVoice(props: {
  side: 'mechanic' | 'customer';
  heardLang?: 'ta' | 'hi' | 'en';
  feed: FeedStore;
  on: boolean;
  resumable: boolean;
  notice: string | undefined;
  /** DEC-389: while the detector is getting ready after the tap, the existing "Starting…" line shows as the toast. */
  startingText?: string | undefined;
  onToggle: () => void;
  onUndo: () => void;
  debugBox: ReactNode;
}) {
  const { side, feed, on, resumable, notice, startingText, onToggle, onUndo, debugBox } = props;
  const entries = useSyncExternalStore(feed.subscribe, feed.snapshot, feed.snapshot);
  const [sheet, setSheet] = useState(false);
  const [toast, setToast] = useState<FeedEntry | null>(null);
  const historyRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => trackBottomBar(), []);

  // The latest entry shows as a toast for 4 s after it appears or changes.
  const latest = entries[0] ?? null;
  useEffect(() => {
    if (!latest) return setToast(null);
    setToast(latest);
    const t = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(t);
  }, [latest]);

  useEffect(() => {
    if (!sheet) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);
  const close = () => {
    setSheet(false);
    window.setTimeout(() => historyRef.current?.focus(), 0);
  };

  const lang = side === 'mechanic' ? (props.heardLang ?? 'ta') : 'hi';
  const hasHistory = entries.length > 0 || debugBox !== null;
  const label = resumable ? 'Resume listening' : on ? 'Stop listening' : 'Start listening';
  return (
    <div className={`voice-narrow voice-narrow-${side}`} data-voice-layer={side} data-voice-narrow>
      {(notice || (startingText && !sheet) || (toast && !sheet)) && (
        <div className="voice-toast" data-voice="toast" role="status" aria-live="polite">
          {notice ? (
            <p className="voice-toast-result">{notice}</p>
          ) : startingText ? (
            <p className="voice-toast-result" data-voice-starting>
              {startingText}
            </p>
          ) : toast ? (
            <>
              {toast.heard && (
                <p className="voice-toast-heard">
                  Heard: <q lang={lang}>{toast.heard}</q>
                </p>
              )}
              <p className="voice-toast-result">{toastResult(toast)}</p>
            </>
          ) : null}
        </div>
      )}
      {hasHistory && !sheet && (
        <button ref={historyRef} type="button" className="voice-history" aria-label={`Voice history, ${entries.length}`} aria-expanded={false} onClick={() => setSheet(true)} data-voice="history">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M4 6h16v2H4V6Zm0 5h16v2H4v-2Zm0 5h10v2H4v-2Z" fill="currentColor" />
          </svg>
          {entries.length > 0 && <span className="voice-history-count">{entries.length}</span>}
        </button>
      )}
      <button type="button" className={`voice-fab${on ? ' on' : ''}`} aria-pressed={on} aria-label={label} data-voice="listen-toggle" onClick={onToggle}>
        <MicIcon />
      </button>
      {sheet && (
        <div className="voice-sheet" role="dialog" aria-label="Voice commands" data-voice="sheet">
          <div className="voice-sheet-head">
            <strong>
              Voice <span className="voice-feed-count">{entries.length}</span>
            </strong>
            <button ref={closeRef} type="button" className="ghost small voice-sheet-close" onClick={close} data-voice="sheet-close">
              Close
            </button>
          </div>
          <div className="voice-sheet-body">
            <VoiceFeed store={feed} lang={lang} onUndo={onUndo} headless>
              {debugBox}
            </VoiceFeed>
          </div>
        </div>
      )}
    </div>
  );
}
