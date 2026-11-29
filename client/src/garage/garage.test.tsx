// @vitest-environment jsdom
// B5 garage UI: the answer cannot be sent before a preview; a failed meaning check disables Send until a passing
// preview or the explicit override; "Translate again" is visible whenever a reason failed or warned.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MechanicItemView, MechanicQuestionView } from '../../../server/view-types.ts';
import { QuestionCard, ReasonBlock } from './GarageApp.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const q: MechanicQuestionView = { question_id: 'q1', at: '2026-11-29T10:00:00Z', original: 'ब्रेक अभी?', original_language: 'hi', translated: 'பிரேக் இப்பவே?', translation_status: 'ok', answers: [], provenance: [], gloss_en: null, gloss: null };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function mockFetch(responses: Array<(url: string, init?: RequestInit) => Response>) {
  const calls: Array<{ url: string; body: unknown }> = [];
  let i = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      return responses[Math.min(i++, responses.length - 1)]!(url, init);
    }),
  );
  return calls;
}

async function typeAndCheck(text: string) {
  fireEvent.click(screen.getByText('Type instead'));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /Check translation/ }));
}

describe('B5 answer preview gate (UI)', () => {
  it('a failed meaning check shows the reasons and disables Send until "I checked it, send anyway"; the override is sent', async () => {
    const calls = mockFetch([
      () => json({ ok: true, preview_id: 'p1', translated: 'आप brake पहले ही change कर सकते हैं।', back_translation: 'ஏற்கனவே', check: { ok: false, issues: [{ kind: 'inversion', detail: 'The Hindi says "पहले ही" ("already" or "done"), which you did not say.' }] } }),
      () => json({ ok: true, view: null }),
    ]);
    render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} />);
    await typeAndCheck('பிரேக்கை இப்பவே மாத்திடுங்க.');
    await waitFor(() => expect(screen.getByText('This translation may change the meaning')).toBeTruthy());
    expect(screen.getByText(/The Hindi says "पहले ही"/)).toBeTruthy();
    const send = screen.getByRole('button', { name: /Send answer to Deepak/ });
    expect(send).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: /Translate again/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Use simpler wording/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(send).toHaveProperty('disabled', false);
    fireEvent.click(send);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toMatchObject({ url: '/api/cases/c1/answers', body: { preview_id: 'p1', override: true, text: 'பிரேக்கை இப்பவே மாத்திடுங்க.' } });
  });

  it('a passing preview enables Send directly; "Change my words" returns to the text with the words kept', async () => {
    mockFetch([() => json({ ok: true, preview_id: 'p2', translated: 'अभी brake change कर दीजिए।', back_translation: 'இப்பவே', check: { ok: true, issues: [] } })]);
    render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} />);
    expect(screen.queryByRole('button', { name: /Send answer/ })).toBeNull(); // no Send before a preview
    await typeAndCheck('பிரேக் இப்பவே');
    await waitFor(() => expect(screen.getByRole('button', { name: /Send answer to Deepak/ })).toHaveProperty('disabled', false));
    expect(screen.getAllByText(/Tamil check/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Change my words' }));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('பிரேக் இப்பவே');
    expect(screen.queryByRole('button', { name: /Send answer/ })).toBeNull();
  });
});

const item = (reason: Partial<MechanicItemView['reason']>): MechanicItemView => ({
  item_id: 'i1',
  version: 1,
  key: 'horn',
  label_en: 'Horn',
  label_ta: 'ஹாரன்',
  label_customer: 'हॉर्न',
  qty: 1,
  unit_price_paise: 25000,
  price_paise: 25000,
  price_display: '₹250',
  price_source: 'rate_card',
  urgency: 'can_wait',
  urgency_source: 'transcript',
  urgency_phrase: null,
  state: 'SENT',
  source_phrase: 'horn work ஆகல',
  turn_id: null,
  reason: { source: 'horn work ஆகல', translated: null, status: 'failed', detail: 'no_response', category: 'no_response', http_status: null, message: 'Not translated: the translation service did not respond. Tap Translate again.', check: null, provenance: null, gloss_en: null, gloss: null, ...reason },
});

describe('B5 reason: plain failure message and Translate again (B4 fix)', () => {
  it('a failed reason shows the plain message (never "provider network") and an always-visible Translate again; preview then apply', async () => {
    const calls = mockFetch([() => json({ ok: true, preview_id: 'rp1', translated: 'Horn काम नहीं कर रहा, बाद में देखेंगे।', back_translation: 'Horn வேலை செய்யல, அப்புறம்.', check: { ok: true, issues: [] } }), () => json({ ok: true, view: null })]);
    render(<ReasonBlock caseId="c1" item={item({})} customer="Deepak" />);
    expect(screen.getByText(/the translation service did not respond/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/provider network/);
    fireEvent.click(screen.getByRole('button', { name: /Translate again/ }));
    await waitFor(() => expect(screen.getByText('Horn काम नहीं कर रहा, बाद में देखेंगे।')).toBeTruthy());
    expect(screen.getByText('Horn வேலை செய்யல, அப்புறம்.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Use this translation/ }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toMatchObject({ url: '/api/cases/c1/items/i1/reason/apply', body: { preview_id: 'rp1' } });
  });

  it('a translated reason whose Tamil check warns shows the warning and Translate again; a passing one does not', () => {
    const warn = render(<ReasonBlock caseId="c1" item={item({ status: 'ok', translated: 'Horn ख़राब है।', message: null, check: { status: 'ok', back: 'Horn கெட்டுப் போச்சு.', ok: false, issues: [{ kind: 'later_lost', detail: 'You said something can wait; the Hindi does not say "later".' }] } })} customer="Deepak" />);
    expect(screen.getByText(/This translation may change the meaning/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Translate again/ })).toBeTruthy();
    warn.unmount();
    render(<ReasonBlock caseId="c1" item={item({ status: 'ok', translated: 'Horn बाद में।', message: null, check: { status: 'ok', back: 'Horn அப்புறம்.', ok: true, issues: [] } })} customer="Deepak" />);
    expect(screen.queryByRole('button', { name: /Translate again/ })).toBeNull();
    expect(screen.getByText('Horn அப்புறம்.')).toBeTruthy();
  });
});
