// DEC-404: GL_GARAGE_OPEN=1 (with both spend caps) opens the mechanic workspace without a passcode on a Live server.
// Customer links, their tokens, and the spend caps are unchanged.
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { cmd, customerFor, type Kit, makeKit } from './test-kit.ts';

let kit: Kit;
afterEach(async () => kit?.close());
const OPEN = { GL_MODE: 'live', GARAGE_PASSCODE: '', GL_GARAGE_OPEN: '1', GL_SPEND_DAILY_PAISE: '5000', GL_SPEND_TOTAL_PAISE: '9000' };

describe('DEC-404: open garage on the hosted demo', () => {
  it('no login: status says so, cases work without a session, /api/config carries garageOpen', async () => {
    kit = await makeKit(OPEN);
    const anon = request.agent(kit.app);
    expect((await anon.get('/api/garage/status')).body).toMatchObject({ login_required: false, logged_in: true, configured: true });
    expect((await anon.get('/api/config')).body.garageOpen).toBe(true);
    const r = await anon.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'x', customer_language: 'hi' });
    expect(r.status).toBe(201);
    expect(kit.services.config.spendCapDailyPaise).toBe(5000);
  });
  it('customer routes still need the link token', async () => {
    kit = await makeKit(OPEN);
    const id = (await kit.garage.post('/api/cases').send({ command_id: cmd(), vehicle_label: 'x', customer_language: 'hi' })).body.case_id as string;
    expect((await request(kit.app).get('/api/me')).status).toBe(401);
    const { customer } = await customerFor(kit, id);
    expect((await customer.get('/api/me')).status).toBe(200);
  });
  it('without the flag, a key without a passcode still locks the garage', async () => {
    kit = await makeKit({ GL_MODE: 'live', GARAGE_PASSCODE: '' });
    expect((await request(kit.app).get('/api/garage/status')).body).toMatchObject({ configured: false, login_required: true });
    expect((await request(kit.app).get('/api/cases')).status).toBe(503);
  });
});
