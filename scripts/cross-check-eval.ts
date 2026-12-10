// Anchor cross-check evaluation (GL_SECOND_TRANSLATOR): REAL Sarvam-Translate calls over the recorded Tamil -> Hindi
// samples (samples/recorded/manifest.json). The main Hindi is the RECORDED Mayura output (no Mayura call); the second
// Hindi is one live sarvam-translate:v1 call per sample, through the same provider code and the same 2.5 s deadline as
// the app. Sarvam-Translate is the same vendor as Mayura; this measures agreement, not an outside check.
//
//   node --env-file=.env scripts/cross-check-eval.ts [--out FILE] [--cap PAISE<=400] [--max-calls N<=40] [--dry]
//
// Spend: an own SpendGuard (temp usage file) capped at --cap, reserved before every call with the app's estimate
// (2 paise per started 10 characters), plus the list-price figure (Rs 2.00 per 1,000 characters, excl. GST). A call
// that could pass the cap is not made. A timed-out call is counted as spent (it may have been billed).
// "False warning": a warning where, on every anchor that differs, the RECORDED Mayura Hindi agrees with the Tamil
// source (so the customer's text was right and only the second translation deviated). Source anchors come from the
// same word lists (heuristic). Never prints the key.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadDomainCard } from '../src/ledger/rate-card-file.ts';
import { CROSS_CHECK_TIMEOUT_MS, sarvamTranslateSecond, SECOND_MODEL } from '../src/speech/translate-second.ts';
import { hindiItemKeys, hindiUrgency, tamilItemKeys, tamilUrgency } from '../src/understand/answer-meaning.ts';
import { compareAnchors, crossCheckNotice, normaliseTamilDigits, type AnchorKind } from '../src/understand/cross-check.ts';
import { numbersIn } from '../src/understand/numbers.ts';
import { normaliseItemNames } from '../src/understand/translation.ts';
import { estimatePaise, SpendGuard } from '../server/spend.ts';

const argv = process.argv.slice(2);
const arg = (name: string): string | undefined => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const HARD_CAP = 400;
const cap = Math.min(HARD_CAP, Number(arg('--cap') ?? HARD_CAP));
const maxCalls = Math.min(40, Number(arg('--max-calls') ?? 40));
const out = path.resolve(arg('--out') ?? 'results/cross-check-eval.json');
const dry = argv.includes('--dry');
const PRICE_PAISE_PER_CHAR = 0.2; // Rs 2.00 per 1,000 characters

interface Entry { input: string; output: string; source: string; target: string; scenario_id?: string; purpose?: string }
const manifest = JSON.parse(readFileSync('samples/recorded/manifest.json', 'utf8')) as { translate: Entry[] };
const seen = new Set<string>();
const samples = manifest.translate.filter((e) => e.source === 'ta-IN' && e.target === 'hi-IN' && !seen.has(e.input) && seen.add(e.input)).slice(0, maxCalls);
const card = loadDomainCard('garage', 'config');

const setEq = <T>(a: Set<T>, b: Set<T>) => a.size === b.size && [...a].every((x) => b.has(x));
const nums = (t: string) => numbersIn(normaliseTamilDigits(t));
function matchesSource(kind: AnchorKind, tamil: string, hindi: string): boolean {
  if (kind === 'number') return setEq(nums(tamil), nums(hindi));
  if (kind === 'item') return setEq(tamilItemKeys(tamil, card), hindiItemKeys(hindi, card));
  return setEq(tamilUrgency(tamil), hindiUrgency(hindi));
}
const KINDS: AnchorKind[] = ['number', 'item', 'urgency'];
const pct = (xs: number[], p: number) => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!;
};

const estTotal = samples.reduce((a, s) => a + estimatePaise(s.input.length), 0);
console.log(`${samples.length} samples, ${samples.reduce((a, s) => a + s.input.length, 0)} chars; app estimate ${estTotal} paise; cap ${cap} paise`);
if (dry) process.exit(0);
const key = (process.env['SARVAM_API_KEY'] ?? '').trim();
if (!key) {
  console.error('SARVAM_API_KEY not set (run with node --env-file=.env)');
  process.exit(2);
}
const guard = new SpendGuard({ file: path.join(mkdtempSync(path.join(os.tmpdir(), 'gl-xceval-')), 'usage.jsonl'), now: () => new Date(), dailyCapPaise: cap, totalCapPaise: cap });
await guard.load();
const second = sarvamTranslateSecond(key);

const rows: Record<string, unknown>[] = [];
const latencies: number[] = [];
let estSpent = 0;
let priceSpent = 0;
let calls = 0;
let stopped: string | null = null;
for (const s of samples) {
  const r = await guard.reserve({ chars: s.input.length });
  if (!r || priceSpent + s.input.length * PRICE_PAISE_PER_CHAR > cap) {
    stopped = `cap: next call (${s.input.length} chars) could pass ${cap} paise`;
    if (r) guard.release(r);
    break;
  }
  calls += 1;
  const t0 = performance.now();
  let hi2: string | null = null;
  let error: string | null = null;
  try {
    hi2 = normaliseItemNames((await second.translate(s.input, 'ta-IN', 'hi-IN', AbortSignal.timeout(CROSS_CHECK_TIMEOUT_MS))).trim(), card);
  } catch (e) {
    error = e instanceof Error ? `${e.name}: ${e.message.slice(0, 120)}` : 'unknown';
  }
  const ms = Math.round(performance.now() - t0);
  await guard.commit(r, `sarvam/${SECOND_MODEL}`);
  estSpent += estimatePaise(s.input.length);
  priceSpent += s.input.length * PRICE_PAISE_PER_CHAR;
  if (!error) latencies.push(ms);
  const hi1 = normaliseItemNames(s.output.trim(), card);
  const diffs = hi2 ? compareAnchors(hi1, hi2, card) : [];
  const notice = crossCheckNotice(diffs);
  const perKind = Object.fromEntries(KINDS.map((k) => [k, { agree: !diffs.some((d) => d.kind === k), mayura_matches_source: matchesSource(k, s.input, hi1), second_matches_source: hi2 ? matchesSource(k, s.input, hi2) : null }]));
  const differing = [...new Set(diffs.map((d) => d.kind))];
  const falseWarning = notice !== null && differing.every((k) => matchesSource(k, s.input, hi1));
  const missed = !notice && hi2 !== null && KINDS.some((k) => !matchesSource(k, s.input, hi1));
  rows.push({ scenario_id: s.scenario_id ?? null, purpose: s.purpose ?? null, tamil: s.input, mayura_recorded: hi1, second: hi2, error, latency_ms: ms, anchors: perKind, warning: notice?.detail ?? null, false_warning: falseWarning, mayura_anchor_error_not_flagged: missed });
  console.log(`${String(s.scenario_id).padEnd(5)} ${String(ms).padStart(5)} ms  ${error ? `ERROR ${error}` : notice ? `WARN ${notice.anchors.join('; ')}${falseWarning ? ' (false)' : ''}` : 'agree'}`);
}

const ok = rows.filter((r) => r['error'] === null);
const warned = ok.filter((r) => r['warning'] !== null);
const doc = {
  generated_at: new Date().toISOString(),
  script: 'scripts/cross-check-eval.ts',
  second_model: SECOND_MODEL,
  main: 'recorded mayura:v1 outputs (samples/recorded/manifest.json), no Mayura call',
  note: 'Sarvam-Translate is the same vendor as Mayura. Source-anchor judgments use the meaning-gate word lists (heuristic). No sample contains an amount, so the number anchor is not exercised by this data.',
  samples: samples.length,
  calls,
  stopped,
  summary: {
    completed: ok.length,
    errors_or_timeouts: rows.length - ok.length,
    all_anchors_agree: ok.length - warned.length,
    agreement_rate: ok.length ? Number(((ok.length - warned.length) / ok.length).toFixed(3)) : null,
    per_anchor_agreement: Object.fromEntries(KINDS.map((k) => [k, ok.filter((r) => (r['anchors'] as Record<string, { agree: boolean }>)[k]!.agree).length])),
    warnings: warned.length,
    false_warnings: warned.filter((r) => r['false_warning']).length,
    mayura_anchor_errors_not_flagged: ok.filter((r) => r['mayura_anchor_error_not_flagged']).length,
    latency_ms: { p50: pct(latencies, 50), p95: pct(latencies, 95), max: latencies.length ? Math.max(...latencies) : null, over_timeout: rows.filter((r) => (r['latency_ms'] as number) >= CROSS_CHECK_TIMEOUT_MS).length },
  },
  spend: { cap_paise: cap, app_estimate_paise: estSpent, list_price_paise: Number(priceSpent.toFixed(1)), method: 'app estimate = 2 paise per started 10 chars (server/spend.ts); list price = Rs 2.00 / 1,000 chars excl. GST; every call counted, timeouts included' },
  rows,
};
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(doc, null, 2)}\n`);
console.log(`calls ${calls}; spend estimate ${estSpent} paise, list price ${priceSpent.toFixed(1)} paise; wrote ${out}`);
