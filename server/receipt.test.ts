// B4 receipt API: access control, 409 before confirmation, download headers, nothing secret or audio in the export.
import { afterEach, describe, expect, it } from 'vitest';
import { verifyChain, type LedgerLine } from '../src/ledger/chain.ts';
import { checkPrintedReceipt } from '../src/render/receipt.ts';
import { AUDIO_MARKER, cmd, customerFor, login, makeKit, seededCase, type Kit } from './test-kit.ts';

let kit: Kit;
afterEach(async () => kit?.close());

async function confirmed(k: Kit) {
  const s = await seededCase(k);
  const c = await customerFor(k, s.caseId);
  await c.customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000 });
  const sel = await c.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake, s.ids.chain], deferred_item_ids: [s.ids.horn] });
  const res = await c.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: sel.body.view.selection.selection_id, expected_total_paise: 57000 });
  expect(res.status).toBe(200);
  return { ...s, ...c };
}

describe('B4 receipt API (FR-C7, GL-5, GL-13, GL-16)', () => {
  it('409 NO_CONFIRMATION before any confirmation, for both roles; has_receipt false', async () => {
    kit = await makeKit();
    await login(kit);
    const s = await seededCase(kit);
    const c = await customerFor(kit, s.caseId);
    const me = await c.customer.get('/api/me/receipt');
    expect(me.status).toBe(409);
    expect(me.body.code).toBe('NO_CONFIRMATION');
    expect(me.body.message).toMatch(/Nothing has been confirmed yet/);
    expect((await c.customer.get('/api/me/receipt.json')).status).toBe(409);
    expect((await kit.garage.get(`/api/cases/${s.caseId}/receipt`)).status).toBe(409);
    expect((await c.customer.get('/api/me')).body.view.has_receipt).toBe(false);
    expect((await kit.garage.get(`/api/cases/${s.caseId}`)).body.view.has_receipt).toBe(false);
  });

  it('after confirm: both roles get the same recomputed receipt; has_receipt true', async () => {
    kit = await makeKit();
    await login(kit);
    const r = await confirmed(kit);
    const me = await r.customer.get('/api/me/receipt');
    expect(me.status).toBe(200);
    expect(me.headers['cache-control']).toBe('no-store');
    const g = await kit.garage.get(`/api/cases/${r.caseId}/receipt`);
    expect(g.status).toBe(200);
    expect(me.body.receipt.total_paise).toBe(57000);
    expect(me.body.receipt.authorised.map((l: { key: string }) => l.key)).toEqual(['brake_pad_set', 'chain_set']);
    expect(me.body.receipt.later.map((l: { key: string }) => l.key)).toEqual(['horn']);
    expect(g.body.receipt.verification).toEqual(me.body.receipt.verification);
    expect((await r.customer.get('/api/me')).body.view.has_receipt).toBe(true);
    expect((await kit.garage.get(`/api/cases/${r.caseId}`)).body.view.has_receipt).toBe(true);
  });

  it('download: attachment + no-store; the file verifies standalone and matches its printed receipt', async () => {
    kit = await makeKit();
    await login(kit);
    const r = await confirmed(kit);
    for (const res of [await r.customer.get('/api/me/receipt.json'), await kit.garage.get(`/api/cases/${r.caseId}/receipt.json`)]) {
      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toMatch(/^attachment; filename="greenlight-record-[A-Za-z0-9_-]+\.json"$/);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['content-type']).toMatch(/application\/json/);
      const file = JSON.parse(res.text) as { format: string; receipt: unknown; events: LedgerLine[] };
      expect(file.format).toBe('greenlight-receipt/1');
      expect(verifyChain(file.events).ok).toBe(true);
      expect(file.events).toHaveLength(kit.services.store.get(r.caseId)!.lines.length);
      expect(checkPrintedReceipt(file.receipt, file.events)).toEqual({ ok: true, mismatches: [] });
    }
  });

  it('the export holds no token, cookie, passcode or audio', async () => {
    kit = await makeKit();
    await login(kit);
    const r = await confirmed(kit);
    const res = await r.customer.get('/api/me/receipt.json');
    const text = res.text;
    expect(text).not.toContain(r.token);
    expect(text).not.toContain(AUDIO_MARKER);
    for (const cookie of [...(r.customer as unknown as { jar: { getCookies(o: unknown): { value: string }[] } }).jar.getCookies({ domain: '127.0.0.1', path: '/', secure: false, script: false })]) {
      if (cookie.value.length > 8) expect(text).not.toContain(cookie.value);
    }
    const keys: string[] = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (keys.push(k), walk(x));
    };
    walk(JSON.parse(text));
    expect(keys.filter((k) => /audio|token|cookie|passcode|secret|session/i.test(k))).toEqual([]);
  });

  it('a customer sees only its own case; no customer route takes a case id', async () => {
    kit = await makeKit();
    await login(kit);
    const a = await confirmed(kit);
    const b = await confirmed(kit);
    const ra = await a.customer.get('/api/me/receipt');
    const rb = await b.customer.get('/api/me/receipt');
    expect(ra.body.receipt.case_id).toBe(a.caseId);
    expect(rb.body.receipt.case_id).toBe(b.caseId);
    // the customer cookie cannot use the garage route for the other case
    expect([401, 403]).toContain((await a.customer.get(`/api/cases/${b.caseId}/receipt`)).status);
    expect((await a.customer.get(`/api/me/receipt?case_id=${b.caseId}`)).body.receipt.case_id).toBe(a.caseId);
  });

  it('no session -> 401; garage route needs the garage login; unknown case -> 404', async () => {
    kit = await makeKit();
    const anon = (await import('supertest')).default.agent(kit.app);
    expect((await anon.get('/api/me/receipt')).status).toBe(401);
    expect((await anon.get('/api/cases/cdeadbeef/receipt')).status).toBe(401);
    await login(kit);
    expect((await kit.garage.get('/api/cases/cdeadbeef00000000/receipt')).status).toBe(404);
  });

  it('rate-limited per session', async () => {
    kit = await makeKit();
    await login(kit);
    const r = await confirmed(kit);
    const statuses: number[] = [];
    for (let i = 0; i < 32; i += 1) statuses.push((await r.customer.get('/api/me/receipt')).status);
    expect(statuses.slice(0, 30).every((st) => st === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });

  it('after a price edit the receipt lists the voided approval and the pending line outside the total (GL-3, GL-5)', async () => {
    kit = await makeKit();
    await login(kit);
    const r = await confirmed(kit);
    await kit.garage.patch(`/api/cases/${r.caseId}/items/${r.ids.brake}`).send({ command_id: cmd(), unit_price_paise: 48000 });
    const g = await kit.garage.get(`/api/cases/${r.caseId}/receipt`);
    expect(g.body.receipt.total_paise).toBe(12000);
    expect(g.body.receipt.pending.map((l: { key: string; unit_price_paise: number }) => [l.key, l.unit_price_paise])).toEqual([['brake_pad_set', 48000]]);
    expect(g.body.receipt.history[0]).toMatchObject({ key: 'brake_pad_set', version: 1, status: 'voided', voided: { reason: 'edited', change: { kind: 'price', to_paise: 48000 } } });
  });
});
