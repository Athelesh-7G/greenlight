// guide-heroes-open (DEC-403): the Live first-run tour. Three coach marks, strictly in this order, once per browser
// session, dismissible (Skip tour, Escape), honouring the Guide switch, never in the Guided demo:
//   1. the language display switch, with a small cursor that glides to it and clicks through the options once
//      (about 3 s; a static pointer under prefers-reduced-motion). Purely visual: nothing is pressed. Skipped where
//      there is no switch (an English-speaking mechanic's workspace).
//   2. the speak / record control;
//   3. the Start listening (voice commands) button.
// A step whose control is not on the page is skipped. Tour text is English only. After the tour the next-step bar
// continues. The tour never presses anything and never changes the display choice.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { guideAllowed, revealEl, useGuideOn } from './guide.tsx';

const OUTLINE = 'next-step-target';
// DEC-407: the Start listening step blinks the button itself (no outline, no cursor), then the tour ends by itself.
const BLINK = 'tour-blink';
export const BLINK_MS = 3400;
export const TOUR_KEY = 'gl-tour';

// ---- active flag (the next-step bar waits while the tour runs) ----
let active = false;
const subs = new Set<() => void>();
function setActive(v: boolean): void {
  if (active === v) return;
  active = v;
  for (const f of Array.from(subs)) f();
}
export function useTourActive(): boolean {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => active,
    () => false,
  );
}

// ---- once per browser session (sessionStorage; memory when it throws) ----
const doneMemory = new Set<string>();
export function tourDone(side: string): boolean {
  if (doneMemory.has(side)) return true;
  try {
    return window.sessionStorage.getItem(`${TOUR_KEY}-${side}`) === 'done';
  } catch {
    return false;
  }
}
export function markTourDone(side: string): void {
  doneMemory.add(side);
  try {
    window.sessionStorage.setItem(`${TOUR_KEY}-${side}`, 'done');
  } catch {
    /* memory only */
  }
}
/** Test seam. */
export function resetTour(): void {
  doneMemory.clear();
  setActive(false);
}

export type TourStepId = 'display' | 'record' | 'listen';
export interface TourStep {
  readonly id: TourStepId;
  readonly selector: string;
  readonly title: string;
  readonly body: string;
}


/** The tour for a side, in its fixed order. `display: false` drops step 1 (no language switch on that page). */
export function tourSteps(side: 'garage' | 'customer', opts: { display: boolean }): TourStep[] {
  const steps: TourStep[] = [];
  if (opts.display)
    steps.push({
      id: 'display',
      selector: `[data-display-toggle="${side === 'garage' ? 'mechanic' : 'customer'}"]`,
      title: 'Choose how text is shown',
      body: 'Switch between the local language, both, or English. It only changes what you read, never what is spoken.',
    });
  steps.push(
    side === 'garage'
      ? { id: 'record', selector: '[data-guide-target="record-findings"]', title: 'Explain the job by voice', body: 'Tap here and say what you found, in your own words. You check the transcript before anything is used.' }
      : { id: 'record', selector: '.speak [data-guide-target$="-mic"]', title: 'Ask by voice', body: 'Tap here and ask your question in your own language. You see what was heard before it is sent.' },
  );
  steps.push({
    id: 'listen',
    selector: '[data-voice="listen-toggle"]',
    title: 'Hands-free',
    body: 'Hands-free: tap Start listening and run the workspace by voice.',
  });
  return steps;
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function visibleEl(selector: string): HTMLElement | null {
  const jsdom = /jsdom/i.test(navigator.userAgent);
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find((el) => !el.closest('[hidden], [inert], [aria-hidden="true"]') && (jsdom || el.getClientRects().length > 0)) ?? null;
}

type Box = { top: number; left: number; width: number; height: number };
const boxOf = (el: HTMLElement): Box => {
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, width: r.width, height: r.height };
};

/** The coach card and, on step 1, the gliding cursor. Mounted only in Live with the Guide on. */
export function GuideTour({ side, mode, display }: { side: 'garage' | 'customer'; mode: string | undefined; display: boolean }) {
  const on = useGuideOn();
  const allowed = guideAllowed(mode) && on;
  const [steps] = useState(() => tourSteps(side, { display }));
  const [index, setIndex] = useState<number | null>(null);
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  // Start once per session, when allowed.
  useEffect(() => {
    if (!allowed || tourDone(side) || index !== null) return;
    setIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  const finish = () => {
    markTourDone(side);
    setIndex(null);
    setEl(null);
    setActive(false);
  };
  // Switching the Guide off ends the tour for this session.
  useEffect(() => {
    if (!allowed && index !== null) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);
  useEffect(() => () => setActive(false), []);

  // Find the step's control (it may still be loading); skip the step when it does not appear.
  useEffect(() => {
    if (index === null) return;
    if (index >= steps.length) return finish();
    setActive(true);
    let tries = 0;
    let id = 0;
    const look = () => {
      const found = visibleEl(steps[index]!.selector);
      if (found) {
        revealEl(found, { force: false });
        setEl(found);
        return;
      }
      if (++tries >= 12) setIndex(index + 1);
      else id = window.setTimeout(look, 150);
    };
    look();
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Outline the control and follow its position.
  useLayoutEffect(() => {
    if (!el) return;
    const mark = steps[index ?? 0]?.id === 'listen' ? BLINK : OUTLINE;
    el.classList.add(mark);
    const track = () => setBox(boxOf(el));
    track();
    const id = window.setInterval(track, 250);
    window.addEventListener('resize', track);
    window.addEventListener('scroll', track, true);
    nextRef.current?.focus({ preventScroll: true });
    return () => {
      window.clearInterval(id);
      window.removeEventListener('resize', track);
      window.removeEventListener('scroll', track, true);
      el.classList.remove(mark);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el]);

  // DEC-407: after the blinks the normal next-step guide takes over.
  useEffect(() => {
    if (!el || steps[index ?? 0]?.id !== 'listen') return;
    const t = window.setTimeout(finish, BLINK_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el]);

  useEffect(() => {
    if (index === null) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && finish();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (index === null || index >= steps.length || !el || !box) return null;
  const step = steps[index]!;
  const last = index === steps.length - 1;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  const vw = typeof window === 'undefined' ? 1200 : window.innerWidth;
  const width = Math.min(340, vw - 24);
  const below = box.top + box.height / 2 < vh / 2;
  const left = Math.max(12, Math.min(box.left + box.width / 2 - width / 2, vw - width - 12));
  const style = below ? { top: box.top + box.height + 14, left, width } : { bottom: vh - box.top + 14, left, width };
  return (
    <>
      {step.id === 'display' && <TourCursor target={el} />}
      <div className={`tour-card tour-${below ? 'below' : 'above'}`} role="dialog" aria-modal="false" aria-labelledby="tour-title" aria-describedby="tour-body" style={style} data-tour-step={step.id} lang="en">
        <p className="tour-count">
          Tip {index + 1} of {steps.length}
        </p>
        <h2 id="tour-title" className="tour-title">
          {step.title}
        </h2>
        <p id="tour-body" className="tour-body">
          {step.body}
        </p>
        <div className="tour-actions">
          <button type="button" className="secondary small" onClick={finish} data-action="tour-skip">
            Skip tour
          </button>
          <button type="button" className="primary small" ref={nextRef} onClick={() => (last ? finish() : (setEl(null), setIndex(index + 1)))} data-action="tour-next">
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </>
  );
}

/**
 * Step 1 only: a pointer that glides to the switch and taps each option once (about 3 s), then rests on the current
 * one. Visual only (aria-hidden, no pointer events, no click). Under reduced motion it is a static pointer.
 */
function TourCursor({ target }: { target: HTMLElement }) {
  const reduce = reducedMotion();
  const [pos, setPos] = useState<{ x: number; y: number; tap: boolean }>(() => {
    const r = target.getBoundingClientRect();
    return reduce ? { x: r.left + 16, y: r.top + r.height / 2, tap: false } : { x: r.left - 90, y: r.bottom + 70, tap: false };
  });
  useEffect(() => {
    if (reduce) return;
    const options = Array.from(target.querySelectorAll<HTMLElement>('[role="radio"], button'));
    const points = (options.length > 0 ? options : [target]).map((o) => {
      const r = o.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const timers: number[] = [];
    let t = 150;
    for (const p of points) {
      timers.push(window.setTimeout(() => setPos({ ...p, tap: false }), t));
      timers.push(window.setTimeout(() => setPos({ ...p, tap: true }), t + 650));
      timers.push(window.setTimeout(() => setPos({ ...p, tap: false }), t + 850));
      t += 950;
    }
    return () => timers.forEach((x) => window.clearTimeout(x));
  }, [target, reduce]);
  return (
    <span className={`tour-cursor${pos.tap ? ' tap' : ''}${reduce ? ' static' : ''}`} aria-hidden="true" data-tour-cursor={reduce ? 'static' : 'animated'} style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}>
      <svg width="22" height="26" viewBox="0 0 22 26" focusable="false">
        <path d="M2 2 L2 21 L7 16.5 L10.5 24 L14 22.5 L10.5 15 L17.5 15 Z" fill="#fff" stroke="#1B1F23" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
