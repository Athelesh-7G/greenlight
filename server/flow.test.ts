// AT-2 over HTTP: the Appendix A seed scenario end to end with two cookie jars (stub TTS, no network).
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, customerView, login, makeKit, mechanicView, seededCase, type Kit } from './test-kit.ts';

let kit: Kit;
afterEach(async () => kit?.close());

describe('HTTP seed scenario (AT-2, FR-M1, FR-M5, FR-M7, FR-C3, FR-C6, FR-C7, FR-C9, FR-C11, FR-C12)', () => {
  it('mechanic adds and sends; customer budgets, selects, confirms; edit forces re-confirmation; total 600', async () => {
    kit = await makeKit();
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);

    // 1. Items from Selvam, Hindi labels and prices from the rate card; urgent chip only on brake.
    let me = customerView((await customer.get('/api/me')).body);
    expect(me.items.map((i) => [i.label, i.price_display, i.urgency_chip?.text ?? null, i.state])).toEqual([
      ['ब्रेक पैड सेट', '₹450', 'मैकेनिक ने इसे अर्जेंट बताया', 'SENT'],
      ['चेन सेट', '₹120', null, 'SENT'],
      ['हॉर्न', '₹250', null, 'SENT'],
    ]);
    expect(me.language).toBe('hi');

    // 2. Budget ₹700 -> options exactly as B1.
    me = customerView((await customer.post('/api/me/budget').send({ command_id: cmd(), amount_paise: 70000 })).body);
    expect(me.budget).toEqual({ text: 'आपका बजट 700 रुपये है।', en: 'Your budget is 700 rupees.' });
    if (me.options.kind !== 'options') throw new Error('options');
    expect(me.options.options.map((o) => o.total_paise)).toEqual([70000, 57000, 45000, 37000, 25000, 12000]);

    // 3-4. Select brake + chain with horn deferred -> review with the A5 read-back.
    const sel = await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [ids.brake, ids.chain], deferred_item_ids: [ids.horn] });
    expect(sel.status).toBe(200);
    me = customerView(sel.body);
    expect(me.selection).toMatchObject({ status: 'ACTIVE', total_paise: 57000, total_display: '₹570', over_budget: false, has_audio: true });
    expect(me.selection!.readback.text).toBe('आपने ये काम चुने हैं: ब्रेक पैड सेट 450 रुपये और चेन सेट 120 रुपये। कुल 570 रुपये। पक्का करने के लिए हरा बटन दबाइए।');
    const firstSel = me.selection!.selection_id;

    // Spoken read-back audio (stub provider) is the number-word template.
    const audio = await customer.get(`/api/me/selection/${firstSel}/audio`);
    expect(audio.status).toBe(200);
    expect(audio.headers['content-type']).toBe('audio/wav');
    expect(kit.tts.calls).toEqual(['आपने ये काम चुने हैं: ब्रेक पैड सेट चार सौ पचास रुपये और चेन सेट एक सौ बीस रुपये। कुल पाँच सौ सत्तर रुपये। पक्का करने के लिए हरा बटन दबाइए।']);

    // 5. Confirm tap with exactly what was displayed.
    me = customerView((await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: firstSel, expected_total_paise: 57000 })).body);
    expect(me.items.map((i) => i.state)).toEqual(['APPROVED', 'APPROVED', 'DEFERRED']);
    expect(me.summary.total_paise).toBe(57000);
    expect(me.banners).toContain('confirmed');
    expect(me.confirmed_notice?.text).toBe('आपने 570 रुपये के काम पक्के किए।');

    let mech = mechanicView((await kit.garage.get(`/api/cases/${caseId}`)).body);
    // B3 fix 1: the mechanic sees third-person lines; the customer's second-person text stays on the customer screen.
    expect(mech.confirmed).toMatchObject({ total_paise: 57000, en: 'Deepak confirmed work worth ₹570', ta: 'தீபக் ₹570 மதிப்புள்ள வேலைகளை உறுதி செய்தார்', customer: 'आपने 570 रुपये के काम पक्के किए।' });

    // A6: mechanic edits brake 450 -> 480 after confirmation.
    const edit = await kit.garage.patch(`/api/cases/${caseId}/items/${ids.brake}`).send({ command_id: cmd(), unit_price_paise: 48000 });
    expect(edit.status).toBe(200);
    mech = mechanicView(edit.body);
    expect(mech.items.map((i) => [i.key, i.state, i.version])).toEqual([
      ['brake_pad_set', 'REAUTH_REQUIRED', 2],
      ['chain_set', 'APPROVED', 1],
      ['horn', 'DEFERRED', 1],
    ]);
    expect(mech.summary.total_paise).toBe(12000);

    me = customerView((await customer.get('/api/me')).body);
    expect(me.banners).toContain('price_changed');
    const brake = me.items.find((i) => i.item_id === ids.brake)!;
    expect([brake.state, brake.version, brake.price_display, brake.previous_price_display, brake.selectable]).toEqual(['REAUTH_REQUIRED', 2, '₹480', '₹450', true]);
    expect(me.items.find((i) => i.item_id === ids.chain)!.state).toBe('APPROVED');
    expect(me.summary.pending_reauth.map((l) => l.price_display)).toEqual(['₹480']);
    // The old (confirmed) selection can never be confirmed again.
    const stale = await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: firstSel, expected_total_paise: 57000 });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('STALE_VIEW');

    // New review of brake v2 and confirm.
    me = customerView((await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [ids.brake], deferred_item_ids: [] })).body);
    expect(me.selection).toMatchObject({ status: 'ACTIVE', total_paise: 48000 });
    me = customerView((await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: me.selection!.selection_id, expected_total_paise: 48000 })).body);
    expect(me.summary.total_paise).toBe(60000);
    expect(me.summary.total_paise).toBeLessThanOrEqual(me.budget_paise!);
    expect(me.summary.later.map((l) => l.label)).toEqual(['हॉर्न']);
    expect(me.items.map((i) => i.state)).toEqual(['APPROVED', 'APPROVED', 'DEFERRED']);

    mech = mechanicView((await kit.garage.get(`/api/cases/${caseId}`)).body);
    expect(mech.summary.total_paise).toBe(60000);
    expect(mech.feed.map((f) => f.type)).toEqual([
      'CASE_OPENED', 'ITEM_PROPOSED', 'ITEM_PROPOSED', 'ITEM_PROPOSED', 'ITEMS_SENT', 'LINK_ISSUED', 'BUDGET_SET',
      'SELECTION_PROPOSED', 'CUSTOMER_CONFIRM', 'ITEM_EDITED', 'SELECTION_PROPOSED', 'CUSTOMER_CONFIRM',
    ]);
    console.log(`HTTP seed scenario: ${mech.feed.map((f) => `${f.seq}. [${f.chip}] ${f.text}`).join('\n')}`);
  });

  it('A6 case 1: an edit while the read-back is open stales the selection; confirm is refused and nothing is approved', async () => {
    kit = await makeKit();
    await login(kit);
    const { caseId, ids } = await seededCase(kit);
    const { customer } = await customerFor(kit, caseId);
    const me = customerView((await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [ids.brake, ids.chain], deferred_item_ids: [ids.horn] })).body);
    await kit.garage.patch(`/api/cases/${caseId}/items/${ids.brake}`).send({ command_id: cmd(), unit_price_paise: 48000 });
    const after = customerView((await customer.get('/api/me')).body);
    expect(after.selection?.status).toBe('STALE');
    expect(after.banners).toEqual(expect.arrayContaining(['stale_selection', 'price_changed']));
    const r = await customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: me.selection!.selection_id, expected_total_paise: 57000 });
    expect(r.status).toBe(409);
    expect(customerView((await customer.get('/api/me')).body).summary.total_paise).toBe(0);
  });
});
