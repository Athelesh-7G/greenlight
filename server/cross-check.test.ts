// Anchor cross-check (GL_SECOND_TRANSLATOR=1, default off): a second Sarvam translation of the same Tamil, compared on
// anchors only. Warn-only: a non-blocking notice on the preview; never blocks Send, never changes the Hindi the
// customer gets, never recorded. Fails open (timeout, error, spend cap). Fake translators only (no network).
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadDomainCard } from '../src/ledger/rate-card-file.ts';
import type { SecondTranslator } from '../src/speech/translate-second.ts';
import { loadSpeechConfig, SpeechService } from './speech.ts';
import { SpendGuard } from './spend.ts';
import { cmd, customerFor, login, makeKit, newCase, stubTranslate, type Kit } from './test-kit.ts';
import type { CustomerView } from './view-types.ts';

let kit: Kit | undefined;
afterEach(async () => {
  await kit?.close();
  kit = undefined;
});

const TA = 'ஹாரன் மாத்த 450 ரூபாய் ஆகும்.';
const HI = 'हॉर्न बदलने में 450 रुपये लगेंगे।';
const BACK = 'ஹாரன் மாத்த 450 ரூபாய் ஆகும்.';

function fakeSecond(reply: (text: string) => Promise<string> | string): SecondTranslator & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    label: 'stub/sarvam-translate:v1',
    async translate(text) {
      calls.push(text);
      return reply(text);
    },
  };
}

async function previewOf(k: Kit) {
  await login(k);
  const caseId = (await newCase(k)).case_id;
  await k.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'horn', qty: 1, urgency: 'unspecified' });
  await k.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
  const { customer } = await customerFor(k, caseId);
  const qid = ((await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'कितना लगेगा?' })).body.view as CustomerView).questions[0]!.question_id;
  const p = await k.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: TA, question_id: qid });
  return { caseId, qid, p, customer };
}

describe('anchor cross-check over HTTP (answers)', () => {
  it('matching anchors: no notice', async () => {
    const second = fakeSecond(() => 'हॉर्न बदलने का खर्च 450 रुपये होगा।');
    kit = await makeKit({ GL_SECOND_TRANSLATOR: '1' }, { translate: stubTranslate({ [TA]: HI, [HI]: BACK }), second });
    const { p } = await previewOf(kit);
    expect(p.status).toBe(200);
    expect(second.calls).toEqual([TA]);
    expect(p.body.check).toEqual({ ok: true, issues: [] });
  });

  it('number mismatch: a warn-only notice; Send needs no override; the customer gets the main Hindi; nothing recorded', async () => {
    const second = fakeSecond(() => 'हॉर्न बदलने में 540 रुपये लगेंगे।');
    kit = await makeKit({ GL_SECOND_TRANSLATOR: '1' }, { translate: stubTranslate({ [TA]: HI, [HI]: BACK }), second });
    const { caseId, qid, p, customer } = await previewOf(kit);
    expect(p.body.check.ok).toBe(true);
    expect(p.body.check.issues).toEqual([]);
    expect(p.body.check.notices).toEqual([{ kind: 'anchor_cross_check', detail: 'A second translation differs on: amount or number (450 vs 540)', anchors: ['amount or number (450 vs 540)'] }]);
    expect(p.body.translated).toBe(HI);
    const sent = await kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: TA, question_id: qid, preview_id: p.body.preview_id });
    expect(sent.status).toBe(200);
    const line = kit.services.store.get(caseId)!.lines.find((l) => l.event.type === 'ANSWER_SENT')!;
    expect(line.event.payload).toMatchObject({ translated_text: HI, meaning_check: { status: 'passed', issues: [] } });
    expect(JSON.stringify(line.event)).not.toContain('cross');
    expect(((await customer.get('/api/me')).body.view as CustomerView).questions[0]!.answers.map((a) => a.text)).toEqual([HI]);
  });

  it('item and urgency mismatch are named', async () => {
    const second = fakeSecond(() => 'ब्रेक बाद में बदलने में 450 रुपये लगेंगे।');
    kit = await makeKit({ GL_SECOND_TRANSLATOR: '1' }, { translate: stubTranslate({ [TA]: HI, [HI]: BACK }), second });
    const { p } = await previewOf(kit);
    expect(p.body.check.notices[0].anchors).toEqual(['item Brake pad set', 'item Horn', 'urgency (none vs later)']);
  });

  it('flag off (default): no second call even when a second translator exists', async () => {
    const second = fakeSecond(() => 'हॉर्न बदलने में 540 रुपये लगेंगे।');
    kit = await makeKit({}, { translate: stubTranslate({ [TA]: HI, [HI]: BACK }), second });
    expect(kit.services.config.secondTranslator).toBe(false);
    const { p } = await previewOf(kit);
    expect(second.calls).toEqual([]);
    expect(kit.services.speech.crossCheckCalls).toBe(0);
    expect(p.body.check.notices).toBeUndefined();
  });

  it('keyless (Sample mode) with the flag on: no second translator is built, no call', async () => {
    const second = fakeSecond(() => 'x');
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '', GL_SECOND_TRANSLATOR: '1' }, { second });
    expect(kit.services.config.mode).toBe('sample');
    expect(kit.services.speech.crossCheckCalls).toBe(0);
    expect(second.calls).toEqual([]);
  });
});

describe('anchor cross-check in SpeechService (fail open, spend guard)', () => {
  const card = loadDomainCard('garage', 'config');
  const service = (second: SecondTranslator, capPaise = 10_000) =>
    new SpeechService({
      stt: null,
      translate: stubTranslate({ [TA]: HI, [HI]: BACK }),
      second,
      crossCheckTimeoutMs: 50,
      spend: new SpendGuard({ file: path.join(mkdtempSync(path.join(os.tmpdir(), 'gl-xc-')), 'usage.jsonl'), now: () => new Date(), dailyCapPaise: capPaise, totalCapPaise: capPaise }),
      config: loadSpeechConfig(),
      rateCard: card,
      now: () => Date.now(),
    });

  it('timeout: the second call hangs, the preview arrives with no notice (fail open) after about the timeout', async () => {
    let aborted = false;
    const second: SecondTranslator = { label: 'hang', translate: (_t, _s, _g, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => ((aborted = true), reject(new Error('aborted'))))) };
    const s = service(second);
    const t0 = Date.now();
    const r = await s.previewAnswer('c0123456789abcde', TA, 'hi');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.preview.check).toEqual({ ok: true, issues: [] });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(aborted).toBe(true);
    expect(s.crossCheckCalls).toBe(1);
  });

  it('error: the second call throws, no notice, the preview is unchanged', async () => {
    const s = service(fakeSecond(() => Promise.reject(new Error('boom'))));
    const r = await s.previewAnswer('c0123456789abcde', TA, 'hi');
    expect(r.ok && r.preview.check).toEqual({ ok: true, issues: [] });
  });

  it('spend guard: with too little budget left for both calls the second is skipped (no call); reasons are cross-checked too', async () => {
    const second = fakeSecond(() => 'हॉर्न बदलने में 540 रुपये लगेंगे।');
    // estimate: 2 paise per 10 chars; the cap leaves room for nothing
    const s = service(second, 1);
    await s.previewAnswer('c0123456789abcde', TA, 'hi');
    expect(second.calls).toEqual([]);
    const ok = service(second);
    const rc = await ok.checkReason('c0123456789abcde', 'i1', TA, HI, 'hi');
    expect(rc.status === 'ok' && rc.check.notices?.map((n) => n.kind)).toEqual(['anchor_cross_check']);
  });

  it('only into Hindi: a Tamil-speaking customer gets no second call', async () => {
    const second = fakeSecond(() => 'x');
    await service(second).previewAnswer('c0123456789abcde', TA, 'ta');
    expect(second.calls).toEqual([]);
  });
});
