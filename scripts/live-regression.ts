// B6 Task 10 (live regression, REAL Sarvam calls): the app in-process in LIVE mode with the real providers.
//  1. The full spoken pipeline on the maintainer's A1 clip: Saaras (both calls) -> findings -> send with Mayura
//     reasons -> Hindi question by text -> mechanic answer preview + gate -> send -> Bulbul answer audio -> budget ->
//     selection -> confirm tap; asserts the provenance says "Live · …" (never recorded) and that providers were called.
//  2. S2's negation answer and S3's answer (as transcribed, and as corrected) through live Mayura, N times each, with
//     the meaning gate's verdict recorded. Writes results/live-regression.json. Needs SARVAM_API_KEY (never printed).
// Run: node --env-file=.env scripts/live-regression.ts [repeats]
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { createServices } from '../server/services.ts';
import type { CustomerView, MechanicView } from '../server/view-types.ts';

const KEY = (process.env['SARVAM_API_KEY'] ?? '').trim();
if (!KEY) throw new Error('live-regression needs SARVAM_API_KEY (node --env-file=.env ...)');
const REPEATS = Number(process.argv[2] ?? 3);
const tmp = mkdtempSync(path.join(os.tmpdir(), 'gl-live-'));
const PASS = 'live-regression-passcode';
const config = loadConfig({ SARVAM_API_KEY: KEY, GARAGE_PASSCODE: PASS, GL_MODE: 'live', DATA_DIR: path.join(tmp, 'data'), CLIENT_DIST: path.join(tmp, 'dist'), GL_SPEND_DAILY_PAISE: '20000', GL_SPEND_TOTAL_PAISE: '40000' });
const logs: string[] = [];
const services = await createServices(config, { log: (l) => logs.push(l) });
const app = createApp(services);
let n = 0;
const ok = (c: unknown, what: string) => {
  n += 1;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${n}. ${what}`);
  if (!c) throw new Error(what);
};
const cid = () => `live-${Date.now().toString(36)}-${(n += 0, Math.random().toString(36).slice(2, 8))}`;
type B = { status: number; body: Record<string, unknown> };
const mv = (r: B) => r.body['view'] as MechanicView;
const cv = (r: B) => r.body['view'] as CustomerView;
const out: Record<string, unknown> = { script: 'scripts/live-regression.ts', at: new Date().toISOString(), mode: config.mode };
try {
  ok(services.config.mode === 'live' && !services.isSampleCase('c123'), 'server in live mode; a normal case is not a sample case');
  const g = request.agent(app);
  await g.post('/api/garage/login').send({ passcode: PASS });
  const caseId = ((await g.post('/api/cases').send({ command_id: cid(), vehicle_label: 'Live regression (synthetic)', customer_language: 'hi', customer_name: 'Deepak', customer_name_ta: 'தீபக்' })) as B).body['case_id'] as string;
  const clip = readFileSync('samples/a1_mechanic_ta.m4a');
  const up = (await g.post(`/api/cases/${caseId}/turns/audio`).set('content-type', 'audio/mp4').set('x-command-id', 'a1').set('x-duration-ms', '10581').send(clip)) as B;
  ok(up.status === 200, `live Saaras transcript: ${String(up.body['transcript']).slice(0, 70)}…`);
  const prov = up.body['provenance'] as Array<{ source: string; model: string; stage: string }>;
  ok(prov.length === 2 && prov.every((p) => p.source === 'live' && p.model === 'saaras:v4'), 'both STT calls are labelled live saaras:v4');
  let m = mv((await g.post(`/api/cases/${caseId}/turns`).send({ command_id: cid(), text: up.body['transcript'], draft_id: 'a1' })) as B);
  ok(m.turns[0]!.provenance[0]!.label === 'Live · Saaras v4', `garage turn chip: "${m.turns[0]!.provenance[0]!.label}"`);
  for (const f of m.findings.filter((x) => x.status === 'pending')) m = mv((await g.post(`/api/cases/${caseId}/findings/${f.kind === 'match' ? 'accept' : 'dismiss'}`).send({ command_id: cid(), finding_id: f.finding_id })) as B);
  m = mv((await g.post(`/api/cases/${caseId}/send`).send({ command_id: cid() })) as B);
  out['reasons'] = m.items.map((i) => ({ key: i.key, status: i.reason.status, hindi: i.reason.translated, label: i.reason.provenance?.label ?? null }));
  ok(m.items.length >= 3 && m.items.every((i) => i.reason.status !== 'ok' || i.reason.provenance?.label === 'Live · Mayura v1'), `reasons: ${m.items.map((i) => `${i.key}=${i.reason.status}`).join(', ')}; chips "Live · Mayura v1"`);
  const link = ((await g.post(`/api/cases/${caseId}/link`).send({ command_id: cid() })) as B).body['link_url'] as string;
  const c = request.agent(app);
  await c.get(`/c/${link.split('/c/')[1]}`).redirects(0).ok(() => true);
  let v = cv((await c.get('/api/me')) as B);
  ok(v.mode === 'live' && v.items.some((i) => i.reason?.provenance?.label === 'Live · Mayura v1'), 'customer view: mode live, reason chips "Live · Mayura v1"');
  v = cv((await c.post('/api/me/questions').send({ command_id: cid(), text: 'ब्रेक अभी बदलना ज़रूरी है क्या? और हॉर्न बाद में बदल सकते हैं?' })) as B);
  m = mv((await g.get(`/api/cases/${caseId}`)) as B);
  ok(m.questions[0]!.translation_status === 'ok', `question translated live into Tamil: ${m.questions[0]!.translated}`);
  const answer = 'Brake-ஐ இப்பவே change பண்ணிடுங்க. Horn-ஐ அப்புறம் பார்த்துக்கலாம்.';
  const pv = (await g.post(`/api/cases/${caseId}/answers/preview`).send({ text: answer, question_id: m.questions[0]!.question_id })) as B;
  const check = pv.body['check'] as { ok: boolean; issues: Array<{ kind: string }> };
  out['answer'] = { tamil: answer, hindi: pv.body['translated'], back: pv.body['back_translation'], check };
  ok(pv.status === 200 && (pv.body['provenance'] as { source: string }).source === 'live', `answer preview (live): gate ${check.ok ? 'pass' : `warn ${check.issues.map((i) => i.kind).join(',')}`}`);
  await g.post(`/api/cases/${caseId}/answers`).send({ command_id: cid(), text: answer, question_id: m.questions[0]!.question_id, preview_id: pv.body['preview_id'], ...(check.ok ? {} : { override: true }) });
  v = cv((await c.get('/api/me')) as B);
  const a = v.questions[0]!.answers[0]!;
  const audio = (await c.get(`/api/me/audio/answer/${a.answer_id}`)) as B;
  ok(audio.status === 200 && a.provenance?.label === 'Live · Mayura v1', 'answer delivered (chip "Live · Mayura v1") and spoken by live Bulbul (200 audio/wav)');
  v = cv((await c.post('/api/me/budget').send({ command_id: cid(), amount_paise: 70000 })) as B);
  const ids = v.items.filter((i) => i.key === 'brake_pad_set' || i.key === 'chain_set').map((i) => i.item_id);
  v = cv((await c.post('/api/me/selection').send({ command_id: cid(), item_ids: ids, deferred_item_ids: [] })) as B);
  const rb = (await c.get(`/api/me/selection/${v.selection!.selection_id}/audio`)) as B;
  v = cv((await c.post('/api/me/confirm').send({ command_id: cid(), selection_id: v.selection!.selection_id, expected_total_paise: v.selection!.total_paise })) as B);
  ok(rb.status === 200 && v.summary.total_paise === 57000, 'live read-back audio 200; confirm tap: ₹570 authorised');
  const lines = services.store.get(caseId)!.lines;
  const recorded = lines.filter((l) => JSON.stringify(l.event).includes('"source":"recorded"')).length;
  ok(recorded === 0, 'no recorded result anywhere in the live case (no canned fallback)');

  // 2. S2 and S3 answers through live Mayura, REPEATS times each, gate verdicts recorded.
  const qid = m.questions[0]!.question_id;
  const s2 = { transcribed: 'தள்ளிப் போடாதீங்க. வண்டி நடுவுல நின்னுடும். Headlight bulb-அ அடுத்த வாரம் மாத்திக்கலாம்.', corrected: 'Battery-அ தள்ளிப் போடாதீங்க. வண்டி நடுவுல நின்னுடும். Headlight bulb-அ அடுத்த வாரம் மாத்திக்கலாம்.', script: 'பேட்டரியை தள்ளிப் போடாதீங்க, வண்டி நடுவழியில நின்னுடும். ஹெட்லைட் பல்பை அடுத்த வாரம் மாத்திக்கலாம்.' };
  const s3 = { transcribed: 'ஒரு மாதம் hotel-இல் பிரச்சனை இல்லை, ஆனால் tyre-ஐ மட்டும் இன்றைக்கே மாற்றிருங்க, அதை தள்ளிப்போட வேண்டாம்.', corrected: 'ஒரு மாதம் ஓட்டலாம், பிரச்சனை இல்லை, ஆனால் tyre-ஐ மட்டும் இன்றைக்கே மாற்றிருங்க, அதை தள்ளிப்போட வேண்டாம்.', script: 'ஒரு மாசம் ஓட்டலாம், பிரச்சனை இல்ல. ஆனா டயரை மட்டும் இன்னைக்கே மாத்திடுங்க, அதுல தள்ளிப் போட வேண்டாம்.' };
  const runs: Array<Record<string, unknown>> = [];
  for (const [scenario, set] of [['S2', s2], ['S3', s3]] as const) {
    for (const [variant, text] of Object.entries(set)) {
      for (let i = 0; i < REPEATS; i += 1) {
        const r = (await g.post(`/api/cases/${caseId}/answers/preview`).send({ text, question_id: qid })) as B;
        const ch = r.body['check'] as { ok: boolean; issues: Array<{ kind: string }> } | undefined;
        runs.push({ scenario, variant, run: i + 1, tamil: text, hindi: r.body['translated'] ?? null, back: r.body['back_translation'] ?? null, gate: ch ? (ch.ok ? 'pass' : 'warn') : `error ${r.status}`, issues: ch?.issues.map((x) => x.kind) ?? [] });
        console.log(`     ${scenario} ${variant} #${i + 1}: ${ch ? (ch.ok ? 'pass' : `warn [${ch.issues.map((x) => x.kind).join(', ')}]`) : r.status} | ${String(r.body['translated'] ?? '').slice(0, 90)}`);
      }
    }
  }
  out['gate_runs'] = runs;
  out['provider_failures'] = logs.filter((l) => /translate failed/.test(l));
  console.log(`LIVE REGRESSION PASSED (${n} checks)`);
} finally {
  const usage = (() => {
    try {
      return readFileSync(path.join(tmp, 'data', 'usage.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { est_paise: number });
    } catch {
      return [];
    }
  })();
  out['calls'] = usage.length;
  out['est_paise'] = usage.reduce((a, u) => a + u.est_paise, 0);
  writeFileSync('results/live-regression.json', `${JSON.stringify(out, null, 2)}\n`);
  console.log(`provider calls (metered): ${usage.length}, estimated ${out['est_paise']} paise; wrote results/live-regression.json`);
  services.stop();
  rmSync(tmp, { recursive: true, force: true });
}
