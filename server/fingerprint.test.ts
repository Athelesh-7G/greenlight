// DEC-322: the customer view carries the ledger hash of the latest confirm tap (null before any confirm); later entries
// leave it on the confirm entry. No engine change: it is read from the ledger lines.
import { afterEach, describe, expect, it } from 'vitest';
import { addItem, cmd, customerFor, customerView, login, makeKit, seededCase, type Kit } from './test-kit.ts';

let kit: Kit | undefined;
afterEach(async () => {
  await kit?.close();
  kit = undefined;
});

describe('DEC-322 confirm_hash in the customer view', () => {
  it('null before confirm; equals the CUSTOMER_CONFIRM line hash after; later entries leave it', async () => {
    kit = await makeKit();
    await login(kit);
    const s = await seededCase(kit);
    const c = await customerFor(kit, s.caseId);
    expect(customerView((await c.customer.get('/api/me')).body).confirm_hash).toBeNull();
    const confirm = async (ids: string[], total: number) => {
      const sel = await c.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: ids, deferred_item_ids: [] });
      expect((await c.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: sel.body.view.selection.selection_id, expected_total_paise: total })).status).toBe(200);
      const lines = kit!.services.store.get(s.caseId)!.lines;
      return lines.filter((l) => l.event.type === 'CUSTOMER_CONFIRM').at(-1)!.hash;
    };
    const h1 = await confirm([s.ids.brake], 45000);
    expect(customerView((await c.customer.get('/api/me')).body).confirm_hash).toBe(h1);
    // a later entry (a new proposal after the confirm) does not move it
    await addItem(kit, s.caseId, 'horn', 'unspecified', 2);
    expect(kit.services.store.get(s.caseId)!.lines.at(-1)!.hash).not.toBe(h1);
    expect(customerView((await c.customer.get('/api/me')).body).confirm_hash).toBe(h1);
  });
});
