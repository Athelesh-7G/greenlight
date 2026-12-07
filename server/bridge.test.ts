// B3 language bridge over HTTP with stub providers (no network): AT-1, GL-2, GL-8, GL-9, GL-12, GL-13, GL-17, GL-18.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { ProviderError } from '../src/speech/http.ts';
import { loadSpeechConfig } from './speech.ts';
import { addItem, AUDIO_MARKER, cmd, customerFor, fakeAudio, ledgerLines, login, makeKit, newCase, stubStt, stubTranslate, stubTts, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

let kit: Kit;
afterEach(async () => kit?.close());

const A1 = 'அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும். chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது. horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.';
const A1_TRANSCRIBE = 'அண்ணா, ஃபிரண்ட் பிரேக் பேட் ரொம்ப தேஞ்சிருக்கு, இதை அர்ஜெண்ட் மாற்றணும். செயின் லூசாக இருக்கு, செயின் செட் மாற்றினா ரொம்ப நல்லது. ஹாரன் ஒர்க் ஆகல, அதை அப்புறம் பார்த்துக்கலாம்.';
const A2 = 'ब्रेक अभी बदलना ज़रूरी है क्या? और हॉर्न बाद में बदल सकते हैं?';
const A3 = 'பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.';

const TRANSLATIONS: Record<string, string> = {
  'front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும்': 'front brake pad बहुत घिस गया है। इसे urgent बदलना है।',
  'chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது': 'Chain loose है। chain set बदलना अच्छा रहेगा।',
  'horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்': 'Horns काम नहीं कर रहे। उसे बाद में देख सकते हैं।',
  [A2]: 'இப்போ brake மாத்தணுமா? அப்பறம் horn-அ அப்பறமா மாத்த முடியுமா?',
  [A3]: 'अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं।',
  // B5: the preview's back-translation (hi -> ta) for the meaning gate.
  'अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं।': 'Brake-அ இப்பவே மாத்திக்கோங்க. நம்ம horn-அ அப்பறமா பாக்கலாம்.',
};

async function upload(agent: ReturnType<typeof request.agent>, url: string, text: string, commandId = cmd()) {
  return agent.post(url).set('Content-Type', 'audio/mp4').set('X-Command-Id', commandId).set('X-Duration-Ms', '9000').send(fakeAudio(text));
}

const mv = (r: { body: { view: MechanicView } }) => r.body.view;
const cv = (r: { body: { view: CustomerView } }) => r.body.view;

/** B5: Send needs a preview of exactly this text (mandatory, DEC-87 closed). */
async function previewAndSend(g: Kit['garage'], caseId: string, body: Record<string, unknown> & { text: string; question_id: string }) {
  const p = await g.post(`/api/cases/${caseId}/answers/preview`).send({ text: body.text, question_id: body.question_id });
  return g.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), ...body, preview_id: p.body.preview_id });
}

describe('AT-1: the spoken loop A1..A6 over HTTP (stub providers)', () => {
  it('Hindi customer: record, correct, extract, accept, send with reasons, ask, answer, budget and selection by voice, tap, confirm, edit, re-confirm = 600', async () => {
    kit = await makeKit({}, { translate: stubTranslate(TRANSLATIONS) });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    const g = kit.garage;
    const log: string[] = [];

    // B1 record -> original transcript (draft, nothing in the ledger yet).
    const before = ledgerLines(kit, caseId);
    const rec = await upload(g, `/api/cases/${caseId}/turns/audio`, A1);
    expect(rec.status).toBe(200);
    expect(rec.body.transcript).toBe(A1);
    expect(ledgerLines(kit, caseId)).toBe(before);
    // DEC-60/61: the display transcript is codemix WITHOUT keyterms; the parallel transcribe call (translation
    // source) carries the rate-card keyterms.
    const display = kit.stt.calls.find((c) => c.mode === 'codemix')!;
    const source = kit.stt.calls.find((c) => c.mode === 'transcribe')!;
    expect(display).toMatchObject({ model: 'saaras:v4', language_code: 'ta-IN' });
    expect(display.keyterms).toBeUndefined();
    // Finale Phase 3 (DEC-178): round-robin over items, Tamil script first, within the provider limit of 50.
    expect(source.keyterms).toEqual(expect.arrayContaining(['பிரேக் பேட்', 'ஃபிரண்ட் பிரேக் பேட்', 'செயின் செட்', 'ஹாரன்', 'ஹார்ன்']));
    expect(source.keyterms).toHaveLength(50);

    // B2 review -> "Use this transcript" (MECHANIC_TURN keeps the original next to the correction).
    let m = mv(await g.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: A1, draft_id: rec.body.draft_id }));
    expect(m.turns[0]).toMatchObject({ input: 'stt', original_transcript: A1, corrected_transcript: A1 });
    expect(m.findings.map((f) => [f.key, f.urgency, f.status])).toEqual([
      ['brake_pad_set', 'urgent', 'pending'],
      ['chain_set', 'unspecified', 'pending'],
      ['horn', 'can_wait', 'pending'],
    ]);
    log.push(`findings: ${m.findings.map((f) => `${f.key}/${f.urgency} "${f.text}"`).join(' | ')}`);

    // Nothing can be sent while findings are undecided (DEC-58).
    const blocked = await g.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    expect([blocked.status, blocked.body.code]).toEqual([409, 'NEEDS_ATTENTION']);

    // B3 accept each proposal (prices from the rate card).
    for (const f of m.findings) m = mv(await g.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id }));
    expect(m.items.map((i) => [i.key, i.price_display, i.urgency, i.urgency_source, i.urgency_phrase])).toEqual([
      ['brake_pad_set', '₹450', 'urgent', 'transcript', 'இதை urgent மாற்றணும்'],
      ['chain_set', '₹120', 'unspecified', null, null],
      ['horn', '₹250', 'can_wait', 'transcript', 'அதை அப்புறம் பார்த்துக்கலாம்'],
    ]);
    expect(m.unresolved).toBe(0);

    // B4 send: reasons translated ta->hi with the guards (plural normalised: "Horns" -> "Horn").
    m = mv(await g.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() }));
    expect(m.items.map((i) => [i.reason.status, i.reason.translated])).toEqual([
      ['ok', 'front brake pad बहुत घिस गया है। इसे urgent बदलना है।'],
      ['ok', 'Chain loose है। chain set बदलना अच्छा रहेगा।'],
      ['ok', 'Horn काम नहीं कर रहे। उसे बाद में देख सकते हैं।'],
    ]);
    expect(kit.translate.calls.slice(0, 3).every((c) => c.source === 'ta-IN' && c.target === 'hi-IN' && !c.text.startsWith('அண்ணா'))).toBe(true);

    const { customer } = await customerFor(kit, caseId);
    let c = cv(await customer.get('/api/me'));
    expect(c.items[0]!.reason).toMatchObject({ text: 'front brake pad बहुत घिस गया है। इसे urgent बदलना है।', chip: { text: 'सेल्वम ने कहा · मशीन अनुवाद', en: 'Selvam said · machine-translated' } });
    // B6: a live result is labelled live with the model name (no recorded fields).
    expect(c.items[0]!.reason!.provenance).toMatchObject({ source: 'live', label: 'Live · Mayura v1', match_label: null, captured_at: null });
    expect(c.items[0]!.line_en).toBe('Brake pad set (front), 450 rupees');
    log.push(`customer reasons: ${c.items.map((i) => `${i.label}: ${i.reason?.text}`).join(' | ')}`);

    // C2 ask by voice: "What I heard" -> nothing sent until the tap on Send.
    const q = await upload(customer, '/api/me/turns/audio', A2);
    expect(q.body).toMatchObject({ transcript: A2, intent: { kind: 'question' } });
    expect(cv(await customer.get('/api/me')).questions).toEqual([]);
    c = cv(await customer.post('/api/me/questions').send({ command_id: cmd(), text: A2, draft_id: q.body.draft_id }));
    expect(c.questions[0]).toMatchObject({ text: A2, status: 'waiting', answers: [] });
    m = mv(await g.get(`/api/cases/${caseId}`));
    expect(m.questions[0]).toMatchObject({ original: A2, translated: TRANSLATIONS[A2], translation_status: 'ok' });
    log.push(`question for Selvam: ${m.questions[0]!.translated}`);

    // GL-18: no answer audio before the mechanic sends his corrected Tamil.
    const ttsBefore = kit.tts.calls.length;
    expect((await customer.get('/api/me/audio/answer/nothing-yet')).status).toBe(404);
    const ans = await upload(g, `/api/cases/${caseId}/turns/audio`, A3);
    expect(cv(await customer.get('/api/me')).questions[0]!.answers).toEqual([]);
    m = mv(await previewAndSend(g, caseId, { text: A3, question_id: m.questions[0]!.question_id, draft_id: ans.body.draft_id }));
    expect(kit.tts.calls.length).toBe(ttsBefore);
    c = cv(await customer.get('/api/me'));
    expect(c.questions[0]).toMatchObject({ status: 'answered' });
    expect(c.questions[0]!.answers[0]).toMatchObject({ text: 'अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं।', label: { en: "Selvam's answer · machine-translated · spoken by Greenlight" } });
    const answerAudio = await customer.get(`/api/me/audio/answer/${c.questions[0]!.answers[0]!.answer_id}`);
    expect(answerAudio.status).toBe(200);
    expect(kit.tts.calls.at(-1)).toBe('अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं।');
    log.push(`answer for Deepak: ${c.questions[0]!.answers[0]!.text}`);

    // C3 budget by voice: the intent is shown; only the tap sets it.
    const bud = await upload(customer, '/api/me/turns/audio', 'मेरे पास सात सौ रुपये हैं।');
    expect(bud.body.intent).toEqual({ kind: 'budget', amount_paise: 70000, amount_display: '₹700' });
    expect(cv(await customer.get('/api/me')).budget_paise).toBeNull();
    c = cv(await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: bud.body.intent.amount_paise }));
    expect(c.budget_paise).toBe(70000);

    // Selection by voice: intent only; the tap on "Review these" creates the snapshot.
    const sel = await upload(customer, '/api/me/turns/audio', 'ब्रेक और चेन कर दो, हॉर्न बाद में।');
    expect(sel.body.intent).toMatchObject({ kind: 'selection', labels: ['ब्रेक पैड सेट', 'चेन सेट'], deferred_labels: ['हॉर्न'] });
    expect(cv(await customer.get('/api/me')).selection).toBeNull();
    c = cv(await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: sel.body.intent.item_ids, deferred_item_ids: sel.body.intent.deferred_item_ids, basis: 'speech' }));
    expect(c.selection).toMatchObject({ status: 'ACTIVE', total_paise: 57000, basis: 'speech' });
    expect(c.selection!.review_line.en).toBe('Review what I heard. Tap Confirm only if the selection and amount are correct.');

    // Tap confirm.
    c = cv(await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: c.selection!.selection_id, expected_total_paise: 57000 }));
    expect(c.summary.total_paise).toBe(57000);

    // A6: price change -> re-confirm by taps ("Review your selection").
    const brake = c.items[0]!.item_id;
    await g.patch(`/api/cases/${caseId}/items/${brake}`).send({ command_id: cmd(), unit_price_paise: 48000 });
    c = cv(await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [brake], deferred_item_ids: [] }));
    expect(c.selection!.review_line.en).toBe('Review your selection. Tap Confirm only if the selection and amount are correct.');
    c = cv(await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: c.selection!.selection_id, expected_total_paise: 48000 }));
    expect(c.summary.total_paise).toBe(60000);
    m = mv(await g.get(`/api/cases/${caseId}`));
    expect(m.confirmed?.en).toBe('Deepak confirmed work worth ₹600');
    console.log(`B3 HTTP dialogue:\n${log.join('\n')}\nthread:\n${m.feed.map((f) => `${f.seq}. [${f.chips.join(' · ')}] ${f.text}${f.detail ? ` /// ${f.detail}` : ''}`).join('\n')}`);
  });

  it('English customer: reasons, question and answer translated to and from English', async () => {
    kit = await makeKit({}, { translate: stubTranslate({ 'அப்புறம் பார்த்துக்கலாம்': 'We can look at it later' }) });
    await login(kit);
    const g = kit.garage;
    const created = await g.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Bike', customer_language: 'en', customer_name: 'Dev' });
    const caseId = created.body.case_id as string;
    await g.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: 'horn work ஆகல' });
    let m = mv(await g.get(`/api/cases/${caseId}`));
    await g.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: m.findings[0]!.finding_id });
    m = mv(await g.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() }));
    expect(m.items[0]!.reason).toMatchObject({ status: 'ok', translated: '[en-IN] horn work ஆகல' });
    const { customer } = await customerFor(kit, caseId);
    let c = cv(await customer.get('/api/me'));
    expect(c.items[0]).toMatchObject({ label: 'Horn', reason: { text: '[en-IN] horn work ஆகல', chip: { text: 'Selvam said · machine-translated' } } });
    expect(c.speech).toBe('no_voice');
    c = cv(await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'Is the horn needed?' }));
    expect(kit.translate.calls.at(-1)).toMatchObject({ source: 'en-IN', target: 'ta-IN' });
    m = mv(await previewAndSend(g, caseId, { text: 'அப்புறம் பார்த்துக்கலாம்', question_id: c.questions[0]!.question_id }));
    c = cv(await customer.get('/api/me'));
    expect(c.questions[0]!.answers[0]!.label.text).toBe("Selvam's answer · machine-translated · spoken by Greenlight");
  });
});

describe('GL-2: speech never approves (adversarial)', () => {
  it('"हाँ", "ठीक है", "confirm", "कर दो" and a mis-heard "नहीं" leave items and the snapshot untouched', async () => {
    kit = await makeKit();
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    for (const k of ['brake_pad_set', 'chain_set']) await addItem(kit, caseId, k, 'unspecified');
    await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, caseId);
    const ids = cv(await customer.get('/api/me')).items.map((i) => i.item_id);
    const sel = cv(await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: ids, deferred_item_ids: [] })).selection!;
    const items = JSON.stringify(kit.services.store.get(caseId)!.state.items);
    for (const said of ['हाँ', 'ठीक है', 'confirm', 'कर दो', 'हाँ हाँ पक्का']) {
      const r = await upload(customer, '/api/me/turns/audio', said);
      expect(r.body.intent.kind, said).toBe('confirm_like');
    }
    expect(JSON.stringify(kit.services.store.get(caseId)!.state.items)).toBe(items);
    const c = cv(await customer.get('/api/me'));
    expect(c.selection).toMatchObject({ selection_id: sel.selection_id, status: 'ACTIVE' });
    const lines = kit.services.store.get(caseId)!.lines;
    expect(lines.some((l) => l.event.type === 'CUSTOMER_CONFIRM')).toBe(false);
    expect(lines.filter((l) => l.event.type === 'SPOKEN_HINT')).toHaveLength(5);
    // A selection intent never creates a snapshot by itself.
    const intent = await upload(customer, '/api/me/turns/audio', 'ब्रेक कर दो');
    expect(intent.body.intent.kind).toBe('selection');
    expect(cv(await customer.get('/api/me')).selection?.selection_id).toBe(sel.selection_id);
  });
});

describe('GL-18 and GL-9: answers', () => {
  it('a translated answer carrying an amount Selvam did not say is rejected: nothing reaches the customer, no audio', async () => {
    kit = await makeKit({}, { translate: stubTranslate({ 'ஹாரன் அப்புறம்': 'Horn बाद में, 250 रुपये लगेंगे' }) });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    await addItem(kit, caseId, 'horn', 'unspecified');
    await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, caseId);
    const qid = cv(await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'हॉर्न का क्या करें?' })).questions[0]!.question_id;
    const r = await kit.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: 'ஹாரன் அப்புறம்', question_id: qid });
    expect([r.status, r.body.code, r.body.category]).toEqual([422, 'TRANSLATION_REJECTED', 'guard_number']);
    expect(r.body.message).toContain('a number you did not say (250)');
    const send = await kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: 'ஹாரன் அப்புறம்', question_id: qid, preview_id: 'none' });
    expect([send.status, send.body.code]).toEqual([409, 'PREVIEW_REQUIRED']);
    expect(cv(await customer.get('/api/me')).questions[0]!.answers).toEqual([]);
    expect(kit.tts.calls).toEqual([]);
    expect(kit.services.store.get(caseId)!.lines.some((l) => l.event.type === 'ANSWER_SENT')).toBe(false);
  });

  it('a reason translation with an extra number is replaced by the template line; the mechanic sees "reason not translated"', async () => {
    kit = await makeKit({}, { translate: stubTranslate({ 'horn work ஆகல': 'Horn ख़राब है, दो सौ पचास रुपये' }) });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    await kit.garage.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: 'horn work ஆகல' });
    const f = mv(await kit.garage.get(`/api/cases/${caseId}`)).findings[0]!;
    await kit.garage.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id });
    const m = mv(await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() }));
    expect(m.items[0]!.reason).toMatchObject({ status: 'rejected', translated: null, detail: 'guard_number: 250; typed turn: corrected text', category: 'guard_number' });
    expect(m.items[0]!.reason.message).toBe('Not used: the translation contained a number you did not say (250). Prices come only from the price list.');
    const { customer } = await customerFor(kit, caseId);
    const c = cv(await customer.get('/api/me'));
    expect(c.items[0]!.reason).toBeNull();
    expect(JSON.stringify(c)).not.toContain('दो सौ पचास');
  });
});

describe('FR-M10: back-translation preview before an answer is sent', () => {
  it('Selvam checks the meaning back in Tamil; Send uses exactly the previewed Hindi; nothing reaches the customer before Send', async () => {
    kit = await makeKit({}, { translate: stubTranslate({ [A3]: 'आप brake पहले ही change कर सकते हैं।', 'आप brake पहले ही change कर सकते हैं।': 'நீங்கள் brake-ஐ ஏற்கனவே மாற்றலாம்.' }) });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    await addItem(kit, caseId, 'brake_pad_set', 'urgent');
    await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, caseId);
    const qid = cv(await customer.post('/api/me/questions').send({ command_id: cmd(), text: A2 })).questions[0]!.question_id;
    const p = await kit.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: A3, question_id: qid });
    expect(p.body).toMatchObject({ translated: 'आप brake पहले ही change कर सकते हैं।', back_translation: 'நீங்கள் brake-ஐ ஏற்கனவே மாற்றலாம்.' });
    expect(cv(await customer.get('/api/me')).questions[0]!.answers).toEqual([]);
    const callsAfterPreview = kit.translate.calls.length;
    // B5: the inversion blocks Send until Selvam explicitly overrides; the override is recorded on the answer.
    expect(p.body.check.ok).toBe(false);
    const blocked = await kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: A3, question_id: qid, preview_id: p.body.preview_id });
    expect([blocked.status, blocked.body.code]).toEqual([409, 'MEANING_CHECK']);
    await kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: A3, question_id: qid, preview_id: p.body.preview_id, override: true });
    expect(kit.translate.calls.length).toBe(callsAfterPreview);
    expect(cv(await customer.get('/api/me')).questions[0]!.answers[0]!.text).toBe('आप brake पहले ही change कर सकते हैं।');
    // A preview for other words is not reused, and no second translation is made at Send.
    const other = await kit.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: 'ஹாரன் அப்புறம்', question_id: qid });
    const callsAfterOther = kit.translate.calls.length;
    const mismatch = await kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), text: 'ஹாரன் இப்போ', question_id: qid, preview_id: other.body.preview_id });
    expect([mismatch.status, mismatch.body.code]).toEqual([409, 'PREVIEW_REQUIRED']);
    expect(kit.translate.calls.length).toBe(callsAfterOther);
  });
});

describe('DEC-58: unknown findings are never dropped', () => {
  it('an unmatched finding blocks sending until it is mapped or dismissed; both are recorded', async () => {
    kit = await makeKit();
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    const g = kit.garage;
    let m = mv(await g.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: 'silencer அடைச்சிருக்கு. horn work ஆகல. மீட்டர் லைட் போச்சு.' }));
    expect(m.findings.map((f) => [f.kind, f.text])).toEqual([
      ['match', 'horn work ஆகல'],
      ['unmatched', 'silencer அடைச்சிருக்கு'],
      ['unmatched', 'மீட்டர் லைட் போச்சு'],
    ]);
    const [horn, carb, meter] = m.findings;
    await g.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: horn!.finding_id });
    expect((await g.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() })).body.code).toBe('NEEDS_ATTENTION');
    expect((await g.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: carb!.finding_id })).body.code).toBe('FINDING_NOT_PENDING');
    m = mv(await g.post(`/api/cases/${caseId}/findings/dismiss`).send({ command_id: cmd(), finding_id: carb!.finding_id }));
    m = mv(await g.post(`/api/cases/${caseId}/findings/map`).send({ command_id: cmd(), finding_id: meter!.finding_id, key: 'headlight_bulb' }));
    expect(m.findings.map((f) => f.status)).toEqual(['accepted', 'dismissed', 'accepted']);
    expect(m.items.map((i) => [i.key, i.source_phrase])).toEqual([
      ['horn', 'horn work ஆகல'],
      ['headlight_bulb', 'மீட்டர் லைட் போச்சு'],
    ]);
    const types = kit.services.store.get(caseId)!.lines.map((l) => l.event.type);
    expect(types).toContain('FINDING_DISMISSED');
    expect((await g.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() })).status).toBe(200);
  });
});

describe('GL-13 and GL-12: audio handling and language', () => {
  it('uploaded audio is never written to disk or logged; events carry no audio', async () => {
    kit = await makeKit();
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    const r = await upload(kit.garage, `/api/cases/${caseId}/turns/audio`, A1);
    await kit.garage.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: A1, draft_id: r.body.draft_id });
    const dataDir = path.join(kit.dir, 'data');
    for (const f of readdirSync(dataDir, { recursive: true }) as string[]) {
      const full = path.join(dataDir, f);
      try {
        expect(readFileSync(full, 'utf8'), f).not.toContain(AUDIO_MARKER);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EISDIR') throw e;
      }
    }
    expect(kit.logs.join('\n')).not.toContain(AUDIO_MARKER);
    expect(JSON.stringify(kit.services.store.get(caseId)!.lines)).not.toMatch(/audio_base64|RAW-AUDIO|say:/);
  });

  it('a customer clip in another language gets "please speak Hindi", never a guess', async () => {
    kit = await makeKit();
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    await addItem(kit, caseId, 'horn', 'unspecified');
    await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, caseId);
    const r = await upload(customer, '/api/me/turns/audio', 'ஹாரன் வேலை செய்யல, என்ன பண்ணலாம்?');
    expect([r.status, r.body.code]).toEqual([422, 'UNSUPPORTED_LANGUAGE']);
    expect(r.body.message).toBe('I could not understand this language. Please speak Hindi.');
  });

  it('GL-12: customer STT auto-detects; a detected language outside the pair is refused even if the text looks Hindi', async () => {
    kit = await makeKit({}, { stt: stubStt({ detected: 'ta-IN' }) });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    await addItem(kit, caseId, 'horn', 'unspecified');
    await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, caseId);
    const r = await upload(customer, '/api/me/turns/audio', 'अन्ना फ्रंट ब्रेक पैड बहुत घिस गया है।');
    expect([r.status, r.body.code]).toEqual([422, 'UNSUPPORTED_LANGUAGE']);
    expect(kit.stt.calls[0]).toMatchObject({ mode: 'transcribe', language_code: null });
  });

  it('missing X-Command-Id is refused; a repeated upload command id does not call STT twice', async () => {
    kit = await makeKit();
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    const noId = await kit.garage.post(`/api/cases/${caseId}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Duration-Ms', '1000').send(fakeAudio('horn'));
    expect(noId.body.code).toBe('MISSING_COMMAND_ID');
    const id = cmd();
    await upload(kit.garage, `/api/cases/${caseId}/turns/audio`, 'horn work ஆகல', id);
    const afterFirst = kit.stt.calls.length; // codemix + parallel transcribe
    expect(afterFirst).toBe(2);
    await upload(kit.garage, `/api/cases/${caseId}/turns/audio`, 'horn work ஆகல', id);
    expect(kit.stt.calls).toHaveLength(afterFirst);
    const big = await kit.garage.post(`/api/cases/${caseId}/turns/audio`).set('Content-Type', 'audio/mp4').set('X-Command-Id', cmd()).set('X-Duration-Ms', '1000').send(Buffer.alloc(2_200_000));
    expect(big.status).toBe(413);
  });
});

describe('providers down (GL-8): the tap flow keeps working', () => {
  it('with STT, translation and TTS all failing, taps still reach a confirmed authorisation', async () => {
    const down = () => new ProviderError('rate_limited', 'down', 503, '{}', 3);
    kit = await makeKit({}, { stt: stubStt({ fail: down }), translate: stubTranslate({}, { fail: down }), tts: stubTts({ fail: down }) });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    const g = kit.garage;
    expect((await upload(g, `/api/cases/${caseId}/turns/audio`, A1)).body.code).toBe('PROVIDER_ERROR');
    await g.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: 'horn work ஆகல' });
    const f = mv(await g.get(`/api/cases/${caseId}`)).findings[0]!;
    await g.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id });
    await addItem(kit, caseId, 'chain_set', 'unspecified');
    const m = mv(await g.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() }));
    expect(m.items[0]!.reason.status).toBe('failed');
    const { customer } = await customerFor(kit, caseId);
    const ids = cv(await customer.get('/api/me')).items.map((i) => i.item_id);
    expect((await upload(customer, '/api/me/turns/audio', 'हॉर्न कर दो')).body.code).toBe('PROVIDER_ERROR');
    const sel = cv(await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: ids, deferred_item_ids: [] })).selection!;
    expect((await customer.get(`/api/me/selection/${sel.selection_id}/audio`)).status).toBe(503);
    const c = cv(await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: sel.selection_id, expected_total_paise: sel.total_paise }));
    expect(c.summary.total_paise).toBe(37000);
    expect(kit.services.store.get(caseId)!.lines.filter((l) => l.event.type === 'PROVIDER_FAULT').length).toBeGreaterThan(0);
  });
});

describe('spend guard with three providers (A3)', () => {
  it('mixed STT (ms) and text (chars) reservations under parallel load never exceed the cap; refusal keeps the tap flow', async () => {
    kit = await makeKit({ GL_SPEND_DAILY_PAISE: '100' });
    const guard = kit.services.spend;
    const results = await Promise.all(
      Array.from({ length: 20 }, async (_, i) => {
        const r = await guard.reserve(i % 2 === 0 ? { ms: 25_000 } : { chars: 150 });
        if (!r) return 0;
        await new Promise((res) => setTimeout(res, 5));
        await guard.commit(r, i % 2 === 0 ? 'stub/saaras:v4' : 'stub/mayura:v1');
        return r.est_paise;
      }),
    );
    expect(results.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(100);
    expect(results.filter((x) => x > 0).length).toBeGreaterThan(0);
    // Over the cap: STT is refused with PROVIDER_CAP, taps still work.
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    expect((await upload(kit.garage, `/api/cases/${caseId}/turns/audio`, A1)).body.code).toBe('PROVIDER_CAP');
    await addItem(kit, caseId, 'horn', 'unspecified');
    expect((await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() })).status).toBe(200);
    const usage = readFileSync(path.join(kit.dir, 'data', 'usage.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(usage.every((u) => Object.keys(u).every((k) => ['at', 'provider', 'chars', 'ms', 'est_paise'].includes(k)))).toBe(true);
    expect(usage.some((u) => 'ms' in u) && usage.some((u) => 'chars' in u)).toBe(true);
  });
});

describe('B3 fix 2: repeated budget taps', () => {
  it('the same amount again appends nothing; a different amount appends', async () => {
    kit = await makeKit();
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    await addItem(kit, caseId, 'horn', 'unspecified');
    await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    const { customer } = await customerFor(kit, caseId);
    await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 100000 });
    const n = ledgerLines(kit, caseId);
    const again = await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 100000 });
    expect(again.body).toMatchObject({ ok: true, unchanged: true });
    expect(ledgerLines(kit, caseId)).toBe(n);
    await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000 });
    expect(ledgerLines(kit, caseId)).toBe(n + 1);
  });
});

describe('DEC-57: translation source "transcribe"', () => {
  it('runs a parallel transcribe-mode call and translates that item\'s Tamil-script phrase, matched by key', async () => {
    const speechConfig = { ...loadSpeechConfig(), translation_source: 'transcribe' as const };
    kit = await makeKit({}, { stt: stubStt({ alt: { [A1]: A1_TRANSCRIBE } }), translate: stubTranslate(), speechConfig });
    await login(kit);
    const caseId = (await newCase(kit)).case_id;
    const g = kit.garage;
    const r = await upload(g, `/api/cases/${caseId}/turns/audio`, A1);
    expect(kit.stt.calls.map((c) => c.mode).sort()).toEqual(['codemix', 'transcribe']);
    let m = mv(await g.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: r.body.transcript, draft_id: r.body.draft_id }));
    for (const f of m.findings) m = mv(await g.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id }));
    await g.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
    expect(kit.translate.calls.filter((c) => c.source === 'ta-IN').map((c) => c.text)).toEqual([
      'ஃபிரண்ட் பிரேக் பேட் ரொம்ப தேஞ்சிருக்கு, இதை அர்ஜெண்ட் மாற்றணும்',
      'செயின் லூசாக இருக்கு, செயின் செட் மாற்றினா ரொம்ப நல்லது',
      'ஹாரன் ஒர்க் ஆகல, அதை அப்புறம் பார்த்துக்கலாம்',
    ]);
  });
});
