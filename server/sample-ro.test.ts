// DEC-375: the RO guided scene plumbing (R1 shape) with a self-contained fixture library: RO scenes load from
// samples/scenarios/ro/, run on "ro-s-<scene>-<hash>" cases (RO card, Murugan greeting), are offered only once their
// findings clip is recorded, and the garage scenes are unchanged.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { audioSha, emptyManifest, libraryFrom, sttKey, type Manifest } from '../src/speech/recorded.ts';
import { isSampleCaseId, loadScenarios, sampleCaseId, scenarioIdOf } from './sample.ts';
import { cmd, makeKit, type Kit } from './test-kit.ts';
import type { CustomerView, MechanicView } from './view-types.ts';

const R1 = path.resolve('samples/scenarios/ro/R1.json');
const TRANSCRIPT = 'அக்கா, RO membrane ரொம்ப அடைச்சிருக்கு, தண்ணி ரொம்ப மெதுவா வருது, இதை உடனே மாத்தணும். ஸ்பன் ஃபில்டர் அழுக்கா இருக்கு, அதை அப்புறம் மாத்திக்கலாம். இன்னைக்கு சர்வீஸ் விசிட் சார்ஜ் மட்டும் இருக்கு.';
const CLIP = Buffer.from('maintainer RO m4a bytes (fixture)');
const META = { captured_at: '2026-12-11T06:00:00.000Z', scenario_id: 'RT' };
const stt = (mode: string, keyterms: boolean) => ({ hash: sttKey(audioSha(CLIP), { model: 'saaras:v4', mode, language_code: 'ta-IN', keyterms }), audio_sha256: audioSha(CLIP), model: 'saaras:v4', mode, language_code: 'ta-IN', keyterms, keyterms_count: keyterms ? 10 : 0, transcript: TRANSCRIPT, detected_language: 'ta-IN', language_probability: 0.9, voice: 'maintainer' as const, ...META, step_id: 'findings' });
function fixture(): Manifest {
  const m = emptyManifest();
  m.clips.push({ clip_id: 'rt-findings', audio_sha256: audioSha(CLIP), mime: 'audio/mp4', duration_ms: 12000, voice: 'maintainer', file: 'samples/ro/rt.m4a', committed: true, text: null, ...META, step_id: 'findings' });
  m.stt.push(stt('codemix', false), stt('transcribe', true));
  return m;
}
const scene = (id: string, clip: string) => ({ id, order: 1, title: `RO ${id}`, summary: 'fixture', vehicle_label: 'Kitchen RO purifier', customer_name: 'Priya', customer_name_ta: 'ப்ரியா', customer_language: 'hi', findings_clip: { clip_id: clip, file: `samples/ro/${clip}.m4a`, voice: 'maintainer' }, answer: null, customer_lines: [], texts: [], price_edit: null, note: null });
const garageScene = { ...scene('T1', 't1-findings'), title: 'Garage T1', vehicle_label: 'Test bike', customer_name: 'Deepak', customer_name_ta: 'தீபக்' };

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'gl-samples-ro-'));
  mkdirSync(path.join(dir, 'scenarios', 'ro'), { recursive: true });
  mkdirSync(path.join(dir, 'ro'));
  mkdirSync(path.join(dir, 'recorded-audio'));
  writeFileSync(path.join(dir, 'scenarios', 'T1.json'), JSON.stringify(garageScene));
  writeFileSync(path.join(dir, 'scenarios', 'ro', 'RT.json'), JSON.stringify(scene('RT', 'rt-findings')));
  writeFileSync(path.join(dir, 'scenarios', 'ro', 'RX.json'), JSON.stringify({ ...scene('RX', 'rx-findings'), order: 2 }));
  writeFileSync(path.join(dir, 'ro', 'rt.m4a'), CLIP);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('DEC-375 RO sample case IDs (pure)', () => {
  it('garage IDs are unchanged; RO IDs are "ro-s-<scene>-<hash>" and read back', () => {
    const g = sampleCaseId('S1', 'x');
    const r = sampleCaseId('R1', 'x', 'ro');
    expect(g).toMatch(/^s-s1-[0-9a-f]{12}$/);
    expect(r).toBe(`ro-s-r1-${g.slice(-12)}`);
    expect([scenarioIdOf(g), scenarioIdOf(r), scenarioIdOf('ro-abc123'), scenarioIdOf('c1234')]).toEqual(['S1', 'R1', null, null]);
    expect([isSampleCaseId(g), isSampleCaseId(r), isSampleCaseId('ro-abc123'), isSampleCaseId('c1234')]).toEqual([true, true, false, false]);
  });
  it('the committed R1 scene loads from samples/scenarios/ro/ as an RO scene, after the garage scenes', () => {
    const all = loadScenarios(path.resolve('samples/scenarios'));
    expect(all.map((s) => `${s.id}:${s.domain}`)).toEqual(['S1:garage', 'S2:garage', 'S3:garage', 'S4:garage', 'GATE:garage', 'R1:ro']);
    expect(all.at(-1)!.findings_clip.file).toBe('samples/ro/r1_technician_ta.m4a');
    expect(R1).toContain('ro');
  });
});

describe('DEC-375 RO guided scene over HTTP (fixture library)', () => {
  let kit: Kit;
  afterEach(async () => kit?.close());
  const lib = () => libraryFrom(fixture(), { audioDir: path.join(dir, 'recorded-audio'), samplesDir: dir });

  it('an RO scene is offered only when its findings clip is recorded; an unrecorded one is hidden and cannot start', async () => {
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '', GL_SAMPLES_DIR: dir }, { library: lib() });
    const list = (await kit.garage.get('/api/sample/scenarios')).body.scenarios as Array<{ id: string; domain: string }>;
    expect(list.map((s) => `${s.id}:${s.domain}`)).toEqual(['T1:garage', 'RT:ro']);
    expect((await request.agent(kit.app).post('/api/sample/start').send({ scenario_id: 'RX', command_id: cmd() })).status).toBe(404);
    expect((await kit.garage.get('/api/diag')).body.library.scenarios).toBe(2);
  });

  it('starting RT makes an RO sample case: RO card findings, Murugan greeting, scenario id, sample mode', async () => {
    kit = await makeKit({ SARVAM_API_KEY: '', GARAGE_PASSCODE: '', GL_SAMPLES_DIR: dir, GL_SAMPLE_AUDIO: 'off' }, { library: lib() });
    const a = request.agent(kit.app);
    const r = await a.post('/api/sample/start').send({ scenario_id: 'RT', command_id: cmd() });
    expect(r.status).toBe(201);
    const caseId = r.body.case_id as string;
    expect(caseId).toMatch(/^ro-s-rt-[0-9a-f]{12}$/);
    expect(kit.services.isSampleCase(caseId)).toBe(true);
    const up = await a.post(`/api/cases/${caseId}/turns/audio`).set('content-type', 'audio/mp4').set('x-command-id', 'f1').set('x-duration-ms', '12000').send(CLIP);
    expect(up.status).toBe(200);
    expect(up.body.transcript).toBe(TRANSCRIPT);
    const m = (await a.post(`/api/cases/${caseId}/turns`).send({ command_id: cmd(), text: up.body.transcript, draft_id: 'f1' })).body.view as MechanicView;
    expect(m.findings.map((f) => [f.key, f.urgency])).toEqual([
      ['ro_membrane', 'urgent'],
      ['ro_sediment_filter', 'can_wait'],
      ['ro_visit', 'unspecified'],
    ]);
    expect(m.scenario_id).toBe('RT');
    expect(m.mode).toBe('sample');
    const c = (await a.get('/api/me')).body as CustomerView & { view?: CustomerView };
    const view = (c.view ?? c) as CustomerView & { domain?: string };
    expect(view.domain).toBe('ro');
    expect(view.texts.greeting.text).toContain('मुरुगन');
  });
});
