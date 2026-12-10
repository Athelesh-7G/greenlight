// Lane T: one live smoke test of the Telugu path (paid; cap 100 paise by the conservative estimate, checked before each
// sentence and recorded in results/telugu-draft-spend.json under "smoke"). Three short Tamil sentences go through the
// app's own SpeechService.previewAnswer: Sarvam-Translate ta -> te, the te -> ta read-back, the number guard and the
// Telugu meaning gate. Writes results/telugu-smoke.json. Never prints the key.
//   node --env-file=.env scripts/smoke-telugu.ts
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadDomainCard } from '../src/ledger/rate-card-file.ts';
import { sarvamTranslateTelugu } from '../src/speech/translate-telugu.ts';
import { estimatePaise, SpendGuard } from '../server/spend.ts';
import { loadSpeechConfig, SpeechService } from '../server/speech.ts';
import { readLedger, spent } from './lib/telugu-spend.ts';

const CAP = 100;
const SENTENCES = ['பிரேக் பேட் இப்பவே மாத்தணும்.', 'ஹாரனை அப்புறம் பார்த்துக்கலாம்.', 'செயின் செட் 1200 ரூபாய் ஆகும்.'];
const key = process.env['SARVAM_API_KEY'] ?? '';
if (!key) throw new Error('SARVAM_API_KEY not set (run with node --env-file=.env)');
const ledgerFile = path.resolve('results/telugu-draft-spend.json');
const ledger = readLedger(ledgerFile);
const spend = new SpendGuard({ file: path.join(mkdtempSync(path.join(os.tmpdir(), 'gl-te-smoke-')), 'usage.jsonl'), now: () => new Date(), dailyCapPaise: CAP, totalCapPaise: CAP });
await spend.load();
const s = new SpeechService({ stt: null, translate: null, telugu: sarvamTranslateTelugu(key), spend, config: loadSpeechConfig(), rateCard: loadDomainCard('garage', 'config'), now: () => Date.now() });
const rows: unknown[] = [];
for (const ta of SENTENCES) {
  // Forward plus a read-back of up to about twice the length: reserve the worst case before calling.
  const need = estimatePaise(ta.length) + estimatePaise(ta.length * 2);
  if (spent(ledger, 'smoke') + need > CAP || spent(ledger) + need > 1500) {
    console.log(`cap: stopping before "${ta}"`);
    break;
  }
  const t0 = Date.now();
  const r = await s.previewAnswer('c0123456789abcde', ta, 'te');
  const latency_ms = Date.now() - t0;
  const fwd = r.ok ? r.preview.translated : null;
  const back = r.ok ? r.preview.back : null;
  const charge = (chars: number, k: string) => ledger.calls.push({ category: 'smoke', key: k, chars, est_paise: estimatePaise(chars), ok: true, at: new Date().toISOString() });
  charge(ta.length, `smoke:${SENTENCES.indexOf(ta)}:fwd`);
  if (fwd) charge(fwd.length, `smoke:${SENTENCES.indexOf(ta)}:back`);
  writeFileSync(ledgerFile, `${JSON.stringify(ledger, null, 2)}\n`);
  rows.push({ tamil: ta, telugu: fwd, back, ok: r.ok, category: r.ok ? 'ok' : r.outcome.category, check: r.ok ? r.preview.check : null, latency_ms });
  console.log(`${r.ok ? 'ok' : r.outcome.category}  ${latency_ms} ms  check=${r.ok ? (r.preview.check.ok ? 'pass' : r.preview.check.issues.map((i) => i.kind).join(',')) : '-'}`);
}
writeFileSync(path.resolve('results/telugu-smoke.json'), `${JSON.stringify({ at: new Date().toISOString(), model: 'sarvam-translate:v1', mode: 'formal', rows, smoke_paise: spent(ledger, 'smoke'), total_paise: spent(ledger) }, null, 2)}\n`);
console.log(`smoke spent ${spent(ledger, 'smoke')} paise (cap ${CAP}); lane total ${spent(ledger)} paise (cap 1500)`);
