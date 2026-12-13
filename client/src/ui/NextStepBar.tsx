// taps-and-stats Task B: one short persistent line near the top with the next useful action. It points at the real
// control (a soft outline while it is the next step; a tap on the line brings it into view and highlights it, as the
// voice "highlight" does). It never presses anything. Words: the control's own existing label, and, when voice
// commands are on, the command phrase the grammar understands (never for a tap-only control).
import { useEffect, useState, type ReactNode } from 'react';
import { loadConfig } from '../lib/sample.ts';
import { highlight } from '../lib/voice/highlight.ts';
import { Icon } from './Icon.tsx';
import { guideAllowed, revealTarget, useGuideOn, useRevealOnChange } from './guide.tsx';
import { useTourActive } from './tour.tsx';

export const NEXT_TARGET_CLASS = 'next-step-target';

/** The usable element for a target: data-action first, else data-guide-target. */
export function nextTargetEl(target: string, doc: Document = document): HTMLElement | null {
  const usable = (el: Element) => !(el as HTMLButtonElement).disabled && !el.closest('[hidden], [inert], [aria-hidden="true"]') && (el.getClientRects().length > 0 || /jsdom/i.test(navigator.userAgent));
  for (const sel of [`[data-action="${CSS.escape(target)}"]`, `[data-guide-target="${CSS.escape(target)}"]`]) {
    const el = Array.from(doc.querySelectorAll(sel)).find(usable);
    if (el) return el as HTMLElement;
  }
  return null;
}

/** Whether voice commands are on (the same /api/config flag the voice layer reads). */
export function useVoiceOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void loadConfig().then((c) => live && setOn((c as { voice?: boolean } | null)?.voice === true));
    return () => {
      live = false;
    };
  }, []);
  return on;
}

/** Re-reads page facts (from the DOM) every `ms` and on clicks/inputs, returning a new object only when they change. */
export function usePageFacts<F>(read: () => F, ms = 500): F {
  const [facts, setFacts] = useState<F>(read);
  useEffect(() => {
    const tick = () =>
      setFacts((prev) => {
        const next = read();
        return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
      });
    const id = window.setInterval(tick, ms);
    const soon = () => window.setTimeout(tick, 50);
    document.addEventListener('click', soon, true);
    document.addEventListener('input', soon, true);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('click', soon, true);
      document.removeEventListener('input', soon, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms]);
  return facts;
}

/**
 * guide-heroes-open: the bar renders only in Live (never on /sample or for a sample-mode case) and only while the
 * Guide switch is on; while the first-run tour runs it waits. `mode` is the case's mode; `onTab` opens a garage tab.
 */
export function NextStepBar(props: { target: string | null; label: ReactNode; say: readonly string[]; sayLabel?: ReactNode; side: 'garage' | 'customer'; mode: string | undefined; onTab?: (tab: string) => void }) {
  const on = useGuideOn();
  const touring = useTourActive();
  if (!guideAllowed(props.mode) || !on || touring) return null;
  return <NextStepBarOn {...props} />;
}

function NextStepBarOn({ target, label, say, sayLabel, side, onTab }: { target: string | null; label: ReactNode; say: readonly string[]; sayLabel?: ReactNode; side: 'garage' | 'customer'; onTab?: (tab: string) => void }) {
  // DEC-402: a named control is brought into view (and its tab opened) whenever the next step changes.
  useRevealOnChange(target, true, nextTargetEl, onTab);
  // The soft outline follows the target while it is the next step (re-applied, since the page re-renders).
  useEffect(() => {
    if (!target) return;
    let marked: HTMLElement | null = null;
    const mark = () => {
      const el = nextTargetEl(target);
      if (el === marked) return;
      marked?.classList.remove(NEXT_TARGET_CLASS);
      el?.classList.add(NEXT_TARGET_CLASS);
      marked = el;
    };
    mark();
    const id = window.setInterval(mark, 600);
    return () => {
      window.clearInterval(id);
      marked?.classList.remove(NEXT_TARGET_CLASS);
    };
  }, [target]);
  return (
    <div className={`next-step next-step-${side}`} data-next-step={target ?? 'none'} role="status" aria-live="polite">
      {target && (
        <button
          type="button"
          className="next-step-line"
          data-action="next-step-point"
          onClick={() => {
            const el = nextTargetEl(target);
            if (el) highlight(el);
            else revealTarget(target, nextTargetEl, onTab);
          }}
        >
          <Icon name="arrow-right" size={16} />
          <span className="sr-only">Next step: </span>
          <span className="next-step-label">{label}</span>
          {say.length > 0 && (
            <span className="next-step-say" data-next-say={say.join('|')}>
              <Icon name="mic" size={14} />
              {sayLabel && <span className="next-step-say-label">{sayLabel}</span>}
              {say.map((s, i) => (
                <q key={s} lang="en" translate="no">
                  {i > 0 && ' '}
                  {s}
                </q>
              ))}
            </span>
          )}
        </button>
      )}
    </div>
  );
}
