// DEC-230/231: the RO service domain. POST /api/cases takes `domain` only with GL_DOMAIN_RO=1; the server picks the
// "ro-" prefix; an RO case uses the RO card for items, intents, the rate-card list and the receipt. Flag off: the
// route is unchanged (strict body). Keyless Sample mode: an ro- case counts as a sample case like every case there.
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, login, makeKit, newCase, type Kit } from './test-kit.ts';
import type { MechanicView } from './view-types.ts';

const create = (kit: Kit, extra: Record<string, unknown>) => kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Kitchen RO', customer_language: 'hi', ...extra });

describe('RO service domain (DEC-230, DEC-231)', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  it('flag off: `domain` is rejected (strict body), cases stay "c" garage cases, /api/rate-card is the garage card', async () => {
    kit = await makeKit();
    await login(kit);
    expect((await create(kit, { domain: 'ro' })).status).toBe(400);
    expect((await create(kit, { domain: 'garage' })).status).toBe(400);
    const v = await newCase(kit);
    expect(v.case_id).toMatch(/^c[0-9a-f]{15}$/);
    const card = (await kit.garage.get('/api/rate-card')).body as { items: Array<{ key: string }> };
    expect(card.items.some((i) => i.key === 'brake_pad_set')).toBe(true);
  });

  it('GL_DOMAIN_RO=1: an ro- case uses the RO card everywhere and refuses garage keys', async () => {
    kit = await makeKit({ GL_DOMAIN_RO: '1' });
    await login(kit);
    const r = await create(kit, { domain: 'ro' });
    expect(r.status).toBe(201);
    const id = r.body.case_id as string;
    expect(id).toMatch(/^ro-[0-9a-f]{15}$/);
    const card = (await kit.garage.get(`/api/rate-card?case_id=${id}`)).body as { items: Array<{ key: string }> };
    expect(card.items.length).toBeGreaterThan(0);
    expect(card.items.every((i) => i.key.startsWith('ro_'))).toBe(true);
    expect((await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'brake_pad_set', qty: 1, urgency: 'unspecified' })).body.code).toBe('UNKNOWN_KEY');
    const add = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'ro_membrane', qty: 1, urgency: 'urgent' });
    expect(add.status).toBe(200);
    const item = (add.body.view as MechanicView).items[0]!;
    expect(item.key).toBe('ro_membrane');
    expect((await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd(), item_ids: [item.item_id] })).status).toBe(200);
    const { customer } = await customerFor(kit, id);
    expect(((await customer.get('/api/me')).body.view as { domain?: string }).domain).toBe('ro');
    // DEC-236 follow-up: the customer view uses the RO fixed templates (technician Murugan, water purifier)
    const roTexts = ((await customer.get('/api/me')).body.view as { texts: { greeting: { text: string; en: string }; reason_chip: { en: string } } }).texts;
    expect(roTexts.greeting.en).toBe('Murugan has checked your water purifier. Tap to listen.');
    expect(roTexts.greeting.text).toContain('मुरुगन');
    expect(roTexts.reason_chip.en).toBe('Murugan said · machine-translated');
    // a Hindi selection by RO alias goes through the RO card's Hindi aliases
    const intent = await customer.post('/api/me/understand').send({ text: 'मेम्ब्रेन बदल दो' });
    expect(intent.body.intent).toMatchObject({ kind: 'selection', item_ids: [item.item_id], labels_en: ['RO membrane'] });
    // the receipt names the item from the RO card
    const sel = await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [item.item_id], deferred_item_ids: [] });
    expect(sel.status).toBe(200);
    const active = sel.body.view.selection as { selection_id: string; total_paise: number };
    expect((await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: active.selection_id, expected_total_paise: active.total_paise })).status).toBe(200);
    const receipt = (await kit.garage.get(`/api/cases/${id}/receipt`)).body.receipt as { authorised: Array<{ key: string; names: { en: string } }> };
    expect(receipt.authorised.map((l) => [l.key, l.names.en])).toEqual([['ro_membrane', 'RO membrane']]);
    // /verify (browser logic) picks the RO card from the "ro-" prefix and recomputes the same receipt
    const file = JSON.parse((await kit.garage.get(`/api/cases/${id}/receipt.json`)).text) as unknown;
    // (a non-literal specifier: the server tsconfig does not type the client's JSON imports; the client tsconfig does)
    const VERIFY: string = '../client/src/verify/verify-logic.ts';
    type Report = { kind: string; receipt?: { authorised: Array<{ names: { hi: string } }> } | null; printed?: { ok: boolean } };
    const { verifyRecord } = (await import(VERIFY)) as { verifyRecord: (f: unknown) => Promise<Report> };
    const report = await verifyRecord(file);
    expect(report.kind).toBe('valid');
    expect(report.receipt?.authorised.map((l) => l.names.hi)).toEqual(['आरओ मेम्ब्रेन']);
    expect(report.printed?.ok).toBe(true);
    // garage case beside it still gets the garage card
    const g = await create(kit, {});
    expect(g.body.case_id).toMatch(/^c/);
    const gc = await customerFor(kit, g.body.case_id as string);
    expect('domain' in (await gc.customer.get('/api/me')).body.view).toBe(false);
    expect(((await gc.customer.get('/api/me')).body.view as { texts: { greeting: { en: string } } }).texts.greeting.en).toMatch(/^Selvam/);
    expect((await kit.garage.post(`/api/cases/${g.body.case_id}/items`).send({ command_id: cmd(), key: 'ro_membrane', qty: 1, urgency: 'unspecified' })).body.code).toBe('UNKNOWN_KEY');
  });

  it('keyless Sample mode with GL_DOMAIN_RO=1: an ro- case is created, counts as a sample case, and keeps the RO card', async () => {
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '', GL_DOMAIN_RO: '1' });
    expect(kit.services.config.mode).toBe('sample');
    const r = await create(kit, { domain: 'ro' });
    expect(r.status).toBe(201);
    const id = r.body.case_id as string;
    expect(kit.services.isSampleCase(id)).toBe(true);
    expect((r.body.view as MechanicView & { mode?: string }).mode).toBe('sample');
    expect((await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'ro_membrane', qty: 1, urgency: 'unspecified' })).status).toBe(200);
    expect(kit.services.cardFor(id).pack?.id).toBe('ro');
  });
});
