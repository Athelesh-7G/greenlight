// DEC-381: the customer's urgency chip per domain. An RO ("ro-") case shows the RO wording given by native speakers on
// 11 Dec 2026; a garage case keeps the garage wording byte for byte. Checked through the real customer view (/api/me)
// in every customer language the API accepts (hi, en, te) and both domains; the Tamil template is covered in
// src/render/templates.test.ts (Tamil is not a customer language at POST /api/cases).
import { afterEach, describe, expect, it } from 'vitest';
import type { TeluguTranslator } from '../src/speech/translate-telugu.ts';
import { cmd, customerFor, login, makeKit, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

const CHIP = {
  garage: {
    en: 'Mechanic marked this urgent',
    hi: 'मैकेनिक ने इसे अर्जेंट बताया',
    te: 'ఇది అర్జెంట్ అని మెకానిక్ చెప్పారు',
  },
  ro: {
    en: 'Technician marked this urgent',
    hi: 'टेक्नीशियन ने इसे अर्जेंट बताया',
    te: 'ఇది అర్జెంట్ అని టెక్నీషియన్ చెప్పారు',
  },
} as const;
const ITEM = { garage: 'brake_pad_set', ro: 'ro_membrane' } as const;

// Items are added by tap with no reason, so nothing is translated; the stub only lets a Telugu case be created.
const noTelugu: TeluguTranslator = { label: 'stub/none', translate: async () => { throw new Error('not called'); } };

let kit: Kit | undefined;
afterEach(async () => {
  await kit?.close();
  kit = undefined;
});

describe('DEC-381: urgent chip in the customer view, every customer language x both domains', () => {
  it('RO cases show the RO wording, garage cases the garage wording; a non-urgent item has no chip', async () => {
    kit = await makeKit({ GL_DOMAIN_RO: '1', GL_TELUGU: '1' }, { telugu: noTelugu });
    await login(kit);
    for (const domain of ['garage', 'ro'] as const) {
      for (const lang of ['hi', 'en', 'te'] as const) {
        const r = await kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'Chip test', customer_language: lang, domain });
        expect(r.status, `${domain} ${lang} create`).toBe(201);
        const id = r.body.case_id as string;
        expect(id.startsWith('ro-')).toBe(domain === 'ro');
        const add = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: ITEM[domain], qty: 1, urgency: 'urgent' });
        expect(add.status, `${domain} ${lang} add`).toBe(200);
        const add2 = await kit.garage.post(`/api/cases/${id}/items`).send({ command_id: cmd(), key: domain === 'ro' ? 'ro_sediment_filter' : 'horn', qty: 1, urgency: 'can_wait' });
        expect(add2.status, `${domain} ${lang} add2`).toBe(200);
        const ids = (add2.body.view as MechanicView).items.map((i) => i.item_id);
        expect((await kit.garage.post(`/api/cases/${id}/send`).send({ command_id: cmd(), item_ids: ids })).status).toBe(200);
        const { customer } = await customerFor(kit, id);
        const v = (await customer.get('/api/me')).body.view as CustomerView;
        const urgent = v.items.find((i) => i.key === ITEM[domain])!;
        expect(urgent.urgency_chip, `${domain} ${lang}`).toEqual({ text: CHIP[domain][lang], en: CHIP[domain].en });
        expect(v.items.find((i) => i.key !== ITEM[domain])!.urgency_chip).toBeNull();
      }
    }
  });
});
