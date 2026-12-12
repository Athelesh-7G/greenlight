// @vitest-environment jsdom
// B5 garage UI: the answer cannot be sent before a preview; a failed meaning check disables Send until a passing
// preview or the explicit override; "Translate again" is visible whenever a reason failed or warned.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MechanicItemView, MechanicQuestionView } from '../../../server/view-types.ts';
import { ItemCard, LinkBaseStatus, QuestionCard, ReasonBlock, TamilComposer } from './GarageApp.tsx';
import { G } from './strings.ts';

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

describe('Phase 2 A3: honest pass wording, bilingual risk lines, neutral notice (UI)', () => {
  it('a pass says the check cannot catch everything, in English and Tamil (no "no meaning problem")', async () => {
    mockFetch([() => json({ ok: true, preview_id: 'p3', translated: 'अभी brake change कर दीजिए।', back_translation: 'இப்பவே', check: { ok: true, issues: [] } })]);
    const { container } = render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} />);
    await typeAndCheck('பிரேக் இப்பவே');
    await waitFor(() => expect(container.querySelector('[data-gate="pass"]')).toBeTruthy());
    const pass = container.querySelector('[data-gate="pass"]')!.textContent!;
    expect(pass).toContain('Automatic check found no known risky pattern. It cannot catch everything. Read the Tamil read-back before you send.');
    expect(container.textContent).not.toMatch(/No meaning problem/);
    // the Tamil half (shown in the தமிழ் and தமிழ் + English displays) says the same
    expect(G.gatePass.ta).toContain('அது எல்லாவற்றையும் கண்டுபிடிக்காது');
    expect(G.gatePass.ta).not.toContain('பொருள் சிக்கல் இல்லை');
  });

  it('a sensitive-wording warning is shown in Tamil and English and still needs the override', async () => {
    mockFetch([() => json({ ok: true, preview_id: 'p4', translated: 'हाँ, आज ही। सागरदे बटर', back_translation: 'ippu valdradu better sagaradu better', check: { ok: false, issues: [{ kind: 'sensitive_added', detail: 'The translation contains sensitive wording that is not in what you said.' }, { kind: 'script_leak', detail: 'The translation contains romanised Tamil words you did not say.' }] } })]);
    const { container } = render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} />);
    await typeAndCheck('ஆமாங்க, இன்னைக்கே மாத்தணும்');
    await waitFor(() => expect(container.querySelector('[data-issue="sensitive_added"]')).toBeTruthy());
    expect(G.riskSensitiveAdded.ta).toContain('நீங்கள் சொல்லாத உணர்ச்சிகரமான சொற்கள்');
    expect(container.querySelector('[data-issue="sensitive_added"]')!.textContent).toContain('The translation contains sensitive wording that is not in what you said.');
    expect(screen.getByRole('button', { name: /Send answer to Deepak/ })).toHaveProperty('disabled', true);
  });

  it('sensitive wording he said himself shows a neutral notice and Send stays enabled', async () => {
    mockFetch([() => json({ ok: true, preview_id: 'p5', translated: 'मौत', back_translation: 'சாவு', check: { ok: true, issues: [], notices: [{ kind: 'sensitive_as_said', detail: 'x', concepts: ['death'] }] } })]);
    const { container } = render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} />);
    await typeAndCheck('சாகற மாதிரி');
    await waitFor(() => expect(container.querySelector('[data-gate-notice="sensitive_as_said"]')).toBeTruthy());
    expect(container.querySelector('[data-gate-notice]')!.textContent).toContain('The customer will see it as you said it.');
    expect(screen.getByRole('button', { name: /Send answer to Deepak/ })).toHaveProperty('disabled', false);
  });

  it('GL_SECOND_TRANSLATOR: the "Cross-check" notice names the anchor, is warn-only, and Send stays enabled (no override)', async () => {
    const detail = 'A second translation differs on: amount or number (450 vs 540)';
    mockFetch([() => json({ ok: true, preview_id: 'p6', translated: 'हॉर्न 450 रुपये', back_translation: 'ஹாரன் 450 ரூபாய்', check: { ok: true, issues: [], notices: [{ kind: 'anchor_cross_check', detail }] } })]);
    const { container } = render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} />);
    await typeAndCheck('ஹாரன் 450 ரூபாய்');
    await waitFor(() => expect(container.querySelector('[data-gate-notice="anchor_cross_check"]')).toBeTruthy());
    const note = container.querySelector('[data-gate-notice="anchor_cross_check"]')!;
    expect(note.textContent).toContain('Cross-check');
    expect(note.textContent).toContain(detail);
    expect(container.querySelector('[data-gate-notice="sensitive_as_said"]')).toBeNull();
    expect(container.querySelector('[data-gate="pass"]')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('button', { name: /Send answer to Deepak/ })).toHaveProperty('disabled', false);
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
  card_unit_price_paise: 25000,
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

describe('finale Phase 1 (bugs 1, 2): speech upload messages, Retry and Cancel in the Tamil composer', () => {
  const clip = { clip_id: 'a1', recorded: true, audio_available: true, voice: 'maintainer' as const, duration_ms: 3840, mime: 'audio/mp4' };
  const audio = () => new Response(new Blob([new Uint8Array([1, 2])], { type: 'audio/mp4' }), { status: 200 });
  const uploads = () => (fetch as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls.filter(([u]) => u.includes('/turns/audio'));

  it('a rejected key shows the key message and NO Retry; a busy provider shows Retry that resends the same command id', async () => {
    const replies = [() => json({ code: 'PROVIDER_AUTH', category: 'key_rejected', message: 'x' }, 503), () => json({ code: 'PROVIDER_ERROR', category: 'unavailable', message: 'x' }, 503), () => json({ ok: true, transcript: 'பிரேக் உடனே' })];
    let n = 0;
    vi.stubGlobal('fetch', vi.fn(async (u: string) => (u.includes('/turns/audio') ? replies[n++]!() : audio())));
    render(<QuestionCard caseId="c1" q={q} onError={() => {}} sample={{ clip, texts: [] }} />);
    fireEvent.click(screen.getByRole('button', { name: /voice reply/ }));
    await screen.findByText(/did not accept the API key/);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /voice reply/ }));
    await screen.findByText(/busy or not responding/);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByDisplayValue('பிரேக் உடனே');
    const ids = uploads().map(([, init]) => (init.headers as Record<string, string>)['X-Command-Id']);
    expect(ids).toHaveLength(3);
    expect(ids[2]).toBe(ids[1]); // Retry reuses the id: the server can return a result it already has, at no cost
    expect(ids[1]).not.toBe(ids[0]);
  });

  it('Cancel while listening stops waiting, says no transcript was added (never that a provider call was cancelled), and a late transcript is never shown', async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn((u: string) => (u.includes('/turns/audio') ? new Promise<Response>((r) => (answer = r)) : Promise.resolve(audio()))));
    render(<QuestionCard caseId="c1" q={q} onError={() => {}} sample={{ clip, texts: [] }} />);
    fireEvent.click(screen.getByRole('button', { name: /voice reply/ }));
    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    expect(screen.getByText('Listening to the recording…')).toBeTruthy();
    fireEvent.click(cancel);
    await screen.findByText('Stopped waiting. No transcript was added to this case. Record again, or type instead.');
    answer(json({ ok: true, transcript: 'தாமதமான பதில்' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByDisplayValue('தாமதமான பதில்')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/cancel+ed|Nothing was used/i);
  });

  it('Phase 1.1: an account that cannot be used shows the plain account message, with no credit, balance or money words', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u: string) => (u.includes('/turns/audio') ? json({ code: 'PROVIDER_BALANCE', category: 'no_credits', message: 'x' }, 503) : audio())));
    render(<QuestionCard caseId="c1" q={q} onError={() => {}} sample={{ clip, texts: [] }} />);
    fireEvent.click(screen.getByRole('button', { name: /voice reply/ }));
    await screen.findByText('The speech service cannot process requests from this account right now. Type instead, or use the Guided demo.');
    expect(document.body.textContent).not.toMatch(/credit|balance|quota|billing|rupee|paise|₹/i);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});

describe('finale Phase 1 (fix 6): unsent drafts survive a refresh, with no provider call to restore', () => {
  afterEach(() => sessionStorage.clear());
  it('a typed answer is restored into the composer with a note; nothing is fetched to restore it', async () => {
    const { saveDraft } = await import('../lib/drafts.ts');
    saveDraft('garage', 'c1', 'answer:q1', { text: 'பிரேக் உடனே மாத்தணும்', original: null, draft_id: null });
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const { container } = render(<QuestionCard caseId="c1" q={q} onError={() => {}} persist />);
    expect(screen.getByDisplayValue('பிரேக் உடனே மாத்தணும்')).toBeTruthy();
    expect(container.querySelector('[data-draft-restored="answer"]')).not.toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it('a restored preview sends with the SAME command id it was first sent with, then is cleared', async () => {
    const { loadDraft, saveDraft } = await import('../lib/drafts.ts');
    saveDraft('garage', 'c1', 'preview:q1', { text: 'பிரேக் உடனே', draft_id: null, send_cmd: 'cmd-first-attempt', preview: { preview_id: 'p1', translated: 'ब्रेक अभी बदलिए।', back: 'பிரேக் இப்பவே', check: { ok: true, issues: [] } } });
    const calls = mockFetch([() => json({ ok: true, duplicate: true, view: null })]);
    render(<QuestionCard caseId="c1" q={q} onError={() => {}} persist />);
    expect(screen.getByText('ब्रेक अभी बदलिए।')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Send answer/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body).toMatchObject({ command_id: 'cmd-first-attempt', preview_id: 'p1' });
    await waitFor(() => expect(loadDraft('garage', 'c1', 'preview:q1')).toBeNull());
  });

  it('persistence off (Guided demo cases): nothing is read or written', async () => {
    const { saveDraft } = await import('../lib/drafts.ts');
    saveDraft('garage', 'c1', 'answer:q1', { text: 'restored?', original: null, draft_id: null });
    render(<QuestionCard caseId="c1" q={q} onError={() => {}} />);
    expect(screen.queryByDisplayValue('restored?')).toBeNull();
  });
});

describe('finale Phase 1 (fix 7): recorded clip button (GL_LIVE_CLIP)', () => {
  it('flag off: no recorded-clip button; flag on: it gives a labelled draft and submits nothing by itself', async () => {
    const onUse = vi.fn(async () => true);
    const { unmount } = render(<TamilComposer caseId="c1" purpose="findings" onUse={onUse} useLabel="useTranscript" />);
    expect(screen.queryByRole('button', { name: /recorded clip/i })).toBeNull();
    unmount();
    const calls = mockFetch([() => json({ ok: true, draft_id: 'd1', transcript: 'செயின் லூசா இருக்கு', stt: null, provenance: [], input: 'recorded_clip' })]);
    render(<TamilComposer caseId="c1" purpose="findings" onUse={onUse} useLabel="useTranscript" liveClip />);
    // The microphone stays available next to the clip button.
    const mic = screen.getAllByRole('button').filter((b) => b.closest('[data-mic]') || /speak|record/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''));
    expect(mic.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Send the recorded clip/ }));
    await screen.findByDisplayValue('செயின் லூசா இருக்கு');
    expect(screen.getByText(/Input: the recorded clip/)).toBeTruthy();
    expect(calls.map((c) => c.url)).toEqual(['/api/cases/c1/live-clip']);
    expect(onUse).not.toHaveBeenCalled();
  });
});

describe('finale Phase 1 (fix 8) + batch E (E1): link address status only when the link would not open on a phone', () => {
  const base = { source: 'request' as const, public_url_ignored: null };
  it('localhost and plain http on a public address warn; https (tunnel or GL_PUBLIC_URL) and a private LAN show nothing, never the host', () => {
    const { container, rerender } = render(<LinkBaseStatus lb={{ ...base, base: 'http://localhost:3104', kind: 'loopback', secure: false, host: 'localhost:3104' }} />);
    expect(container.textContent).toMatch(/phone cannot open the link/);
    expect(container.querySelector('[role="alert"] svg')).toBeTruthy();
    rerender(<LinkBaseStatus lb={{ ...base, base: 'http://203.0.113.9:3104', kind: 'public_http', secure: false, host: '203.0.113.9:3104' }} />);
    expect(container.textContent).toMatch(/Plain http on a public address/);
    rerender(<LinkBaseStatus lb={{ ...base, base: 'https://abc.trycloudflare.com', kind: 'https', secure: true, host: 'abc.trycloudflare.com' }} />);
    expect(container.innerHTML).toBe('');
    rerender(<LinkBaseStatus lb={{ base: 'https://abc.trycloudflare.com', source: 'GL_PUBLIC_URL', public_url_ignored: null, kind: 'https', secure: true, host: 'abc.trycloudflare.com' }} />);
    expect(container.innerHTML).toBe('');
    rerender(<LinkBaseStatus lb={{ ...base, base: 'http://172.20.10.2:3104', kind: 'private_lan', secure: false, host: '172.20.10.2:3104' }} />);
    expect(container.innerHTML).toBe('');
    rerender(<LinkBaseStatus lb={{ ...base, base: 'http://localhost:3104', kind: 'loopback', secure: false, host: 'localhost:3104', public_url_ignored: 'must not contain ? or #' }} />);
    expect(container.textContent).toMatch(/GL_PUBLIC_URL was ignored \(must not contain \? or #\)/);
  });
});

// Finale Phase 4 D1: the 7 Dec re-test. After "Check translation" the composer unmounts (the preview replaces it), so
// its own "clear my draft" never ran and the answer:<qid> slot kept the sent words; a reload (or the composer coming
// back after Send) restored them, and a second Check + Send wrote a second ANSWER_SENT. Every gate state is covered.
describe('finale Phase 4 D1: a sent answer leaves no draft behind (every gate state, override path, duplicate)', () => {
  afterEach(() => sessionStorage.clear());
  const words = 'ஆ இல்லை இல்லை okay தான் ஒன்னும் இல்ல but battery செத்துருச்சு அவ்வளவுதான்.';
  const hindi = 'नहीं, नहीं, कोई बात नहीं, कुछ नहीं। लेकिन battery dead है, बस।';
  const cases: Array<{ name: string; check: { ok: boolean; issues: Array<{ kind: string; detail: string }>; notices?: Array<{ kind: string; detail: string; concepts: string[] }> } }> = [
    { name: 'clean answer', check: { ok: true, issues: [] } },
    { name: 'original meaning-gate warning', check: { ok: false, issues: [{ kind: 'inversion', detail: 'The Hindi says "पहले ही".' }] } },
    { name: 'added-content warning', check: { ok: false, issues: [{ kind: 'added_content', detail: 'The Hindi is much longer than what you said.' }] } },
    { name: 'sensitive-wording strong warning', check: { ok: false, issues: [{ kind: 'sensitive_added', detail: 'The translation contains sensitive wording that is not in what you said.' }] } },
    { name: 'script-leak warning', check: { ok: false, issues: [{ kind: 'script_leak', detail: 'The translation contains Tamil script.' }] } },
    { name: 'neutral "as you said" notice', check: { ok: true, issues: [], notices: [{ kind: 'sensitive_as_said', detail: 'x', concepts: ['death'] }] } },
  ];
  for (const c of cases)
    for (const duplicate of [false, true])
      it(`${c.name}${duplicate ? ' (server answers duplicate:true)' : ''}: Check, ${c.check.ok ? '' : 'tick send anyway, '}Send; both draft slots cleared; a reload restores nothing`, async () => {
        const { loadDraft } = await import('../lib/drafts.ts');
        const calls = mockFetch([
          () => json({ ok: true, preview_id: 'p-d1', translated: hindi, back_translation: 'இல்லை, இல்லை', check: c.check }),
          () => json({ ok: true, ...(duplicate ? { duplicate: true } : {}), view: null }),
        ]);
        const first = render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} persist />);
        await typeAndCheck(words);
        await waitFor(() => expect(screen.getByText(hindi)).toBeTruthy());
        // the typed words now live in the preview slot only
        expect(loadDraft('garage', 'c1', 'answer:q1')).toBeNull();
        const send = screen.getByRole('button', { name: /Send answer to Deepak/ });
        if (!c.check.ok) {
          expect(send).toHaveProperty('disabled', true);
          fireEvent.click(screen.getByRole('checkbox'));
        }
        expect(send).toHaveProperty('disabled', false);
        fireEvent.click(send);
        await waitFor(() => expect(calls).toHaveLength(2));
        expect(calls[1]).toMatchObject({ url: '/api/cases/c1/answers', body: { preview_id: 'p-d1', ...(c.check.ok ? {} : { override: true }) } });
        await waitFor(() => expect(screen.queryByText(hindi)).toBeNull());
        // the composer is back, EMPTY (no restored note, no old words)
        expect(first.container.querySelector('[data-draft-restored]')).toBeNull();
        expect(screen.queryByDisplayValue(words)).toBeNull();
        expect(loadDraft('garage', 'c1', 'answer:q1')).toBeNull();
        expect(loadDraft('garage', 'c1', 'preview:q1')).toBeNull();
        // reload: a fresh mount restores nothing and fetches nothing
        first.unmount();
        const f = vi.fn();
        vi.stubGlobal('fetch', f);
        const again = render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} persist />);
        expect(again.container.querySelector('[data-draft-restored]')).toBeNull();
        expect(screen.queryByDisplayValue(words)).toBeNull();
        expect(screen.queryByText(hindi)).toBeNull();
        expect(f).not.toHaveBeenCalled();
      });

  it('a reload DURING the send restores the preview with the same command id; the repeat gets duplicate:true and clears everything', async () => {
    const { loadDraft } = await import('../lib/drafts.ts');
    let release: (r: Response) => void = () => {};
    const bodies: unknown[] = [];
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_u: string, init?: RequestInit) => {
        bodies.push(init?.body ? JSON.parse(String(init.body)) : null);
        n += 1;
        if (n === 1) return json({ ok: true, preview_id: 'p-mid', translated: hindi, back_translation: 'இல்லை', check: { ok: false, issues: [{ kind: 'added_content', detail: 'longer' }] } });
        if (n === 2) return new Promise<Response>((r) => (release = r)); // the send hangs: the page reloads under it
        return json({ ok: true, duplicate: true, view: null });
      }),
    );
    const first = render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} persist />);
    await typeAndCheck(words);
    await waitFor(() => expect(screen.getByText(hindi)).toBeTruthy());
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Send answer to Deepak/ }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    const cmd = (bodies[1] as { command_id: string }).command_id;
    first.unmount(); // the reload
    expect(loadDraft('garage', 'c1', 'answer:q1')).toBeNull();
    expect(loadDraft('garage', 'c1', 'preview:q1')?.send_cmd).toBe(cmd);
    render(<QuestionCard caseId="c1" q={q} customer="Deepak" onError={() => {}} persist />);
    expect(screen.getByText(hindi)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Send answer to Deepak/ }));
    await waitFor(() => expect(bodies).toHaveLength(3));
    expect((bodies[2] as { command_id: string }).command_id).toBe(cmd);
    await waitFor(() => expect(loadDraft('garage', 'c1', 'preview:q1')).toBeNull());
    expect(loadDraft('garage', 'c1', 'answer:q1')).toBeNull();
    release(json({ ok: true, view: null }));
  });
});

// Batch E (E3, DEC-190): in a Live case a passing Tamil check is one tap away (the (i) of "Machine-translated ·
// Deepak sees"), not an inline line; a warning, a missing or failed check, or no (i) keeps it inline. Guided unchanged.
describe('batch E E3: the Tamil check of a sent reason lives in the (i) unless something needs attention', () => {
  const LIVE = { source: 'live' as const, label: 'Live · Mayura v1', match_label: null, voice_label: null, voice: null, takes: null, model: 'mayura:v1', mode: 'code-mixed', captured_at: null, scenario_id: null, step_id: null, stage: 'translation' as const };
  const pass = { status: 'ok' as const, back: 'முன் பிரேக் பேட் தேய்ந்துவிட்டது.', ok: true, issues: [] };
  const inline = (c: HTMLElement) => [...c.querySelectorAll('.seen > .hint')].some((e) => /Tamil check/.test(e.textContent ?? ''));
  it('Live, passing: no inline line; the (i) holds "Tamil check" and the Tamil text; the check is unchanged', () => {
    const { container } = render(<ReasonBlock caseId="c1" item={item({ status: 'ok', translated: 'Front brake pad खराब है।', message: null, check: pass, provenance: LIVE })} foldCheck />);
    expect(inline(container)).toBe(false);
    const dd = container.querySelector('.prov details [data-reason-check="in-info"]')!;
    expect(dd.textContent).toBe('முன் பிரேக் பேட் தேய்ந்துவிட்டது.');
    expect(dd.getAttribute('lang')).toBe('ta');
    expect(dd.previousElementSibling!.textContent).toMatch(/Tamil check/);
    expect(container.querySelector('.status-stale')).toBeNull();
  });
  it('Live, a detector warns: the Tamil check stays inline with the warning and Translate again', () => {
    const check = { status: 'ok' as const, back: 'Horn கெட்டுப் போச்சு.', ok: false, issues: [{ kind: 'later_lost', detail: 'You said something can wait; the Hindi does not say "later".' }] };
    const { container } = render(<ReasonBlock caseId="c1" item={item({ status: 'ok', translated: 'Horn ख़राब है।', message: null, check, provenance: LIVE })} foldCheck />);
    expect(inline(container)).toBe(true);
    expect(container.querySelector('[data-reason-check="in-info"]')).toBeNull();
    expect(screen.getByText(/This translation may change the meaning/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Translate again/ })).toBeTruthy();
  });
  it('Live, check failed or skipped: the calm unavailable line stays inline', () => {
    const { container } = render(<ReasonBlock caseId="c1" item={item({ status: 'ok', translated: 'Front brake pad खराब है।', message: null, check: { status: 'failed', back: null, ok: null, issues: [], message: 'x' }, provenance: LIVE })} foldCheck />);
    expect(container.querySelector('[data-reason-check="unavailable"]')).toBeTruthy();
    expect(container.querySelector('[data-reason-check="in-info"]')).toBeNull();
  });
  it('Live without provenance (no (i)), and the Guided demo (foldCheck off): the passing check stays inline', () => {
    const a = render(<ReasonBlock caseId="c1" item={item({ status: 'ok', translated: 'Front brake pad खराब है।', message: null, check: pass, provenance: null })} foldCheck />);
    expect(inline(a.container)).toBe(true);
    a.unmount();
    const b = render(<ReasonBlock caseId="c1" item={item({ status: 'ok', translated: 'Front brake pad खराब है।', message: null, check: pass, provenance: LIVE })} />);
    expect(inline(b.container)).toBe(true);
    expect(b.container.querySelector('[data-reason-check="in-info"]')).toBeNull();
  });
});

describe('finale Phase 4 D6: a Tamil check that did not run is one calm line with Retry', () => {
  for (const check of [
    { status: 'failed' as const, back: null, ok: null, issues: [], message: 'The translation service did not respond.' },
    { status: 'skipped_cost' as const, back: null, ok: null, issues: [], message: 'Tamil check unavailable.' },
  ])
    it(`${check.status}: "Tamil check unavailable · Retry", no "longer reason", no provider text; Retry runs the check`, async () => {
      const calls = mockFetch([() => json({ ok: true, check: { status: 'ok' }, view: null })]);
      const { container } = render(<ReasonBlock caseId="c1" item={item({ status: 'ok', translated: 'Front brake pad खराब हो गया है।', message: null, check })} customer="Deepak" />);
      const line = container.querySelector('[data-reason-check="unavailable"]')!;
      expect(line.textContent).toMatch(/Tamil check unavailable · Retry/);
      expect(container.textContent).not.toMatch(/longer reason|Check in Tamil|did not respond/);
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      await waitFor(() => expect(calls).toHaveLength(1));
      expect(calls[0]!.url).toBe('/api/cases/c1/items/i1/reason/check');
    });
});

describe('DEC-350 price-sanity note in the mechanic item card (render time, never blocks)', () => {
  const okReason = { status: 'ok' as const, translated: 'हॉर्न।', message: null };
  it('a 10x typo shows the amber note with both prices (English display); editing stays available', () => {
    const { container } = render(<ItemCard caseId="c1" item={{ ...item(okReason), unit_price_paise: 250_000, price_paise: 250_000, price_display: '₹2,500', price_source: 'mechanic_override' }} inSelection={false} onError={() => {}} />);
    const note = container.querySelector('[data-price-sanity]');
    expect(note).toBeTruthy();
    expect(note!.closest('.item-card')).toBeTruthy();
    expect(note!.classList.contains('status-pending')).toBe(true);
    expect(note!.querySelector('svg')).toBeTruthy(); // an icon too: colour is not the only signal
    expect(note!.textContent).toContain('Rate card: ₹250. You set ₹2,500.');
    const edit = container.querySelector('[data-action="edit-item"]') as HTMLButtonElement;
    expect(edit.disabled).toBe(false);
  });

  it('no note when the price is within range, or when the card has no price for the key', () => {
    const within = render(<ItemCard caseId="c1" item={{ ...item(okReason), unit_price_paise: 74_900 }} inSelection={false} onError={() => {}} />);
    expect(within.container.querySelector('[data-price-sanity]')).toBeNull();
    within.unmount();
    const custom = render(<ItemCard caseId="c1" item={{ ...item(okReason), unit_price_paise: 900_000, card_unit_price_paise: null }} inSelection={false} onError={() => {}} />);
    expect(custom.container.querySelector('[data-price-sanity]')).toBeNull();
  });

  it('the string pair exists in both languages', () => {
    expect(G.priceSanity.en).toBe('Rate card: {card}. You set {set}.');
    expect(G.priceSanity.ta).toContain('{card}');
    expect(G.priceSanity.ta).toContain('{set}');
  });
});
