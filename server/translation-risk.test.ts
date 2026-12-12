// Finale Phase 2 (A3): the deterministic screens feed the EXISTING answer gate (stub providers, no network). A flagged
// draft cannot be sent without the explicit "I checked it, send anyway"; an unflagged draft sends in one tap; the
// hidden transcribe-mode text is translated only while it agrees with the phrase Selvam reviewed.
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { loadSpeechConfig } from './speech.ts';
import { cmd, customerFor, fakeAudio, login, makeKit, newCase, stubStt, stubTranslate, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

let kit: Kit;
afterEach(async () => kit?.close());
const cv = (r: { body: { view: CustomerView } }) => r.body.view;
const mv = (r: { body: { view: MechanicView } }) => r.body.view;

// The 7 Dec 2026 incident, reconstructed: the reviewed answer was clean; the translation carried an inserted phrase.
const ANSWER = 'ஆமாங்க, கண்டிப்பா இன்னைக்கே மாத்தி ஆகணும். இது ரொம்ப urgent. So, வந்து நம்ம இன்னைக்கே மாத்திடலாம்.';
const CLEAN = 'हाँ, हमें आज definitely इसे change कर देना चाहिए। यह बहुत urgent है। तो, चलो इसे आज ही change कर लेते हैं।';
const CLEAN_BACK = 'ஆமாங்க, இன்னைக்கே definitely change பண்ணனும். இது ரொம்ப urgent. இன்னைக்கே change பண்ணிடலாம்.';
const BAD = 'हाँ, हमें आज definitely इसे change कर देना चाहिए। यह बहुत urgent है, प्रेमालर देवरा सागरदे बटर।';
const BAD_BACK = 'ஆமாங்க, இன்னைக்கே change பண்ணனும். ரொம்ப urgent, ippu valdradu better sagaradu better.';

async function asked(table: Record<string, string>) {
  kit = await makeKit({}, { translate: stubTranslate(table) });
  await login(kit);
  const caseId = (await newCase(kit)).case_id;
  await kit.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'chain_set', qty: 1, urgency: 'urgent' });
  await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
  const { customer } = await customerFor(kit, caseId);
  const qid = cv(await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'क्या आज ही चेन सेट बदलना ज़रूरी है?' })).questions[0]!.question_id;
  const preview = () => kit.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: ANSWER, question_id: qid });
  const send = (extra: Record<string, unknown>) => kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: ANSWER, question_id: qid, ...extra });
  return { caseId, customer, preview, send };
}

describe('Phase 2 A3: the new screens feed the existing answer gate', () => {
  it('an unflagged translation sends in one tap and records "passed"', async () => {
    const t = await asked({ [ANSWER]: CLEAN, [CLEAN]: CLEAN_BACK });
    const p = await t.preview();
    expect(p.body.check).toEqual({ ok: true, issues: [] });
    const r = await t.send({ preview_id: p.body.preview_id });
    expect(r.status).toBe(200);
    const sent = kit.services.store.get(t.caseId)!.lines.find((l) => l.event.type === 'ANSWER_SENT')!.event;
    expect(sent.payload).toMatchObject({ translated_text: CLEAN, meaning_check: { status: 'passed', issues: [] } });
  });

  it('the incident translation is flagged; Send is refused until the explicit override, which is recorded', async () => {
    const t = await asked({ [ANSWER]: BAD, [BAD]: BAD_BACK });
    const p = await t.preview();
    expect(p.body.check.ok).toBe(false);
    expect(p.body.check.issues.map((i: { kind: string }) => i.kind)).toEqual(['sensitive_added', 'script_leak']);
    expect(p.body.check.issues[0].detail).toBe('The translation contains sensitive wording that is not in what you said.');
    const blocked = await t.send({ preview_id: p.body.preview_id });
    expect([blocked.status, blocked.body.code]).toEqual([409, 'MEANING_CHECK']);
    expect(cv(await t.customer.get('/api/me')).questions[0]!.answers).toEqual([]);
    const ok = await t.send({ preview_id: p.body.preview_id, override: true });
    expect(ok.status).toBe(200);
    const sent = kit.services.store.get(t.caseId)!.lines.find((l) => l.event.type === 'ANSWER_SENT')!.event;
    // The record's schema names only the original seven kinds (engine frozen): the override itself is recorded.
    expect(sent.payload).toMatchObject({ translated_text: BAD, meaning_check: { status: 'override', issues: [] } });
  });

  it('sensitive wording he said himself is a neutral notice, not a warning: one tap still sends', async () => {
    const said = 'இப்படி ஓட்டினா சாகற மாதிரி ஆகும், brake இன்னைக்கே மாத்தணும்.';
    const hi = 'ऐसे चलाओगे तो मौत हो सकती है, brake आज ही बदलना होगा।';
    kit = await makeKit({}, { translate: stubTranslate({ [said]: hi, [hi]: 'இப்படி ஓட்டினா சாவு வரலாம், brake இன்னைக்கே மாத்தணும்.' }) });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    await kit.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'brake_pad_set', qty: 1, urgency: 'urgent' });
    await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, caseId);
    const qid = cv(await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'ब्रेक?' })).questions[0]!.question_id;
    const p = await kit.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: said, question_id: qid });
    expect(p.body.check).toMatchObject({ ok: true, issues: [], notices: [{ kind: 'sensitive_as_said', concepts: ['death'] }] });
    const r = await kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: said, question_id: qid, preview_id: p.body.preview_id });
    expect(r.status).toBe(200);
  });
});

describe('Phase 2 A3(a): item reasons use the hidden transcribe-mode text only while it agrees with the reviewed phrase', () => {
  const upload = (agent: ReturnType<typeof request.agent>, url: string, text: string) => agent.post(url).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '6000').send(fakeAudio(text));
  async function reasonsFor(said: string, alt: string) {
    const speechConfig = { ...loadSpeechConfig(), translation_source: 'transcribe' as const };
    kit = await makeKit({}, { stt: stubStt({ alt: { [said]: alt } }), translate: stubTranslate(), speechConfig });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    const r = await upload(kit.garage, `/api/cases/${caseId}/turns/audio`, said);
    let m = mv(await kit.garage.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: r.body.transcript, draft_id: r.body.draft_id }));
    for (const f of m.findings) m = mv(await kit.garage.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id }));
    await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    return kit.services.store.get(caseId)!.lines.filter((l) => l.event.type === 'REASON_TRANSLATED').map((l) => l.event.payload as { sent_text: string; detail: string | null });
  }

  it('agreeing texts: the Tamil-script phrase is translated (DEC-57 unchanged)', async () => {
    const [r] = await reasonsFor('chain loose-ஆக இருக்கு, chain set மாற்றினா ரொம்ப நல்லது.', 'செயின் லூசாக இருக்கு, செயின் செட் மாற்றினா ரொம்ப நல்லது.');
    expect(r!.sent_text).toBe('செயின் லூசாக இருக்கு, செயின் செட் மாற்றினா ரொம்ப நல்லது');
    expect(r!.detail).toBe('from transcribe-mode transcript');
  });

  it('a hidden text with a number he never reviewed: his reviewed phrase is translated instead, and the ledger says why', async () => {
    const [r] = await reasonsFor('chain loose-ஆக இருக்கு, chain set மாற்றினா ரொம்ப நல்லது.', 'செயின் லூசாக இருக்கு, 3 செயின் செட் மாற்றினா ரொம்ப நல்லது.');
    expect(r!.sent_text).toBe('chain loose-ஆக இருக்கு, chain set மாற்றினா ரொம்ப நல்லது');
    expect(r!.detail).toMatch(/^codemix used: transcribe-mode text diverged \(number 3 only in the translated text\)$/);
  });
});
