// SSE (FR-S1), read-back audio and the spend guard (A3), retention and deletion, UI-locale independence (A1).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ProviderError } from '../src/speech/http.ts';
import { cmd, customerFor, login, makeKit, PASSCODE, seededCase, stubTts, type Kit } from './test-kit.ts';
import type { CustomerView } from './view-types.ts';

let kit: Kit;
afterEach(async () => kit?.close());

/** Opens an SSE stream over real HTTP and collects parsed `view` events. */
async function openStream(base: string, url: string, cookie: string) {
  const ctrl = new AbortController();
  const res = await fetch(`${base}${url}`, { headers: { cookie }, signal: ctrl.signal });
  const views: Array<{ revision: number; [k: string]: unknown }> = [];
  const raw: string[] = [];
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const pump = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buf += decoder.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          raw.push(block);
          const data = block.split('\n').find((l) => l.startsWith('data: '));
          if (block.includes('event: view') && data) views.push(JSON.parse(data.slice(6)) as never);
        }
      }
    } catch {
      /* aborted */
    }
  })();
  return {
    res,
    views,
    raw,
    async waitFor(pred: (v: { revision: number; [k: string]: unknown }) => boolean, ms = 2000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const v = views.find(pred);
        if (v) return v;
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error(`no matching view; got revisions ${views.map((v) => v.revision).join(',')}`);
    },
    close() {
      ctrl.abort();
      return pump;
    },
  };
}

function cookieOf(setCookie: string | string[] | undefined, name: string): string {
  const all = Array.isArray(setCookie) ? setCookie : [String(setCookie)];
  const c = all.find((x) => x.startsWith(`${name}=`))!;
  return c.split(';')[0]!;
}

describe('SSE (FR-S1)', () => {
  it('both sides receive the full view on connect and after every ledger append; a reconnect gets the current view', async () => {
    kit = await makeKit();
    const server = kit.app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const loginRes = await fetch(`${base}/api/garage/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: PASSCODE }) });
      const garageCookie = cookieOf(loginRes.headers.getSetCookie(), 'gl_garage');
      await login(kit);
      const { caseId, ids } = await seededCase(kit);
      const { token } = await customerFor(kit, caseId);
      const exch = await fetch(`${base}/c/${token}`, { redirect: 'manual' });
      const custCookie = cookieOf(exch.headers.getSetCookie(), 'gl_customer');

      const mech = await openStream(base, `/api/cases/${caseId}/stream`, garageCookie);
      const cust = await openStream(base, '/api/me/stream', custCookie);
      expect(mech.res.headers.get('content-type')).toMatch(/text\/event-stream/);
      const m0 = await mech.waitFor(() => true);
      const c0 = await cust.waitFor(() => true);
      expect(m0.role).toBe('mechanic');
      expect(c0.role).toBe('customer');

      const post = (url: string, body: unknown) => fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: custCookie }, body: JSON.stringify(body) });
      await post('/api/me/budget', { command_id: cmd(), amount_paise: 70000 });
      const c1 = await cust.waitFor((v) => v.revision > c0.revision);
      const m1 = await mech.waitFor((v) => v.revision > m0.revision);
      expect((c1 as unknown as CustomerView).budget_paise).toBe(70000);
      expect(m1.budget_paise).toBe(70000);

      await post('/api/me/selection', { command_id: cmd(), item_ids: [ids.brake], deferred_item_ids: [] });
      await mech.waitFor((v) => v.revision > m1.revision && (v as { selection?: { status: string } }).selection?.status === 'ACTIVE');

      // The token never travels over SSE.
      expect([...mech.raw, ...cust.raw].join('\n')).not.toContain(token);
      console.log(`sample SSE (customer, truncated): ${cust.raw[1]?.slice(0, 400)}`);
      await cust.close();

      // Reconnect: the first message is the current view (catch-up by refetch).
      const again = await openStream(base, '/api/me/stream', custCookie);
      const r0 = await again.waitFor(() => true);
      expect(r0.revision).toBe(kit.services.store.get(caseId)!.state.event_count);
      expect((r0 as unknown as CustomerView).selection?.status).toBe('ACTIVE');
      await again.close();
      await mech.close();
    } finally {
      kit.services.stop();
      await new Promise((r) => server.close(r));
    }
  });
});

describe('read-back audio (DEC-37) and spend guard (A3)', () => {
  async function reviewing(k: Kit) {
    await login(k);
    const s = await seededCase(k);
    const c = await customerFor(k, s.caseId);
    const sel = await c.customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake, s.ids.chain], deferred_item_ids: [s.ids.horn] });
    return { ...s, ...c, selectionId: sel.body.view.selection.selection_id as string };
  }

  it('is cached in memory, never written to disk, and logged to usage.jsonl without case data', async () => {
    kit = await makeKit();
    const r = await reviewing(kit);
    const a = await r.customer.get(`/api/me/selection/${r.selectionId}/audio`);
    const b = await r.customer.get(`/api/me/selection/${r.selectionId}/audio`);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.headers['cache-control']).toBe('no-store');
    expect(kit.tts.calls).toHaveLength(1);
    const dataDir = path.join(kit.dir, 'data');
    const files = readdirSync(dataDir, { recursive: true }) as string[];
    expect(files.some((f) => /\.(wav|mp3|ogg)$/.test(f))).toBe(false);
    const usage = readFileSync(path.join(dataDir, 'usage.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(usage).toHaveLength(1);
    expect(Object.keys(usage[0]!).sort()).toEqual(['at', 'chars', 'est_paise', 'provider']);
    expect(usage[0]).toMatchObject({ provider: 'stub/bulbul:v4-flash', chars: kit.tts.calls[0]!.length, est_paise: Math.ceil(kit.tts.calls[0]!.length / 10) * 2 });
    console.log(`usage.jsonl line: ${JSON.stringify(usage[0])}`);
    expect(JSON.stringify(usage)).not.toContain(r.caseId);
  });

  it('serves byte ranges (iOS Safari media requests)', async () => {
    kit = await makeKit();
    const r = await reviewing(kit);
    const part = await r.customer.get(`/api/me/selection/${r.selectionId}/audio`).set('Range', 'bytes=0-3');
    expect(part.status).toBe(206);
    expect(part.headers['content-range']).toMatch(/^bytes 0-3\/\d+$/);
    expect(part.headers['accept-ranges']).toBe('bytes');
  });

  it('a provider error leaves confirm possible and the view says audio is unavailable', async () => {
    kit = await makeKit({}, { tts: stubTts({ fail: () => new ProviderError('rate_limited', 'busy', 503, '{}', 3) }) });
    const r = await reviewing(kit);
    const a = await r.customer.get(`/api/me/selection/${r.selectionId}/audio`);
    expect(a.status).toBe(503);
    expect(a.body.code).toBe('PROVIDER_ERROR');
    const ok = await r.customer.post('/api/me/confirm').send({ command_id: cmd(), selection_id: r.selectionId, expected_total_paise: 57000 });
    expect(ok.status).toBe(200);
    // A failed call is released, not charged.
    expect(existsSync(path.join(kit.dir, 'data', 'usage.jsonl'))).toBe(false);
  });

  it('without a key the read-back is text only (speech key_not_set; GL_MODE=live, so no sample replay)', async () => {
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: PASSCODE, GL_MODE: 'live' });
    const r = await reviewing(kit);
    const me = (await r.customer.get('/api/me')).body.view as CustomerView;
    expect(me.speech).toBe('key_not_set');
    expect(me.selection?.has_audio).toBe(false);
    expect((await r.customer.get(`/api/me/selection/${r.selectionId}/audio`)).body.code).toBe('KEY_NOT_SET');
  });

  it('over the cap the call is refused with PROVIDER_CAP and the view shows speech paused', async () => {
    kit = await makeKit({ GL_SPEND_DAILY_PAISE: '1' });
    const r = await reviewing(kit);
    const a = await r.customer.get(`/api/me/selection/${r.selectionId}/audio`);
    expect(a.status).toBe(503);
    expect(a.body.code).toBe('PROVIDER_CAP');
    expect(kit.tts.calls).toHaveLength(0);
    const me = (await r.customer.get('/api/me')).body.view as CustomerView;
    expect(me.speech).toBe('paused');
    const mech = (await kit.garage.get(`/api/cases/${r.caseId}`)).body.view;
    expect(mech.speech).toBe('paused');
    expect(mech).not.toHaveProperty('spend');
    expect(a.body.message).toBe('Live speech is paused on this server');
    expect(kit.services.config.spendCapTotalPaise).toBe(100_000);
  });

  it('20 parallel reservations never exceed the cap (atomic reserve)', async () => {
    kit = await makeKit({ GL_SPEND_DAILY_PAISE: '100' }, { tts: stubTts({ delayMs: 20 }) });
    const guard = kit.services.spend;
    const results = await Promise.all(
      Array.from({ length: 20 }, async () => {
        const res = await guard.reserve({ chars: 150 }); // 30 paise each; cap 100 paise
        if (!res) return 0;
        await new Promise((r) => setTimeout(r, 10));
        await guard.commit(res, 'stub/bulbul:v4-flash');
        return res.est_paise;
      }),
    );
    const accepted = results.reduce((s, x) => s + x, 0);
    expect(accepted).toBeLessThanOrEqual(100);
    expect(results.filter((x) => x > 0)).toHaveLength(3);
    expect(guard.totals().today_paise).toBe(accepted);
  });

  it('the TTS rate limit is 10 provider calls per minute per case', async () => {
    kit = await makeKit();
    const r = await reviewing(kit);
    const codes: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      kit.services.audio.clearCache(); // force a provider call each time; cache hits are not rate limited
      codes.push((await r.customer.get(`/api/me/selection/${r.selectionId}/audio`)).status);
    }
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });
});

describe('retention and deletion', () => {
  it('cases older than GL_RETENTION_DAYS are deleted with their tokens; usage.jsonl is kept', async () => {
    let now = new Date('2026-11-28T10:00:00Z');
    kit = await makeKit({}, { now: () => now });
    await login(kit);
    const old = await seededCase(kit);
    const { customer } = await customerFor(kit, old.caseId);
    const sel = await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [old.ids.brake], deferred_item_ids: [] });
    await customer.get(`/api/me/selection/${sel.body.view.selection.selection_id}/audio`);
    now = new Date('2026-12-04T10:00:00Z');
    await login(kit); // the 12 h garage session has expired by now
    const fresh = await seededCase(kit);
    now = new Date('2026-12-05T10:00:01Z'); // old case is 7 days + 1 s old
    const removed = await kit.services.runRetention();
    expect(removed).toEqual([old.caseId]);
    const dataDir = path.join(kit.dir, 'data');
    expect(existsSync(path.join(dataDir, 'cases', `${old.caseId}.jsonl`))).toBe(false);
    expect(existsSync(path.join(dataDir, 'cases', `${fresh.caseId}.jsonl`))).toBe(true);
    expect(readFileSync(path.join(dataDir, 'tokens.json'), 'utf8')).not.toContain(old.caseId);
    expect((await customer.get('/api/me')).status).toBe(401);
    expect(existsSync(path.join(dataDir, 'usage.jsonl'))).toBe(true);
  });

  it('deleting a case removes its ledger, tokens, sessions and cached audio', async () => {
    kit = await makeKit();
    await login(kit);
    const s = await seededCase(kit);
    const { customer } = await customerFor(kit, s.caseId);
    const sel = await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake], deferred_item_ids: [] });
    await customer.get(`/api/me/selection/${sel.body.view.selection.selection_id}/audio`);
    expect(kit.services.audio.cachedFor(s.caseId)).toBe(1);
    expect((await kit.garage.delete(`/api/cases/${s.caseId}`).send({ command_id: cmd() })).status).toBe(200);
    expect(kit.services.audio.cachedFor(s.caseId)).toBe(0);
    expect(existsSync(path.join(kit.dir, 'data', 'cases', `${s.caseId}.jsonl`))).toBe(false);
    expect(readFileSync(path.join(kit.dir, 'data', 'tokens.json'), 'utf8')).not.toContain(s.caseId);
    expect((await customer.get('/api/me')).status).toBe(401);
    expect((await kit.garage.get(`/api/cases/${s.caseId}`)).status).toBe(404);
  });
});

describe('UI locale is client-only (A1)', () => {
  it('no API accepts a UI locale; the spoken text depends only on customer_language', async () => {
    kit = await makeKit();
    await login(kit);
    const s = await seededCase(kit);
    const { customer } = await customerFor(kit, s.caseId);
    const sel = await customer.post('/api/me/selection').send({ command_id: cmd(), item_ids: [s.ids.brake], deferred_item_ids: [] });
    const id = sel.body.view.selection.selection_id as string;
    const lines = kit.services.store.get(s.caseId)!.lines.length;
    await customer.get(`/api/me/selection/${id}/audio?ui_locale=en`).set('Accept-Language', 'en');
    expect(kit.tts.calls.at(-1)).toMatch(/^आपने ये काम चुने हैं: ब्रेक पैड सेट चार सौ पचास रुपये।/);
    const me = (await customer.get('/api/me?ui_locale=en').set('Accept-Language', 'en')).body.view as CustomerView;
    expect(me.language).toBe('hi');
    expect(me.selection?.readback.text).toContain('आपने ये काम चुने हैं');
    expect(me.selection?.readback.en).toBe('You selected: Brake pad set (front) 450 rupees. Total 450 rupees. Tap the green button to confirm.');
    expect(kit.services.store.get(s.caseId)!.lines.length).toBe(lines);
  });
});
