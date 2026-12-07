// Finale Phase 1 (fixes 7, 8, 10): the recorded-clip path behind GL_LIVE_CLIP, the GL_PUBLIC_URL link base, and the
// Guided shortcut target. Stub providers only: no network, no spend.
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';
import { classify, guidedDemoUrl, linkBaseFor, parsePublicUrl } from './link-base.ts';
import { cmd, login, makeKit, newCase, stubStt, type Kit } from './test-kit.ts';
import type { MechanicView } from './view-types.ts';

const mv = (b: unknown) => (b as { view: MechanicView }).view;

describe('fix 7: recorded clip through the real speech-to-text path (GL_LIVE_CLIP)', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());

  it('GL_LIVE_CLIP must be 0 or 1; default off', () => {
    expect(loadConfig({}).liveClip).toBe(false);
    expect(loadConfig({ GL_LIVE_CLIP: '1' }).liveClip).toBe(true);
    expect(() => loadConfig({ GL_LIVE_CLIP: 'yes' })).toThrow(/GL_LIVE_CLIP/);
  });

  it('flag off: the route is 404, status says live_clip false, and no provider is called', async () => {
    kit = await makeKit({ GL_MODE: 'live' });
    await login(kit);
    const { case_id } = await newCase(kit);
    const st = await kit.garage.get('/api/garage/status');
    expect(st.body.live_clip).toBe(false);
    const r = await kit.garage.post(`/api/cases/${case_id}/live-clip`).send({ command_id: cmd() });
    expect(r.status).toBe(404);
    expect(r.body.code).toBe('NOT_ENABLED');
    expect(kit.stt.calls).toHaveLength(0);
  });

  it('flag on: a labelled draft only (nothing auto-submitted); the accepted turn keeps the recorded-clip provenance', async () => {
    // The real clip is an m4a; the stub cannot "hear" it, so it answers a fixed Tamil transcript (no network).
    const stt = stubStt();
    const fixed: typeof stt = { ...stt, async transcribe(_a, _m, o) {
      stt.calls.push(o);
      return { transcript: 'செயின் லூசா இருக்கு', language_code: 'ta-IN', language_probability: null };
    } };
    kit = await makeKit({ GL_MODE: 'live', GL_LIVE_CLIP: '1' }, { stt: fixed });
    await login(kit);
    const { case_id } = await newCase(kit);
    expect((await kit.garage.get('/api/garage/status')).body.live_clip).toBe(true);
    const id = cmd();
    const r = await kit.garage.post(`/api/cases/${case_id}/live-clip`).send({ command_id: id });
    expect([r.status, r.body.code]).toEqual([200, undefined]);
    expect(r.body.input).toBe('recorded_clip');
    expect(kit.stt.calls.length).toBeGreaterThan(0);
    expect(kit.stt.calls[0]).toMatchObject({ language_code: 'ta-IN' });
    const prov = r.body.provenance as Array<{ source: string; voice: string; step_id: string }>;
    expect(prov.length).toBeGreaterThan(0);
    for (const p of prov) expect(p).toMatchObject({ source: 'live', voice: 'maintainer', step_id: 'recorded-clip:a1' });
    // Nothing was submitted: the case has no turn until the mechanic accepts the reviewed text.
    const before = mv((await kit.garage.get(`/api/cases/${case_id}`)).body);
    expect(before.turns).toHaveLength(0);
    const t = await kit.garage.post(`/api/cases/${case_id}/turns`).send({ command_id: cmd(), text: 'chain loose', draft_id: id });
    expect(t.status).toBe(200);
    const turn = mv(t.body).turns[0]!;
    expect(turn.input).toBe('stt');
    expect(turn.provenance[0]).toMatchObject({ source: 'live', voice: 'maintainer' });
    expect(turn.provenance[0]!.voice_label).toMatch(/Recorded clip/);
    // Approval semantics are untouched: nothing is approved or selected by the clip.
    expect(mv(t.body).items ?? []).toHaveLength(0);
  });

  it('flag on but a guided (sample) case on the same server: 404, no provider call', async () => {
    kit = await makeKit({ GL_MODE: 'live', GL_LIVE_CLIP: '1', GL_SAMPLE_ENABLED: '1', GL_SAMPLE_AUDIO: 'off' });
    const agent = request.agent(kit.app);
    const r = await agent.post('/api/sample/start').send({ scenario_id: 'S1', command_id: cmd() });
    expect(r.status).toBe(201);
    const c = await agent.post(`/api/cases/${r.body.case_id as string}/live-clip`).send({ command_id: cmd() });
    expect(c.status).toBe(404);
    expect(kit.stt.calls).toHaveLength(0);
  });
});

describe('fix 8: GL_PUBLIC_URL link base', () => {
  it('accepts https origins and normalises a trailing slash', () => {
    expect(parsePublicUrl('https://abc.trycloudflare.com/')).toEqual({ ok: true, base: 'https://abc.trycloudflare.com' });
    expect(parsePublicUrl('  https://abc.trycloudflare.com ')).toEqual({ ok: true, base: 'https://abc.trycloudflare.com' });
    expect(parsePublicUrl('http://192.168.1.20:3000')).toEqual({ ok: true, base: 'http://192.168.1.20:3000' });
    expect(parsePublicUrl('http://localhost:3000/')).toEqual({ ok: true, base: 'http://localhost:3000' });
    expect(parsePublicUrl(undefined)).toBeNull();
    expect(parsePublicUrl('')).toBeNull();
  });

  it.each([
    ['abc.trycloudflare.com', 'absolute'],
    ['ftp://x.example', 'https'],
    ['https://user:pw@x.example', 'user name'],
    ['https://x.example/?a=1', '?'],
    ['https://x.example/#f', '?'],
    ['https://x.example/garage', 'path'],
    ['http://example.com', 'plain http'],
    ['javascript:alert(1)', 'https'],
  ])('rejects %s', (raw, why) => {
    const r = parsePublicUrl(raw);
    expect(r?.ok).toBe(false);
    if (r && !r.ok) expect(r.reason).toContain(why);
  });

  it('classifies loopback, private LAN, https and public http', () => {
    expect(classify('http://localhost:3104', 'request')).toMatchObject({ kind: 'loopback', secure: false });
    expect(classify('http://127.0.0.1:3104', 'request')).toMatchObject({ kind: 'loopback' });
    expect(classify('http://172.20.10.2:3104', 'request')).toMatchObject({ kind: 'private_lan', secure: false });
    expect(classify('http://mac.local:3104', 'request')).toMatchObject({ kind: 'private_lan' });
    expect(classify('https://abc.trycloudflare.com', 'request')).toMatchObject({ kind: 'https', secure: true });
    expect(classify('http://203.0.113.9', 'request')).toMatchObject({ kind: 'public_http' });
  });

  it('a valid GL_PUBLIC_URL always wins over the Host header', () => {
    expect(linkBaseFor('https://abc.trycloudflare.com', 'http', 'evil.example')).toMatchObject({ base: 'https://abc.trycloudflare.com', source: 'GL_PUBLIC_URL' });
    expect(linkBaseFor(null, 'http', 'localhost:3104')).toMatchObject({ base: 'http://localhost:3104', source: 'request', kind: 'loopback' });
  });

  it('config keeps a valid value and records why an invalid one is ignored (never the value)', () => {
    expect(loadConfig({ GL_PUBLIC_URL: 'https://abc.trycloudflare.com/' })).toMatchObject({ publicUrl: 'https://abc.trycloudflare.com', publicUrlError: null });
    const bad = loadConfig({ GL_PUBLIC_URL: 'https://user:secret@x.example' });
    expect(bad.publicUrl).toBeNull();
    expect(bad.publicUrlError).toMatch(/user name/);
    expect(bad.publicUrlError).not.toContain('secret');
  });

  describe('routes', () => {
    let kit: Kit;
    afterEach(async () => kit?.close());
    it('the customer link uses GL_PUBLIC_URL even when the Host header says otherwise', async () => {
      kit = await makeKit({ GL_MODE: 'live', GL_PUBLIC_URL: 'https://abc.trycloudflare.com/' });
      await login(kit);
      const { case_id } = await newCase(kit);
      const r = await kit.garage.post(`/api/cases/${case_id}/link`).set('Host', 'evil.example').send({ command_id: cmd() });
      expect(r.status).toBe(200);
      expect(r.body.link_url).toMatch(/^https:\/\/abc\.trycloudflare\.com\/c\//);
      expect(r.body.link_base).toMatchObject({ kind: 'https', source: 'GL_PUBLIC_URL' });
      const lb = await kit.garage.get('/api/garage/link-base').set('Host', 'evil.example');
      expect(lb.body).toMatchObject({ base: 'https://abc.trycloudflare.com', public_url_ignored: null });
    });
    it('without GL_PUBLIC_URL a localhost laptop gets the loopback status; an invalid value is reported as ignored', async () => {
      kit = await makeKit({ GL_MODE: 'live', GL_PUBLIC_URL: 'http://example.com' });
      await login(kit);
      const lb = await kit.garage.get('/api/garage/link-base').set('Host', 'localhost:3104');
      expect(lb.body).toMatchObject({ kind: 'loopback', source: 'request' });
      expect(lb.body.public_url_ignored).toMatch(/plain http/);
    });
  });
});

describe('fix 10: Guided shortcut target', () => {
  it('opens on the other local address so the Live garage cookie is not replaced', () => {
    expect(guidedDemoUrl('http', 'localhost:3104', 3104)).toBe('http://127.0.0.1:3104/sample');
    expect(guidedDemoUrl('http', '127.0.0.1:3104', 3104)).toBe('http://localhost:3104/sample');
    expect(guidedDemoUrl('https', 'abc.trycloudflare.com', 3104)).toBe('http://localhost:3104/sample');
    expect(guidedDemoUrl('http', '172.20.10.2:3104', 3104)).toBe('http://localhost:3104/sample');
  });

  let kit: Kit;
  afterEach(async () => kit?.close());
  it('status has guided_url only in Live with GL_SAMPLE_ENABLED=1', async () => {
    kit = await makeKit({ GL_MODE: 'live', GL_SAMPLE_ENABLED: '1' });
    await login(kit);
    expect((await kit.garage.get('/api/garage/status').set('Host', 'localhost:3104')).body.guided_url).toBe('http://127.0.0.1:3104/sample');
    await kit.close();
    kit = await makeKit({ GL_MODE: 'live', GL_SAMPLE_ENABLED: '0' });
    await login(kit);
    expect((await kit.garage.get('/api/garage/status')).body.guided_url).toBeNull();
  });
});
