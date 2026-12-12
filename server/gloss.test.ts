// B7 Task 2: English glosses are a non-blocking display aid. Content arrives first; the gloss later; a hash+language
// cache means repeat views (and any client display-preference change, which never reaches the server) cost no call;
// a failure shows "unavailable" with a retry; nothing about a gloss can touch the ledger, a selection or a confirmation.
import { afterEach, describe, expect, it } from 'vitest';
import { ProviderError } from '../src/speech/http.ts';
import { cmd, customerFor, login, makeKit, stubTranslate, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

const TA = 'horn work ஆகல, அதை அப்புறம் பார்த்துக்கலாம்';
const cv = (b: unknown) => (b as { view: CustomerView }).view;
const mv = (b: unknown) => (b as { view: MechanicView }).view;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sentCase(kit: Kit) {
  await login(kit);
  const created = await kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Gloss bike', customer_language: 'hi', customer_name: 'Deepak' });
  const id = created.body.case_id as string;
  let m = mv((await kit.garage.post(`/api/cases/${id}/turns`).send({ command_id: cmd(), text: TA })).body);
  for (const f of m.findings.filter((x) => x.kind === 'match')) m = mv((await kit.garage.post(`/api/cases/${id}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body);
  m = mv((await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd() })).body);
  const { customer } = await customerFor(kit, id);
  return { id, m, customer };
}

function slowEnglish(table: Record<string, string>, opts: { delayMs?: number; failEnglish?: () => boolean; gate?: Promise<void> } = {}) {
  const base = stubTranslate(table);
  return Object.assign(base, {
    async translate(text: string, source: string, target: string) {
      base.calls.push({ text, source, target });
      if (target === 'en-IN') {
        if (opts.gate) await opts.gate;
        await wait(opts.delayMs ?? 0);
        if (opts.failEnglish?.()) throw new ProviderError('network', '/translate network error: ENOTFOUND', null, null, 2);
        return `EN: ${text.slice(0, 20)}`;
      }
      return table[text] ?? `[${target}] ${text}`;
    },
  });
}

describe('B7 English glosses (non-blocking display aid)', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  it('content first, gloss later: the reason shows at once with a pending gloss, then "Live · Mayura v1"', async () => {
    // The English call is held until the test releases it (deterministic: no race with the setup time under load).
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const tr = slowEnglish({ [TA]: 'हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।' }, { gate });
    kit = await makeKit({ GL_GLOSS: 'on' }, { translate: tr });
    const { customer } = await sentCase(kit);
    let c = cv((await customer.get('/api/me')).body);
    expect(c.items[0]!.reason!.text).toBe('हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।');
    expect(c.items[0]!.reason!.gloss).toMatchObject({ status: 'pending', text: null });
    release();
    await wait(100);
    c = cv((await customer.get('/api/me')).body);
    expect(c.items[0]!.reason!.gloss).toMatchObject({ status: 'ok', text: expect.stringContaining('EN:'), provenance: { label: 'Live · Mayura v1' } });
  });

  it('hash + language-pair cache: repeated views and both roles make ONE call per text; a display-preference change cannot reach the server', async () => {
    const tr = slowEnglish({ [TA]: 'हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।' });
    kit = await makeKit({ GL_GLOSS: 'on' }, { translate: tr });
    const { id, customer } = await sentCase(kit);
    await wait(100);
    const english = () => tr.calls.filter((c) => c.target === 'en-IN').length;
    const before = english();
    for (let i = 0; i < 5; i += 1) {
      await customer.get('/api/me');
      await kit.garage.get(`/api/cases/${id}`);
    }
    expect(english()).toBe(before);
    expect(before).toBe(1);
  });

  it('a failed gloss says "unavailable" and never blocks: the customer still selects, confirms and gets the receipt; retry fetches again', async () => {
    let fail = true;
    const tr = slowEnglish({ [TA]: 'हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।' }, { failEnglish: () => fail });
    kit = await makeKit({ GL_GLOSS: 'on' }, { translate: tr });
    const { id, customer } = await sentCase(kit);
    await wait(100);
    let c = cv((await customer.get('/api/me')).body);
    const g = c.items[0]!.reason!.gloss!;
    expect(g).toMatchObject({ status: 'failed', text: null, message: 'English gloss unavailable.' });
    const ledgerBefore = kit.services.store.get(id)!.lines.length;
    c = cv((await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [c.items[0]!.item_id], deferred_item_ids: [] })).body);
    c = cv((await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: c.selection!.selection_id, expected_total_paise: c.selection!.total_paise })).body);
    expect(c.summary.total_paise).toBe(25000);
    expect((await customer.get('/api/me/receipt')).status).toBe(200);
    const lines = kit.services.store.get(id)!.lines;
    expect(lines.length).toBe(ledgerBefore + 2); // selection + confirm only: a gloss never writes to the ledger
    expect(JSON.stringify(lines)).not.toContain('EN:');
    fail = false;
    expect((await customer.post('/api/me/gloss/retry').send({ hash: g.hash })).status).toBe(200);
    await wait(100);
    c = cv((await customer.get('/api/me')).body);
    expect(c.items[0]!.reason!.gloss!.status).toBe('ok');
    expect((await customer.post('/api/me/gloss/retry').send({ hash: '0'.repeat(32) })).status).toBe(404);
  });

  it('a gloss never affects consent: with the gloss shown, the ledger, the selection snapshot and the Decision Receipt contain no gloss text', async () => {
    const tr = slowEnglish({ [TA]: 'हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।' });
    kit = await makeKit({ GL_GLOSS: 'on' }, { translate: tr });
    const { id, customer } = await sentCase(kit);
    await wait(100);
    let c = cv((await customer.get('/api/me')).body);
    const gloss = c.items[0]!.reason!.gloss!;
    expect(gloss.status).toBe('ok');
    const glossText = gloss.text!;
    c = cv((await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [c.items[0]!.item_id], deferred_item_ids: [] })).body);
    expect(JSON.stringify(c.selection)).not.toContain(glossText);
    c = cv((await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: c.selection!.selection_id, expected_total_paise: c.selection!.total_paise })).body);
    expect(c.summary.total_paise).toBe(25000);
    const ledger = JSON.stringify(kit.services.store.get(id)!.lines);
    expect(ledger).not.toContain(glossText);
    expect(ledger).not.toContain(gloss.hash);
    const receipt = await customer.get('/api/me/receipt');
    expect(receipt.status).toBe(200);
    expect(JSON.stringify(receipt.body)).not.toContain(glossText);
  });

  it('the mechanic view carries the same glosses (Tamil reason, Hindi question, Tamil answer)', async () => {
    const tr = slowEnglish({ [TA]: 'हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।' });
    kit = await makeKit({ GL_GLOSS: 'on' }, { translate: tr });
    const { id, customer } = await sentCase(kit);
    await customer.post('/api/me/questions').send({ command_id: cmd(), text: 'हॉर्न बाद में चलेगा?' });
    await wait(100);
    const m = mv((await kit.garage.get(`/api/cases/${id}`)).body);
    expect(m.items[0]!.reason.gloss!.status).toBe('ok');
    expect(m.questions[0]!.gloss).toMatchObject({ status: 'ok', text: expect.stringContaining('EN:') });
  });

  it('GL_GLOSS=off: no gloss and no English call at all', async () => {
    const tr = slowEnglish({ [TA]: 'हॉर्न काम नहीं कर रहा, बाद में देख लेंगे।' });
    kit = await makeKit({ GL_GLOSS: 'off' }, { translate: tr });
    const { customer } = await sentCase(kit);
    await wait(50);
    expect(cv((await customer.get('/api/me')).body).items[0]!.reason!.gloss).toBeNull();
    expect(tr.calls.some((c) => c.target === 'en-IN')).toBe(false);
  });
});
