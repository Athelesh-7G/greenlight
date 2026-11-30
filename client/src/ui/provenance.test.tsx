// @vitest-environment jsdom
// B6: optional audio in Sample mode (text + note, browser voice only when the device has a Hindi voice) and chips.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Provenance } from '../../../src/engine/provenance.ts';
import { provenanceView } from '../../../src/render/provenance-label.ts';
import { ComputedChip, ProvChip, SampleAudioNote } from './Provenance.tsx';

function fakeSpeech(voices: Array<{ lang: string; name: string; localService?: boolean }>) {
  const speak = vi.fn();
  vi.stubGlobal('speechSynthesis', { getVoices: () => voices, addEventListener: () => {}, removeEventListener: () => {}, cancel: () => {}, speak });
  vi.stubGlobal('SpeechSynthesisUtterance', class {
    text: string;
    voice: unknown = null;
    lang = '';
    constructor(t: string) {
      this.text = t;
    }
  });
  return speak;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('B6 optional audio and provenance chips', () => {
  it('audio absent: Hindi text note, and a clearly labelled on-device voice button only if a Hindi voice exists', () => {
    const speak = fakeSpeech([{ lang: 'hi-IN', name: 'Lekha', localService: true }]);
    render(<SampleAudioNote text="ब्रेक पैड सेट, चार सौ पचास रुपये।" />);
    // B9: the explanation lives in "How the demo works", not as a repeated note under every item.
    expect(screen.queryByText(/Hindi voice from Sarvam plays/)).toBeNull();
    const b = screen.getByText("Hear it in this device's voice (not Sarvam)");
    b.click();
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('no Hindi voice on the device: the button is hidden (never a Sarvam call, never a fake)', () => {
    fakeSpeech([{ lang: 'en-US', name: 'Samantha' }]);
    render(<SampleAudioNote text="x" />);
    expect(screen.queryByText(/device's voice/)).toBeNull();
    expect(document.querySelector('[data-action="browser-voice"]')).toBeNull();
  });

  it('A2: a Hindi voice the device does not report as local is never offered', () => {
    fakeSpeech([{ lang: 'hi-IN', name: 'Google हिन्दी', localService: false }]);
    render(<SampleAudioNote text="x" />);
    expect(screen.queryByText(/device's voice/)).toBeNull();
    expect(document.querySelector('[data-action="browser-voice"]')).toBeNull();
  });

  it('chips: recorded vs live labels, exact-text-match, synthetic voice, and Computed by Greenlight', () => {
    const raw: Provenance = { stage: 'translation', source: 'recorded', provider: 'sarvam', model: 'mayura:v1', mode: 'code-mixed', captured_at: '2026-11-29T06:00:00.000Z', scenario_id: 'S1', step_id: 'reasons', match: 'exact-text-match', voice: null };
    const rec = provenanceView(raw);
    const { container } = render(
      <>
        <ProvChip p={rec} />
        <ProvChip p={provenanceView({ ...raw, source: 'live', captured_at: null, match: null })} />
        <ProvChip p={provenanceView({ ...raw, stage: 'stt', model: 'saaras:v4', match: 'scenario-step', voice: 'synthetic_customer' })} />
        <ComputedChip />
      </>,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('Recorded from Sarvam · Mayura v1');
    expect(text).toContain('Matches a recorded result');
    expect(text).toContain('Matches a recorded result (recorded from Sarvam); not a new translation.');
    expect(text).toContain('Live · Mayura v1');
    expect(text).toContain('Recorded from Sarvam · Saaras v4');
    expect(text).toContain('Synthetic customer voice');
    expect(text).toContain('Recorded result, not a live request.');
    expect(text).toContain('Computed by Greenlight');
  });
});
