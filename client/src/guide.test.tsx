// @vitest-environment jsdom
// guide-heroes-open: the Guide switch (DEC-400), the Guided-demo gate, reveal (DEC-402) and the first-run tour (DEC-403).
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guideAllowed, GuideToggle, hiddenTabOf, readGuideOn, resetGuideMemory, revealTarget, setGuideOn } from './ui/guide.tsx';
import { NextStepBar, nextTargetEl } from './ui/NextStepBar.tsx';
import { GuideTour, markTourDone, resetTour, tourDone, tourSteps } from './ui/tour.tsx';

const scrolled: Element[] = [];
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetGuideMemory();
  resetTour();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('DEC-400: Live only, never in the Guided demo', () => {
  it('no /sample route and no sample-mode case', () => {
    expect(guideAllowed('live', '/garage/case/c1')).toBe(true);
    expect(guideAllowed('live', '/c')).toBe(true);
    expect(guideAllowed(undefined, '/garage')).toBe(true);
    expect(guideAllowed('sample', '/garage/case/s-S1-abc')).toBe(false);
    for (const p of ['/sample', '/sample/', '/sample/run/s-S1-x', '/sample/garage/s-S1-x', '/sample/customer']) expect(guideAllowed('live', p)).toBe(false);
  });
  it('the bar renders nothing for a sample-mode case even with the Guide on', () => {
    const { container } = render(<NextStepBar side="garage" mode="sample" target="send" label="Send" say={[]} />);
    expect(container.querySelector('[data-next-step]')).toBeNull();
    const live = render(<NextStepBar side="garage" mode="live" target="send" label="Send" say={[]} />);
    expect(live.container.querySelector('[data-next-step="send"]')).toBeTruthy();
  });
});

describe('DEC-400: the Guide switch', () => {
  it('is a labelled switch, default on, remembered per browser; off hides the bar', async () => {
    const r = render(
      <>
        <GuideToggle />
        <NextStepBar side="customer" mode="live" target="confirm" label="Confirm" say={[]} />
      </>,
    );
    const sw = screen.getByRole('switch', { name: 'Guide' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(r.container.querySelector('[data-next-step]')).toBeTruthy();
    await act(async () => void fireEvent.click(sw));
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(r.container.querySelector('[data-next-step]')).toBeNull();
    expect(window.localStorage.getItem('gl-guide')).toBe('off');
    resetGuideMemory();
    expect(readGuideOn()).toBe(false);
  });
  it('keeps the choice in memory when storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readGuideOn()).toBe(true);
    setGuideOn(false);
    expect(readGuideOn()).toBe(false);
  });
});

describe('DEC-402: reveal', () => {
  it('scrolls a named control into view and makes it focusable, never clicking it', async () => {
    document.body.innerHTML = '<div><button data-action="send">Send</button><ul data-guide-target="choose-items"></ul></div>';
    const click = vi.fn();
    document.querySelector('button')!.addEventListener('click', click);
    render(<NextStepBar side="garage" mode="live" target="send" label="Send" say={[]} />);
    await waitFor(() => expect(scrolled).toContain(document.querySelector('[data-action="send"]')));
    expect(click).not.toHaveBeenCalled();
    revealTarget('choose-items', nextTargetEl);
    expect(document.querySelector('ul')!.getAttribute('tabindex')).toBe('-1');
  });
  it('a control in a hidden garage tab panel asks for that tab', () => {
    document.body.innerHTML = '<div data-panel="context" hidden><div data-panel="session" hidden><button data-action="create-link">Create</button></div></div>';
    const el = document.querySelector<HTMLElement>('[data-action="create-link"]')!;
    expect(hiddenTabOf(el)).toBe('session');
    const onTab = vi.fn();
    expect(revealTarget('create-link', nextTargetEl, onTab)).toBe(false);
    expect(onTab).toHaveBeenCalledWith('session');
  });
});

describe('DEC-403: the first-run tour', () => {
  const page = (display = true) => {
    document.body.innerHTML = `${display ? '<span data-display-toggle="customer"><button role="radio">A</button><button role="radio">B</button><button role="radio">C</button></span>' : ''}<section class="speak"><button data-guide-target="ask-mic">Speak</button></section><button data-voice="listen-toggle">Start listening</button>`;
  };
  it('three steps in order; the English-mechanic workspace drops step 1', () => {
    expect(tourSteps('customer', { display: true }).map((s) => s.id)).toEqual(['display', 'record', 'listen']);
    expect(tourSteps('garage', { display: false }).map((s) => s.id)).toEqual(['record', 'listen']);
    expect(tourSteps('garage', { display: true })[2]!.body).toBe('Hands-free: tap Start listening and run the workspace by voice.');
  });
  it('walks display -> speak -> listen with a cursor on step 1 only, then is done for the session', async () => {
    page();
    render(<GuideTour side="customer" mode="live" display />);
    const stepId = () => document.querySelector('[data-tour-step]')?.getAttribute('data-tour-step');
    await waitFor(() => expect(stepId()).toBe('display'));
    expect(document.querySelector('[data-tour-cursor="animated"]')).toBeTruthy();
    expect(document.querySelector('[data-display-toggle]')!.classList.contains('next-step-target')).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    await waitFor(() => expect(stepId()).toBe('record'));
    expect(document.querySelector('[data-tour-cursor]')).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    await waitFor(() => expect(stepId()).toBe('listen'));
    // DEC-407: the listen step blinks the button (no blue outline, no cursor).
    expect(document.querySelector('[data-voice="listen-toggle"]')!.classList.contains('tour-blink')).toBe(true);
    expect(document.querySelector('[data-voice="listen-toggle"]')!.classList.contains('next-step-target')).toBe(false);
    expect(document.querySelector('[data-tour-cursor]')).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Done' })));
    expect(document.querySelector('.tour-card')).toBeNull();
    expect(tourDone('customer')).toBe(true);
  });
  it('a static pointer under reduced motion; Escape dismisses', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    page();
    render(<GuideTour side="customer" mode="live" display />);
    await waitFor(() => expect(document.querySelector('[data-tour-cursor="static"]')).toBeTruthy());
    await act(async () => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(document.querySelector('.tour-card')).toBeNull();
  });
  it('never in the Guided demo, never with the Guide off, never twice in a session', async () => {
    page();
    const a = render(<GuideTour side="customer" mode="sample" display />);
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('.tour-card')).toBeNull();
    a.unmount();
    setGuideOn(false);
    const b = render(<GuideTour side="customer" mode="live" display />);
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('.tour-card')).toBeNull();
    b.unmount();
    setGuideOn(true);
    markTourDone('customer');
    render(<GuideTour side="customer" mode="live" display />);
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('.tour-card')).toBeNull();
  });
});
