// Finale Phase 4 D1 (the 7 Dec re-test): an answer sent from every gate state reaches Deepak's view, is marked sent in
// the garage view, and is written ONCE: repeat taps and a refresh during the send reuse the command id and get
// duplicate:true. Stub providers only (no network); the gate states are produced by the real screens.
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, login, makeKit, newCase, stubTranslate, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

let kit: Kit;
afterEach(async () => kit?.close());

const CLEAN_TA = 'பிரேக் இப்பவே மாத்தணும்.';
const CLEAN_HI = 'ब्रेक अभी बदलना होगा।';
const INCIDENT_TA = 'ஆமாங்க, கண்டிப்பா இன்னைக்கே மாத்தி ஆகணும். இது ரொம்ப urgent. So, வந்து நம்ம இன்னைக்கே மாத்திடலாம்.';
const SAID_TA = 'இப்படி ஓட்டினா சாகற மாதிரி ஆகும், brake இன்னைக்கே மாத்தணும்.';

const CASES: Array<{ name: string; ta: string; hi: string; back: string; warn: string[] | null; notice?: string }> = [
  { name: 'clean answer', ta: CLEAN_TA, hi: CLEAN_HI, back: CLEAN_TA, warn: null },
  { name: 'original meaning-gate warning', ta: CLEAN_TA, hi: 'ब्रेक अभी, पहले ही बदल दिया।', back: CLEAN_TA, warn: ['inversion'] },
  { name: 'added-content warning', ta: CLEAN_TA, hi: 'ब्रेक अभी बदलना होगा और साथ में पूरी गाड़ी की अच्छी तरह से जाँच भी करनी पड़ेगी क्योंकि बहुत सारे हिस्से पुराने हो गए हैं', back: CLEAN_TA, warn: ['added_content'] },
  { name: 'sensitive-wording strong warning', ta: INCIDENT_TA, hi: 'हाँ, हमें आज definitely इसे change कर देना चाहिए। यह बहुत urgent है, प्रेमालर देवरा सागरदे बटर।', back: 'ஆமாங்க, இன்னைக்கே change பண்ணனும். ரொம்ப urgent, ippu valdradu better sagaradu better.', warn: ['sensitive_added', 'script_leak'] },
  { name: 'script-leak warning', ta: CLEAN_TA, hi: 'ब्रेक अभी बदलना होगा, இப்ப।', back: CLEAN_TA, warn: ['script_leak'] },
  { name: 'neutral "as you said" notice', ta: SAID_TA, hi: 'ऐसे चलाओगे तो मौत हो सकती है, brake आज ही बदलना होगा।', back: 'இப்படி ஓட்டினா சாவு வரலாம், brake இன்னைக்கே மாத்தணும்.', warn: null, notice: 'sensitive_as_said' },
];

describe('finale Phase 4 D1: every gate state delivers the answer once', () => {
  for (const c of CASES)
    it(`${c.name}: preview${c.warn ? ', blocked without the override' : ''}, send, repeat and refresh are duplicates; Deepak's view has it`, async () => {
      kit = await makeKit({}, { translate: stubTranslate({ [c.ta]: c.hi, [c.hi]: c.back }) });
      await login(kit);
      const caseId = (await newCase(kit)).case_id;
      await kit.garage.post(`/api/cases/${caseId}/items`).send({ command_id: cmd(), key: 'battery', qty: 1, urgency: 'urgent' });
      await kit.garage.post(`/api/cases/${caseId}/send`).send({ command_id: cmd() });
      const { customer } = await customerFor(kit, caseId);
      // Deepak's selection is ACTIVE while he asks (the 7 Dec state: the phone was held on Review)
      const items = ((await customer.get('/api/me')).body.view as CustomerView).items;
      const sel = await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: items.map((i) => i.item_id), deferred_item_ids: [], basis: 'taps' });
      expect(sel.status).toBe(200);
      const qid = ((await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'बैटरी में क्या दिक्कत है?' })).body.view as CustomerView).questions[0]!.question_id;

      const p = await kit.garage.post(`/api/cases/${caseId}/answers/preview`).send({ text: c.ta, question_id: qid });
      expect(p.status).toBe(200);
      expect(p.body.check.ok).toBe(c.warn === null);
      if (c.warn) expect(p.body.check.issues.map((i: { kind: string }) => i.kind)).toEqual(c.warn);
      if (c.notice) expect(p.body.check.notices.map((n: { kind: string }) => n.kind)).toEqual([c.notice]);
      const body = { text: c.ta, question_id: qid, preview_id: p.body.preview_id };
      if (c.warn) {
        const blocked = await kit.garage.post(`/api/cases/${caseId}/answers`).send({ command_id: cmd(), ...body });
        expect([blocked.status, blocked.body.code]).toEqual([409, 'MEANING_CHECK']);
      }
      const command_id = cmd();
      const send = { command_id, ...body, ...(c.warn ? { override: true } : {}) };
      const first = await kit.garage.post(`/api/cases/${caseId}/answers`).send(send);
      expect([first.status, first.body.duplicate]).toEqual([200, false]);
      // a second tap and a refresh mid-send both reuse the stored command id
      for (let i = 0; i < 2; i++) {
        const again = await kit.garage.post(`/api/cases/${caseId}/answers`).send(send);
        expect([again.status, again.body.duplicate]).toEqual([200, true]);
      }
      const lines = kit.services.store.get(caseId)!.lines.filter((l) => l.event.type === 'ANSWER_SENT');
      expect(lines).toHaveLength(1);
      expect(lines[0]!.event.payload).toMatchObject({ translated_text: c.hi, meaning_check: { status: c.warn ? 'override' : 'passed' } });
      const me = (await customer.get('/api/me')).body.view as CustomerView;
      expect(me.selection?.status).toBe('ACTIVE');
      expect(me.questions[0]).toMatchObject({ status: 'answered' });
      expect(me.questions[0]!.answers.map((a) => a.text)).toEqual([c.hi]);
      const mv = (await kit.garage.get(`/api/cases/${caseId}`)).body.view as MechanicView;
      expect(mv.questions[0]!.answers.map((a) => [a.text, a.translated])).toEqual([[c.ta, c.hi]]);
    });
});
