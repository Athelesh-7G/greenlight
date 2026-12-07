// B5: B4 fix (typed-turn reasons, failure categories, retry, Translate again) and the mandatory answer preview with the
// meaning gate. Stub providers only; the HTTP retry runs through the real Sarvam client with a fake fetch.
import { afterEach, describe, expect, it } from 'vitest';
import type { HttpDeps } from '../src/speech/http.ts';
import { sarvamTranslate } from '../src/speech/translate.ts';
import { cmd, customerFor, login, makeKit, newCase, stubTranslate, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

let kit: Kit;
afterEach(async () => kit?.close());

const mv = (r: { body: { view: MechanicView } }) => r.body.view;
const cv = (r: { body: { view: CustomerView } }) => r.body.view;
const TYPED = 'horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்';
const HORN_HI = 'Horn काम नहीं कर रहा है, हम इसे बाद में देखेंगे।';
const HORN_BACK = 'Horn வேலை செய்யல, அப்புறம் பாக்கலாம்.';
const A3 = 'பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.';
const flush = () => new Promise((r) => setTimeout(r, 30));

/** Typed turn: one horn finding, accepted, sent. Returns the mechanic view after Send. */
async function typedHornSent(k: Kit, text = TYPED): Promise<{ caseId: string; view: MechanicView }> {
  await login(k);
  const caseId = (await newCase(k)).case_id;
  await k.garage.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text });
  for (const f of mv(await k.garage.get(`/api/cases/${caseId}`)).findings) await k.garage.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id });
  const view = mv(await k.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() }));
  return { caseId, view };
}

/** A real Sarvam translate provider whose fetch follows a script (Error = thrown, string = translated_text). */
function scriptedSarvam(script: Array<Error | string | Response>) {
  const calls: string[] = [];
  let i = 0;
  const deps: HttpDeps = {
    fetch: async (_url, init) => {
      calls.push(String(init?.body ?? ''));
      const next = script[Math.min(i, script.length - 1)]!;
      i += 1;
      if (next instanceof Error) throw next;
      if (next instanceof Response) return next.clone();
      return new Response(JSON.stringify({ translated_text: next }), { status: 200 });
    },
    sleep: async () => {},
    random: () => 0.5,
  };
  // makeKit expects a stub-shaped provider (with its own call list); the real client is wrapped as-is.
  return { provider: Object.assign(sarvamTranslate('fake-key-for-tests', deps), { calls: [] as Array<{ text: string; source: string; target: string }> }), calls };
}
const timeoutErr = () => Object.assign(new Error('timed out'), { name: 'TimeoutError' });
const netErr = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });

describe('B4 fix: reasons from a typed turn (DEC-91)', () => {
  it('a typed turn translates the corrected text directly and the customer sees Hindi (regression: no failure message)', async () => {
    kit = await makeKit({}, { translate: stubTranslate({ [TYPED]: HORN_HI }) });
    const { caseId, view } = await typedHornSent(kit);
    expect(kit.translate.calls[0]).toMatchObject({ text: TYPED, source: 'ta-IN', target: 'hi-IN' });
    expect(view.items[0]!.reason).toMatchObject({ status: 'ok', translated: HORN_HI, message: null, category: 'ok' });
    expect(view.items[0]!.reason.detail).toContain('typed turn: corrected text');
    const { customer } = await customerFor(kit, caseId);
    expect(cv(await customer.get('/api/me')).items[0]!.reason?.text).toBe(HORN_HI);
    expect(JSON.stringify(view)).not.toMatch(/not translated|provider network/i);
  });

  it('first call times out, the retry succeeds: the reason is translated', async () => {
    const s = scriptedSarvam([timeoutErr(), HORN_HI, HORN_BACK]);
    kit = await makeKit({}, { translate: s.provider });
    const { view } = await typedHornSent(kit);
    expect(view.items[0]!.reason).toMatchObject({ status: 'ok', translated: HORN_HI });
    expect(s.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('a connection error, then success: retried once and translated', async () => {
    const s = scriptedSarvam([netErr(), HORN_HI, HORN_BACK]);
    kit = await makeKit({}, { translate: s.provider });
    const { view } = await typedHornSent(kit);
    expect(view.items[0]!.reason.status).toBe('ok');
  });

  it('both attempts fail: a plain "did not respond" message, no raw provider text; Translate again then works', async () => {
    let healthy = false;
    const failing = stubTranslate({ [TYPED]: HORN_HI, [HORN_HI]: HORN_BACK }, { fail: () => (healthy ? null : Object.assign(new Error('x'), { name: 'ProviderErrorLike' })) });
    const s = scriptedSarvam([netErr(), netErr()]);
    kit = await makeKit({}, { translate: s.provider });
    const { caseId, view } = await typedHornSent(kit);
    const r = view.items[0]!.reason;
    expect(r).toMatchObject({ status: 'failed', category: 'no_response', message: 'Not translated: the translation service did not respond. Tap Translate again.' });
    expect(s.calls).toHaveLength(2);
    expect(JSON.stringify(view)).not.toMatch(/provider network|ENOTFOUND|fetch failed/);
    expect(kit.logs.some((l) => l.includes('translate failed: category=no_response kind=network') && l.includes('cause=ENOTFOUND'))).toBe(true);
    // Translate again with a healthy provider: preview first, the customer sees nothing new until Apply.
    healthy = true;
    (kit.services.speech as unknown as { tr: unknown }).tr = failing;
    const itemId = view.items[0]!.item_id;
    const p = await kit.garage.post(`/api/cases/${caseId}/items/${itemId}/reason/preview`).send({});
    expect(p.body).toMatchObject({ ok: true, translated: HORN_HI, back_translation: HORN_BACK, check: { ok: true, issues: [] } });
    const { customer } = await customerFor(kit, caseId);
    expect(cv(await customer.get('/api/me')).items[0]!.reason).toBeNull();
    expect(cv(await customer.get('/api/me')).items[0]!.reason_pending).toBe(true); // finale Phase 1 (bug 3): the phone says so
    const before = kit.services.store.get(caseId)!.lines.filter((l) => l.event.type === 'REASON_TRANSLATED');
    const applied = mv(await kit.garage.post(`/api/cases/${caseId}/items/${itemId}/reason/apply`).send({ command_id: cmd(), preview_id: p.body.preview_id }));
    expect(applied.items[0]!.reason).toMatchObject({ status: 'ok', translated: HORN_HI });
    const after = kit.services.store.get(caseId)!.lines.filter((l) => l.event.type === 'REASON_TRANSLATED');
    expect(after).toHaveLength(before.length + 1); // the failed one stays in the ledger
    expect(after[0]!.event.payload).toMatchObject({ status: 'failed' });
    expect(cv(await customer.get('/api/me')).items[0]!.reason?.text).toBe(HORN_HI);
    expect(cv(await customer.get('/api/me')).items[0]!.reason_pending).toBe(false);
  });

  it('429 seat_budget_exhausted_error: one call, no retry, "cannot process requests from this account" (no balance wording)', async () => {
    const s = scriptedSarvam([new Response('{"error":{"code":"seat_budget_exhausted_error"}}', { status: 429 }), HORN_HI]);
    kit = await makeKit({}, { translate: s.provider });
    const { view } = await typedHornSent(kit);
    expect(s.calls).toHaveLength(1);
    expect(view.items[0]!.reason).toMatchObject({ status: 'failed', category: 'service_account', http_status: 429, message: 'Not translated: the translation service cannot process requests from this account right now.' });
    expect(view.items[0]!.reason!.message).not.toMatch(/credit|balance|quota|billing|rupee|paise|₹/i);
  });

  it('spend cap refusal: "live speech is paused", no provider call', async () => {
    kit = await makeKit({ GL_SPEND_DAILY_PAISE: '1', GL_SPEND_TOTAL_PAISE: '1' }, { translate: stubTranslate({ [TYPED]: HORN_HI }) });
    const { view } = await typedHornSent(kit);
    expect(kit.translate.calls).toEqual([]);
    expect(view.items[0]!.reason).toMatchObject({ status: 'failed', category: 'spend_cap', message: 'Not translated: live speech is paused on this server.' });
  });

  it('per-finding translations run in parallel with at most 3 in flight', async () => {
    let inFlight = 0;
    let peak = 0;
    const slow = stubTranslate();
    const base = slow.translate.bind(slow);
    slow.translate = async (t, a, b, o) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 15));
      inFlight -= 1;
      return base(t, a, b, o);
    };
    kit = await makeKit({}, { translate: slow });
    await typedHornSent(kit, 'front brake pad தேஞ்சிருக்கு. chain loose. horn work ஆகல. clutch cable loose. spark plug மாத்தணும்.');
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(3);
  });
});

describe('B5 reason Tamil check (non-blocking)', () => {
  it('after Send the mechanic sees the Tamil back-translation; a meaning warning is shown, never blocking', async () => {
    kit = await makeKit({}, { translate: stubTranslate({ [TYPED]: 'Horn ख़राब है।', 'Horn ख़राब है।': 'Horn கெட்டுப் போச்சு.' }) });
    const { caseId, view } = await typedHornSent(kit);
    expect(view.items[0]!.state).toBe('SENT');
    await flush();
    const m = mv(await kit.garage.get(`/api/cases/${caseId}`));
    expect(m.items[0]!.reason.check).toMatchObject({ status: 'ok', back: 'Horn கெட்டுப் போச்சு.', ok: false });
    expect(m.items[0]!.reason.check!.issues.map((i) => i.kind)).toEqual(['later_lost']);
  });

  it('Phase 4 D6: a longer reason (the former 12-paise limit) is now checked automatically', async () => {
    const long = 'Horn काम नहीं कर रहा है, इसलिए हम इसे बाद में अगली सर्विस के समय ठीक से देखेंगे।';
    kit = await makeKit({}, { translate: stubTranslate({ [TYPED]: long, [long]: HORN_BACK }) });
    const { caseId } = await typedHornSent(kit);
    await flush();
    const m = mv(await kit.garage.get(`/api/cases/${caseId}`));
    expect(m.items[0]!.reason.check).toMatchObject({ status: 'ok', back: HORN_BACK, ok: true });
    expect(kit.translate.calls.filter((c) => c.source === 'hi-IN')).toHaveLength(1);
  });

  it('Phase 4 D6: a reason over the 500-character limit is not checked automatically; "Tamil check unavailable", and a tap runs it', async () => {
    const long = `Horn काम नहीं कर रहा है। ${'इसके बारे में और जानकारी। '.repeat(25)}`;
    expect(long.trim().length).toBeGreaterThan(500);
    kit = await makeKit({}, { translate: stubTranslate({ [TYPED]: long, [long.trim()]: HORN_BACK, [long]: HORN_BACK }) });
    const { caseId, view } = await typedHornSent(kit);
    await flush();
    let m = mv(await kit.garage.get(`/api/cases/${caseId}`));
    expect(m.items[0]!.reason.check).toMatchObject({ status: 'skipped_cost', message: 'Tamil check unavailable.' });
    expect(kit.translate.calls.filter((c) => c.source === 'hi-IN')).toHaveLength(0);
    m = mv(await kit.garage.post(`/api/cases/${caseId}/items/${view.items[0]!.item_id}/reason/check`).send({}));
    expect(m.items[0]!.reason.check).toMatchObject({ status: 'ok', back: HORN_BACK }) // it ran (the padded Hindi rightly warns);
  });
});

describe('B5 mandatory answer preview and meaning gate (DEC-87 closed)', () => {
  async function asked(k: Kit, table: Record<string, string>, now?: () => Date) {
    k = await makeKit({}, { translate: stubTranslate(table), ...(now ? { now } : {}) });
    kit = k;
    await login(k);
    const caseId = (await newCase(k)).case_id;
    await k.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'brake_pad_set', qty: 1, urgency: 'urgent' });
    await k.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(k, caseId);
    const qid = cv(await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'ब्रेक अभी बदलना ज़रूरी है क्या?' })).questions[0]!.question_id;
    const preview = (text: string) => k.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text, question_id: qid });
    const send = (text: string, extra: Record<string, unknown> = {}) => k.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text, question_id: qid, ...extra });
    return { caseId, customer, qid, preview, send };
  }
  const GOOD = 'अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं।';
  const GOOD_BACK = 'Brake-அ இப்பவே மாத்திக்கோங்க. horn-அ அப்பறமா பாக்கலாம்.';

  it('Send is refused without a preview, and after the Tamil changed', async () => {
    const t = await asked(kit, { [A3]: GOOD, [GOOD]: GOOD_BACK });
    expect((await t.send(A3, { preview_id: 'nope' })).body.code).toBe('PREVIEW_REQUIRED');
    expect((await t.send(A3)).status).toBe(400);
    const p = await t.preview(A3);
    expect(p.body.check).toEqual({ ok: true, issues: [] });
    const changed = await t.send(`${A3} சரியா`, { preview_id: p.body.preview_id });
    expect([changed.status, changed.body.code]).toEqual([409, 'PREVIEW_REQUIRED']);
    expect(changed.body.message).toBe('Your words changed after the check. Check the translation again before sending.');
    const ok = await t.send(A3, { preview_id: p.body.preview_id });
    expect(ok.status).toBe(200);
    const sent = kit.services.store.get(t.caseId)!.lines.find((l) => l.event.type === 'ANSWER_SENT')!.event;
    expect(sent.payload).toMatchObject({ translated_text: GOOD, meaning_check: { status: 'passed', issues: [] } });
  });

  it('a preview older than 5 minutes is refused', async () => {
    let t0 = Date.UTC(2026, 10, 29, 6, 0, 0);
    const t = await asked(kit, { [A3]: GOOD, [GOOD]: GOOD_BACK }, () => new Date(t0));
    const p = await t.preview(A3);
    t0 += 5 * 60_000 + 1000;
    const r = await t.send(A3, { preview_id: p.body.preview_id });
    expect([r.status, r.body.code]).toEqual([409, 'PREVIEW_EXPIRED']);
  });

  const failures: Array<[string, string, string, string[]]> = [
    ['inversion ("पहले ही")', 'आप brake पहले ही change कर सकते हैं। हम horn बाद में देख सकते हैं।', GOOD_BACK, ['inversion', 'urgency_lost']],
    ['urgency lost', 'brake change कीजिए। हम horn बाद में देखेंगे।', GOOD_BACK, ['urgency_lost']],
    ['"later" lost', 'अभी brake change कर दीजिए। Horn बज जाएगा।', GOOD_BACK, ['later_lost']],
    ['item lost (horn)', 'अभी brake change कर दीजिए। बाकी बाद में देखेंगे।', GOOD_BACK, ['item_lost']],
    ['item renamed (headlight)', 'अभी brake change कर दीजिए। Headlight bulb बाद में देखेंगे।', GOOD_BACK, ['item_lost', 'item_renamed']],
    ['back-translation says already', GOOD, 'Brake-அ ஏற்கனவே இப்பவே மாத்திட்டோம். horn அப்புறம்.', ['back_inversion']],
  ];
  for (const [name, hindi, back, kinds] of failures) {
    it(`gate blocks Send on ${name}; "I checked it, send anyway" is recorded as an override`, async () => {
      const t = await asked(kit, { [A3]: hindi, [hindi]: back });
      const p = await t.preview(A3);
      expect(p.body.check.ok).toBe(false);
      expect(p.body.check.issues.map((i: { kind: string }) => i.kind)).toEqual(kinds);
      const blocked = await t.send(A3, { preview_id: p.body.preview_id });
      expect([blocked.status, blocked.body.code]).toEqual([409, 'MEANING_CHECK']);
      expect(cv(await t.customer.get('/api/me')).questions[0]!.answers).toEqual([]);
      const ok = await t.send(A3, { preview_id: p.body.preview_id, override: true });
      expect(ok.status).toBe(200);
      const sent = kit.services.store.get(t.caseId)!.lines.find((l) => l.event.type === 'ANSWER_SENT')!.event;
      expect(sent.payload).toMatchObject({ translated_text: hindi, translation_label: 'machine_translated', meaning_check: { status: 'override', issues: kinds } });
      // The customer's label is unchanged by the override.
      expect(cv(await t.customer.get('/api/me')).questions[0]!.answers[0]!.label.en).toBe("Selvam's answer · machine-translated · spoken by Greenlight");
    });
  }

  it('"Translate again" is a new preview call; a passing one unblocks Send without override', async () => {
    let n = 0;
    const tr = stubTranslate();
    tr.translate = async (text, _s, target) => {
      tr.calls.push({ text, source: _s, target });
      if (text === A3) return (n += 1) === 1 ? 'आप brake पहले ही change कर सकते हैं।' : GOOD;
      return text === GOOD ? GOOD_BACK : `[${target}] ${text}`;
    };
    kit = await makeKit({}, { translate: tr });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    await kit.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'brake_pad_set', qty: 1, urgency: 'urgent' });
    await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, caseId);
    const qid = cv(await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'ब्रेक?' })).questions[0]!.question_id;
    const p1 = await kit.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: A3, question_id: qid });
    expect(p1.body.check.ok).toBe(false);
    const p2 = await kit.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: A3, question_id: qid });
    expect(p2.body.check.ok).toBe(true);
    const r = await kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: A3, question_id: qid, preview_id: p2.body.preview_id });
    expect(r.status).toBe(200);
    expect(cv(await customer.get('/api/me')).questions[0]!.answers[0]!.text).toBe(GOOD);
  });
});

describe('finale Phase 1 (bug 3): bounded waits when a provider hangs', () => {
  it('a hanging Mayura fails a Send within about 10 s (4.5 s per attempt, one retry, at most 0.75 s backoff)', async () => {
    const { MAYURA_TIMEOUT_MS } = await import('../src/speech/translate.ts');
    const { MAX_TIMEOUT_RETRIES, backoffMs } = await import('../src/speech/http.ts');
    expect(MAYURA_TIMEOUT_MS * (1 + MAX_TIMEOUT_RETRIES) + backoffMs(0, () => 1)).toBeLessThanOrEqual(10_000);
  });
  it('a hanging Saaras answers before the browser gives up (35 s), and well under 40 s', async () => {
    const { STT_TIMEOUT_MS } = await import('../src/speech/stt.ts');
    const { MAX_TIMEOUT_RETRIES, MAX_RATE_LIMIT_RETRIES, backoffMs } = await import('../src/speech/http.ts');
    const { UPLOAD_TIMEOUT_MS } = await import('../client/src/lib/upload.ts');
    let backoff = backoffMs(0, () => 1);
    for (let i = 0; i < MAX_RATE_LIMIT_RETRIES; i += 1) backoff += backoffMs(i, () => 1);
    expect(STT_TIMEOUT_MS * (1 + MAX_TIMEOUT_RETRIES) + backoff).toBeLessThan(UPLOAD_TIMEOUT_MS);
    expect(UPLOAD_TIMEOUT_MS).toBeLessThanOrEqual(40_000);
  });
});
