// @vitest-environment jsdom
// B7 Task 2: bilingual components. Correct lang attributes, the gloss label and provenance, pending/failed/retry, the
// three display preferences, and no network call when the preference changes (it never reaches the server).
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GlossView } from '../../../server/view-types.ts';
import { BiInline, BiSummary, BiText, DisplayProvider, DisplayToggle, GlossBlock, readDisplay, useDisplayPref, type DisplayPref } from './bilingual.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const OK: GlossView = { status: 'ok', text: 'The horn is not working; we will look at it later.', provenance: { source: 'live', label: 'Live · Mayura v1', match_label: null, voice_label: null, voice: null, takes: null, model: 'mayura:v1', mode: 'code-mixed', captured_at: null, scenario_id: null, step_id: null, stage: 'translation' }, message: null, hash: 'a'.repeat(32), check_ok: true };

function Harness({ gloss, start = 'both' as DisplayPref }: { gloss: GlossView | null; start?: DisplayPref }) {
  const [pref, setPref] = useState<DisplayPref>(start);
  return (
    <DisplayProvider side="customer" pref={pref}>
      <DisplayToggle side="customer" pref={pref} onChange={setPref} />
      <GlossBlock text="हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।" lang="hi" gloss={gloss} retryUrl="/api/me/gloss/retry" />
      <BiText native="कुल" en="Total" />
      <button type="button">
        <BiInline native="काम चुनिए" en="Choose work" />
      </button>
      <BiSummary rows={[{ key: 'h', native: 'हॉर्न', en: 'Horn', amount: '₹250' }]} total={{ native: 'कुल', en: 'Total', amount: '₹250' }} />
    </DisplayProvider>
  );
}

describe('B7 bilingual components', () => {
  it('both (default): Hindi primary with lang="hi", English beneath with lang="en", labelled "English gloss · Machine-translated" with its provenance', () => {
    render(<Harness gloss={OK} />);
    expect(screen.getByText('हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।').getAttribute('lang')).toBe('hi');
    expect(screen.getByText(OK.text!).getAttribute('lang')).toBe('en');
    expect(screen.getByText(/English gloss · Machine-translated/)).toBeTruthy();
    expect(screen.getByText('Live · Mayura v1')).toBeTruthy();
    expect(screen.getAllByText('Total')[0]!.getAttribute('lang')).toBe('en');
    expect(screen.getAllByText('कुल')[0]!.getAttribute('lang')).toBe('hi');
  });

  it('हिंदी only hides every English line; English shows the gloss first; changing it calls nothing', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<Harness gloss={OK} />);
    fireEvent.click(screen.getByRole('radio', { name: 'हिंदी' }));
    expect(screen.queryByText(OK.text!)).toBeNull();
    expect(screen.queryByText('Total')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'English' }));
    expect(screen.getByText(OK.text!)).toBeTruthy();
    expect(screen.queryByText('हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।')).toBeNull();
    expect(screen.getByText('Choose work').getAttribute('lang')).toBe('en');
    fireEvent.click(screen.getByRole('radio', { name: /\+ English/ }));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('gl_display_customer')).toBeNull(); // the harness manages state itself
  });

  it('pending shows a quiet line; failed shows "unavailable" with a Retry that posts only the gloss hash', async () => {
    const { rerender } = render(<Harness gloss={{ ...OK, status: 'pending', text: null }} />);
    expect(screen.getByText(/English gloss…/)).toBeTruthy();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
    rerender(<Harness gloss={{ ...OK, status: 'failed', text: null, message: 'English gloss unavailable.' }} />);
    expect(screen.getByText('English gloss unavailable.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('/api/me/gloss/retry');
    expect(JSON.parse(String(init!.body))).toEqual({ hash: 'a'.repeat(32) });
  });

  it('Phase 4 D5: the caveat is in the (i) popup, never in the flow; a flagged gloss adds only a muted "May not match"', () => {
    const { container, rerender } = render(<Harness gloss={OK} />);
    const caveat = () => [...container.querySelectorAll('details .infotip-body, details dl')].map((n) => n.textContent ?? '').join(' ');
    expect(caveat()).toContain('may not match the original. Rely on the original text.');
    expect(container.querySelector('.gloss-warn')).toBeNull();
    rerender(<Harness gloss={{ ...OK, check_ok: false }} />);
    expect(container.querySelector('.gloss-warn')!.textContent).toBe('May not match');
    // outside the popup no sentence-long caveat
    const flow = [...container.querySelectorAll('.gloss-en > :not(.gloss-label)')].map((n) => n.textContent).join(' ');
    expect(flow).not.toMatch(/Rely on the original/);
  });
});

describe('B10 Phase 2: English is the default display; the originals are one tap away', () => {
  function Live({ side }: { side: 'customer' | 'mechanic' }) {
    const [pref, setPref] = useDisplayPref(side);
    return (
      <DisplayProvider side={side} pref={pref}>
        <DisplayToggle side={side} pref={pref} onChange={setPref} />
        <span data-testid="pref">{pref}</span>
      </DisplayProvider>
    );
  }
  it('with nothing stored both sides start in English and show the hint; a change stores it and hides the hint', () => {
    expect(readDisplay('customer')).toBe('en');
    expect(readDisplay('mechanic')).toBe('en');
    render(<Live side="mechanic" />);
    expect(screen.getByTestId('pref').textContent).toBe('en');
    expect(screen.getByText('Tamil and Hindi originals are one tap away')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /தமிழ் \+/ }));
    expect(screen.getByTestId('pref').textContent).toBe('both');
    expect(window.localStorage.getItem('gl_display_mechanic')).toBe('both');
    expect(screen.queryByText('Tamil and Hindi originals are one tap away')).toBeNull();
  });
  it('a stored choice wins and shows no hint; the hint can be dismissed for good', () => {
    window.localStorage.setItem('gl_display_customer', 'both');
    const { unmount } = render(<Live side="customer" />);
    expect(screen.getByTestId('pref').textContent).toBe('both');
    expect(screen.queryByText('Tamil and Hindi originals are one tap away')).toBeNull();
    unmount();
    window.localStorage.clear();
    render(<Live side="customer" />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss the hint' }));
    expect(screen.queryByText('Tamil and Hindi originals are one tap away')).toBeNull();
    expect(window.localStorage.getItem('gl_display_hint_dismissed')).toBe('yes');
    expect(screen.getByTestId('pref').textContent).toBe('en');
  });
});
