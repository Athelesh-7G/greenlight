// DEC-350: the price-sanity note's input (card_unit_price_paise) is a mechanic-view field read from the case's own
// rate card (depsFor/cardFor: garage or RO) at view time. It is never written to the ledger, never in the customer
// view or the receipt, and reading it changes nothing (GL-6 unchanged: prices still come from the card or a typed
// mechanic override).
import { afterEach, describe, expect, it } from 'vitest';
import { priceSanity } from '../client/src/garage/price-sanity.ts';
import { addItem, cmd, customerFor, customerView, ledgerLines, login, makeKit, mechanicView, newCase, type Kit } from './test-kit.ts';
import type { MechanicView } from './view-types.ts';

let kit: Kit | null = null;
afterEach(async () => {
  await kit?.close();
  kit = null;
});

const ledgerText = (k: Kit, id: string): string => JSON.stringify(k.services.store.get(id)?.lines ?? []);

describe('DEC-350 price-sanity note: card price in the mechanic view only, no ledger write', () => {
  it('garage case: the card price follows the item key; a 10x override flags, the ledger never holds the card price field', async () => {
    kit = await makeKit();
    await login(kit);
    const v = await newCase(kit);
    const added = await addItem(kit, v.case_id, 'brake_pad_set', 'urgent');
    const it0 = added.items[0]!;
    expect(it0.card_unit_price_paise).toBe(45_000);
    expect(priceSanity(it0.unit_price_paise, it0.card_unit_price_paise)).toBeNull();
    const p = await kit.garage.patch(`/api/cases/${v.case_id}/items/${it0.item_id}`).send({ command_id: cmd(), unit_price_paise: 450_000, expected_version: it0.version });
    expect(p.status).toBe(200);
    const it1 = mechanicView(p.body).items[0]!;
    expect(it1.unit_price_paise).toBe(450_000);
    expect(it1.price_source).toBe('mechanic_override');
    expect(it1.card_unit_price_paise).toBe(45_000);
    expect(priceSanity(it1.unit_price_paise, it1.card_unit_price_paise)).toEqual({ card_paise: 45_000, set_paise: 450_000 });

    // reading the view writes nothing
    const before = ledgerLines(kit, v.case_id);
    for (let i = 0; i < 3; i++) expect((await kit.garage.get(`/api/cases/${v.case_id}`)).status).toBe(200);
    expect(ledgerLines(kit, v.case_id)).toBe(before);
    expect(ledgerText(kit, v.case_id)).not.toContain('card_unit_price_paise');
    expect(ledgerText(kit, v.case_id)).not.toContain('price_sanity');

    // the customer view and the receipt never carry it
    expect((await kit.garage.post(`/api/cases/${v.case_id}/send`).send({ command_id: cmd(), item_ids: [it1.item_id] })).status).toBe(200);
    const { customer } = await customerFor(kit, v.case_id);
    const cv = customerView((await customer.get('/api/me')).body);
    expect(JSON.stringify(cv)).not.toContain('card_unit_price');
    const rec = await customer.get('/api/me/receipt');
    expect(JSON.stringify(rec.body)).not.toContain('card_unit_price');
  });

  it('RO case: the card price comes from the RO card (ro_membrane ₹1,800); a 1/10 price flags', async () => {
    kit = await makeKit({ GL_DOMAIN_RO: '1' });
    await login(kit);
    const r = await kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Kitchen RO', customer_language: 'hi', domain: 'ro' });
    expect(r.status).toBe(201);
    const id = r.body.case_id as string;
    const add = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: 'ro_membrane', qty: 1, urgency: 'urgent' });
    const item = (add.body.view as MechanicView).items[0]!;
    expect(item.card_unit_price_paise).toBe(180_000);
    const p = await kit.garage.patch(`/api/cases/${id}/items/${item.item_id}`).send({ command_id: cmd(), unit_price_paise: 18_000, expected_version: item.version });
    expect(p.status).toBe(200);
    const after = mechanicView(p.body).items[0]!;
    expect(priceSanity(after.unit_price_paise, after.card_unit_price_paise)).toEqual({ card_paise: 180_000, set_paise: 18_000 });
    expect(ledgerText(kit, id)).not.toContain('card_unit_price_paise');
  });
});
