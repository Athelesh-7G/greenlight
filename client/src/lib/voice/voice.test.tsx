// @vitest-environment jsdom
// Lane A (DEC-203): (1) a voice accept presses the real control inside runAsVoice, so the handler reads source 'stt';
// dismiss is prepare-only: focused and pulsed, never clicked. (2) The Heard -> Doing toast waits 1.5 s and Cancel
// stops it.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { planFor, WAIT_MS, type Lexicon } from './dispatch.ts';
import { getVoiceSource } from './source.ts';
import { VoiceToast } from './VoiceToast.tsx';

const lex: Lexicon = {
  items: [{ key: 'horn', label_en: 'Horn', label_ta: 'ஹாரன்', label_hi: 'हॉर्न', names: ['horn'] }],
  findings: [{ finding_id: 'f1', key: 'horn' }],
  case_items: [],
};

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('voice dispatch (DEC-203)', () => {
  it("a voice accept sends source 'stt'; dismiss is prepare-only and never clicked", async () => {
    document.body.innerHTML = `<ul><li data-finding="f1"><button data-action="accept-finding">Accept</button><button data-action="dismiss-finding">Dismiss</button></li></ul>`;
    const accept = document.querySelector<HTMLElement>('[data-action="accept-finding"]')!;
    const dismiss = document.querySelector<HTMLElement>('[data-action="dismiss-finding"]')!;
    const sources: Array<'stt' | undefined> = [];
    accept.addEventListener('click', () => sources.push(getVoiceSource()));
    const dismissClick = vi.fn();
    dismiss.addEventListener('click', dismissClick);

    const plan = planFor({ command: 'accept', args: { key: 'horn' } }, 'mechanic', lex, '/garage/case/c1');
    expect(plan).toMatchObject({ kind: 'act', label: 'Accept: Horn', wait: true });
    if (plan.kind !== 'act') return;
    for (const s of plan.prep) await s();
    await plan.commit?.();
    expect(sources).toEqual(['stt']);
    expect(getVoiceSource()).toBeUndefined();
    // a tap is not voice
    accept.click();
    expect(sources).toEqual(['stt', undefined]);

    const d = planFor({ command: 'dismiss', args: { key: 'horn' } }, 'mechanic', lex, '/garage/case/c1');
    expect(d).toMatchObject({ kind: 'act', wait: false });
    if (d.kind !== 'act') return;
    await d.commit?.();
    expect(dismissClick).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(dismiss);
    expect(dismiss.classList.contains('voice-pulse')).toBe(true);
  });

  it('refusals press nothing', () => {
    document.body.innerHTML = `<button data-action="send">Send</button><button data-action="confirm">Confirm</button>`;
    const clicks = vi.fn();
    document.querySelectorAll('button').forEach((b) => b.addEventListener('click', clicks));
    expect(planFor({ command: 'refuse_send', args: {} }, 'mechanic', lex, '/garage/case/c1')).toEqual({ kind: 'refuse', message: 'Sending to the customer is a tap.' });
    expect(planFor({ command: 'refuse_confirm', args: {} }, 'customer', lex, '/c')).toEqual({ kind: 'refuse', message: 'To approve, tap the green button.' });
    expect(clicks).not.toHaveBeenCalled();
  });
});

describe('Heard -> Doing toast (DEC-203)', () => {
  const doing = { kind: 'doing' as const, label: 'Accept: Horn', wait: true };

  it('waits 1.5 s, then runs; Cancel stops it', () => {
    vi.useFakeTimers();
    const onElapsed = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(<VoiceToast heard="horn சேர்" lang="ta" result={doing} onCancel={onCancel} onElapsed={onElapsed} onClose={() => undefined} />);
    expect(screen.getByText('Heard:')).toBeTruthy();
    expect(screen.getByText(/Accept: Horn/)).toBeTruthy();
    act(() => void vi.advanceTimersByTime(WAIT_MS - 1));
    expect(onElapsed).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(onElapsed).toHaveBeenCalledTimes(1);

    // a second command, cancelled by a tap before its countdown ends
    onElapsed.mockClear();
    rerender(<VoiceToast heard="பிரேக் சேர்" lang="ta" result={{ ...doing, label: 'Accept: Brake' }} onCancel={onCancel} onElapsed={onElapsed} onClose={() => undefined} />);
    act(() => void vi.advanceTimersByTime(700));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    rerender(<VoiceToast heard="பிரேக் சேர்" lang="ta" result={{ kind: 'cancelled', label: 'Accept: Brake' }} onCancel={onCancel} onElapsed={onElapsed} onClose={() => undefined} />);
    act(() => void vi.advanceTimersByTime(WAIT_MS * 2));
    expect(onElapsed).not.toHaveBeenCalled();
    expect(screen.getByText('Cancelled: Accept: Brake')).toBeTruthy();
  });

  it('a paused countdown (the command mic listening for "cancel") does not run', () => {
    vi.useFakeTimers();
    const onElapsed = vi.fn();
    render(<VoiceToast heard="x" lang="hi" result={doing} paused onCancel={() => undefined} onElapsed={onElapsed} onClose={() => undefined} />);
    act(() => void vi.advanceTimersByTime(WAIT_MS * 3));
    expect(onElapsed).not.toHaveBeenCalled();
  });
});

describe('command auto-stop and level hints (A4)', () => {
  it('stops after 700 ms below 0.04 once speech was seen; hints quiet and noisy', async () => {
    const { AUDIO, levelTracker } = await import('../recorder.ts');
    const t = levelTracker(0);
    expect(t(0.01, 100).stop).toBe(false); // silence before speech never stops
    expect(t(0.3, 800)).toEqual({ hint: null, stop: false });
    expect(t(0.01, 800 + AUDIO.silenceMs - 1).stop).toBe(false);
    expect(t(0.01, 800 + AUDIO.silenceMs).stop).toBe(true);
    const quiet = levelTracker(0);
    expect(quiet(0.01, AUDIO.quietMs).hint).toBe('quiet');
    const noisy = levelTracker(0);
    noisy(0.3, 100);
    expect(noisy(0.3, AUDIO.floorMs + 1).hint).toBe('noisy');
  });
});
