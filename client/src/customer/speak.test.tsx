// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_RECORD_MS, pickMime } from '../lib/recorder.ts';
import { SpeakPanel } from './CustomerApp.tsx';
import { DisplayProvider } from '../ui/bilingual.tsx';

class FakeRecorder {
  static isTypeSupported = (t: string) => t === 'audio/mp4;codecs=mp4a.40.2';
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/mp4';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['abc'], { type: 'audio/mp4' }) });
    this.onstop?.();
  }
}

function installMedia(getUserMedia: () => Promise<MediaStream>) {
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  Object.defineProperty(window, 'MediaRecorder', { configurable: true, writable: true, value: FakeRecorder });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
}
const stream = () => ({ getTracks: () => [{ stop: vi.fn() }] }) as unknown as MediaStream;

beforeEach(() => {
  vi.restoreAllMocks();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('record controls (FR-C4, B3 E)', () => {
  it('negotiates the first supported MIME type', () => {
    expect(pickMime((t) => t === 'audio/webm')).toBe('audio/webm');
    expect(pickMime(() => true)).toBe('audio/mp4;codecs=mp4a.40.2');
    expect(pickMime((t) => t.startsWith('audio/webm') || t === 'audio/mp4')).toBe('audio/webm;codecs=opus');
    expect(pickMime(() => false)).toBeNull();
  });

  it('hard-stops at 25 s, uploads with X-Command-Id and X-Duration-Ms, and says it stopped', async () => {
    vi.useFakeTimers();
    installMedia(async () => stream());
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ transcript: 'मेरे पास सात सौ रुपये हैं', intent: { kind: 'budget', amount_paise: 70000, amount_display: '₹700' } }), { status: 200 }));
    render(
      <DisplayProvider side="customer" pref="en">
        <SpeakPanel locale="en" onBudget={vi.fn()} onSelection={vi.fn()} />
      </DisplayProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Speak/ }));
    });
    expect(screen.getByRole('button', { name: /Stop · 0:00 \/ 0:25/ })).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(MAX_RECORD_MS + 10);
    });
    vi.useRealTimers();
    await screen.findByText('What I heard');
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('/api/me/turns/audio');
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers['X-Command-Id']).toMatch(/.{8,}/);
    expect(Number(headers['X-Duration-Ms'])).toBeLessThanOrEqual(MAX_RECORD_MS);
    expect(screen.getByText('Stopped at 25 seconds.')).toBeTruthy();
  });

  it('a denied microphone shows a plain message and the typed path stays available', async () => {
    installMedia(async () => {
      throw new DOMException('denied', 'NotAllowedError');
    });
    render(
      <DisplayProvider side="customer" pref="en">
        <SpeakPanel locale="en" onBudget={vi.fn()} onSelection={vi.fn()} />
      </DisplayProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Speak/ }));
    });
    expect(screen.getByText('Microphone permission was denied. Allow it in settings, or type instead.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Type instead' })).toBeTruthy();
  });

  it('an unsupported browser says so', async () => {
    installMedia(async () => stream());
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, writable: true, value: undefined });
    render(
      <DisplayProvider side="customer" pref="en">
        <SpeakPanel locale="en" onBudget={vi.fn()} onSelection={vi.fn()} />
      </DisplayProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Speak/ }));
    });
    expect(screen.getByText('This browser cannot record. Please type instead.')).toBeTruthy();
  });
});

describe('"What I heard" review (FR-C4, FR-C8, GL-2)', () => {
  async function typeAndRead(text: string, intent: unknown) {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ intent }), { status: 200 }));
    const onBudget = vi.fn().mockResolvedValue(undefined);
    const onSelection = vi.fn();
    render(
      <DisplayProvider side="customer" pref="en">
        <SpeakPanel locale="en" onBudget={onBudget} onSelection={onSelection} />
      </DisplayProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Type instead' }));
    fireEvent.change(screen.getByPlaceholderText('Your question or message'), { target: { value: text } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    });
    return { fetchSpy, onBudget, onSelection };
  }

  it('a question is sent only when the customer taps "Send question"', async () => {
    const { fetchSpy } = await typeAndRead('ब्रेक ज़रूरी है क्या?', { kind: 'question' });
    expect(await screen.findByRole('button', { name: 'Send question' })).toBeTruthy();
    expect(fetchSpy.mock.calls.map((c) => c[0])).toEqual(['/api/me/understand']);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send question' }));
    });
    expect(fetchSpy.mock.calls.map((c) => c[0])).toContain('/api/me/questions');
  });

  it('a budget intent offers "Set budget ₹700" and does nothing until tapped', async () => {
    const { onBudget } = await typeAndRead('सात सौ रुपये', { kind: 'budget', amount_paise: 70000, amount_display: '₹700' });
    const btn = await screen.findByRole('button', { name: 'Set budget ₹700' });
    expect(onBudget).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(onBudget).toHaveBeenCalledWith(70000);
  });

  it('a selection intent offers "Review these…" and passes the ids only on tap', async () => {
    const { onSelection } = await typeAndRead('ब्रेक और चेन कर दो, हॉर्न बाद में', {
      kind: 'selection',
      item_ids: ['b', 'c'],
      deferred_item_ids: ['h'],
      labels: ['ब्रेक पैड सेट', 'चेन सेट'],
      labels_en: ['Brake pad set', 'Chain set'],
      deferred_labels: ['हॉर्न'],
      deferred_labels_en: ['Horn'],
    });
    const btn = await screen.findByRole('button', { name: 'Review these: Brake pad set + Chain set, Horn later' });
    expect(onSelection).not.toHaveBeenCalled();
    fireEvent.click(btn);
    expect(onSelection).toHaveBeenCalledWith(['b', 'c'], ['h']);
  });

  it('GL-2: "हाँ" / "ठीक है" only shows "tap the green button"; there is nothing to confirm here', async () => {
    const { fetchSpy } = await typeAndRead('हाँ ठीक है', { kind: 'confirm_like' });
    expect(await screen.findByText('To confirm, tap the green button. Speaking does not confirm anything.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Confirm/ })).toBeNull();
    expect(fetchSpy.mock.calls.every((c) => c[0] === '/api/me/understand')).toBe(true);
  });
});
