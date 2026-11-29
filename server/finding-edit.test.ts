// B8 regression (found by the guided-demo browser check): after Selvam edits the price of an item he accepted from a
// finding, the finding stays accepted. Before the fix it showed as pending again, blocked "Send" for new items and
// could be accepted a second time (a duplicate item).
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, makeKit, type Kit } from './test-kit.ts';
import type { MechanicView } from './view-types.ts';

describe('an edited item keeps its finding accepted (B8)', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());
  it('edit price after accept: no pending finding, no second accept, send not blocked', async () => {
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '' });
    const caseId = (await kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Bike', customer_language: 'hi', customer_name: 'Deepak' })).body.case_id as string;
    let m = (await kit.garage.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: 'front brake pad ரொம்ப தேஞ்சிருக்கு, இதை urgent மாற்றணும்.' })).body.view as MechanicView;
    const f = m.findings[0]!;
    m = (await kit.garage.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id })).body.view as MechanicView;
    const item = m.items[0]!;
    m = (await kit.garage.patch(`/api/cases/${caseId}/items/${item.item_id}`).send({ command_id: cmd(), unit_price_paise: 48000, expected_version: item.version })).body.view as MechanicView;
    expect(m.items[0]!.unit_price_paise).toBe(48000);
    expect(m.findings.find((x) => x.finding_id === f.finding_id)!.status).toBe('accepted');
    expect(m.unresolved).toBe(0);
    const again = await kit.garage.post(`/api/cases/${caseId}/findings/accept`).send({ command_id: cmd(), finding_id: f.finding_id });
    expect(again.status).toBeGreaterThanOrEqual(400);
    const after = (await kit.garage.get(`/api/cases/${caseId}`)).body.view as MechanicView;
    expect(after.items.filter((i) => i.state !== 'REMOVED')).toHaveLength(1);
  });
});
