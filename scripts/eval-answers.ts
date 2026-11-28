// npm run eval:answers (B4): which Tamil phrasing of "change the brake now, the horn can wait" survives Mayura
// ta->hi best? REAL Sarvam API calls through the production SpeechService (DEC-56 guards), each followed by the
// FR-M10 back-translation hi->ta, then a code-only meaning check (src/understand/answer-meaning.ts) and a ranking.
// Own spend guard capped at 300 paise; aborts when refused. Writes results/answers-eval.json. Never prints the key.
//   --rescore        re-run the meaning check on the stored outputs (no API calls)
//   --repeat-top N   translate the top N phrasings once more (forward only) to see whether Mayura's output is stable;
//                    the remaining budget is the cap minus what the stored run already spent
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadRateCardFile } from '../src/ledger/rate-card-file.ts';
import { sarvamTranslate } from '../src/speech/translate.ts';
import { checkAnswerMeaning, rankAnswers, type AnswerMeaning } from '../src/understand/answer-meaning.ts';
import { loadSpeechConfig, SpeechService, type TranslationOutcome } from '../server/speech.ts';
import { SpendGuard } from '../server/spend.ts';

const CAP_PAISE = 300;
const RESULTS = 'results/answers-eval.json';
const argv = process.argv.slice(2);
const repeatTop = argv.includes('--repeat-top') ? Number(argv[argv.indexOf('--repeat-top') + 1] ?? 3) : 0;

interface Repeat {
  id: string;
  run: number;
  hindi: string | null;
  status: string;
  est_paise: number;
  meaning: AnswerMeaning;
}
type Doc = Record<string, unknown> & { rows: Row[]; repeats?: Repeat[]; spend: { estimated_total_paise: number; cap_paise: number; method: string } };

/** Ranking: safe in every run first (a phrasing with any unsafe repeat drops below), then score. */
function finalRanking(rows: readonly Row[], repeats: readonly Repeat[]) {
  return rankAnswers(rows).map((r) => {
    const reps = repeats.filter((x) => x.id === r.id);
    const runs = 1 + reps.length;
    const safeRuns = (r.meaning.safe ? 1 : 0) + reps.filter((x) => x.meaning.safe).length;
    return { id: r.id, safe_first_run: r.meaning.safe, runs, safe_runs: safeRuns, score: r.meaning.score, hindi: r.hindi, notes: r.meaning.notes };
  }).sort((a, b) => Number(b.safe_runs === b.runs) - Number(a.safe_runs === a.runs) || b.safe_runs - a.safe_runs || b.score - a.score).map((x, i) => ({ rank: i + 1, ...x }));
}

function printTable(rank: ReturnType<typeof finalRanking>) {
  console.log('\nRank | id | safe runs | score | Hindi (first run) | notes');
  for (const r of rank) console.log(`${r.rank} | ${r.id} | ${r.safe_runs}/${r.runs} | ${r.score} | ${r.hindi ?? '-'} | ${r.notes.join('; ') || '-'}`);
}

if (argv.includes('--rescore')) {
  const doc = JSON.parse(readFileSync(RESULTS, 'utf8')) as Doc;
  doc.rows = doc.rows.map((r) => ({ ...r, meaning: checkAnswerMeaning(r.forward_status === 'ok' ? r.hindi : null, r.back_tamil) }));
  doc.repeats = (doc.repeats ?? []).map((x) => ({ ...x, meaning: checkAnswerMeaning(x.status === 'ok' ? x.hindi : null, null) }));
  doc['rescored_at'] = new Date().toISOString();
  doc['ranking'] = finalRanking(doc.rows, doc.repeats);
  writeFileSync(RESULTS, `${JSON.stringify(doc, null, 2)}\n`);
  printTable(doc['ranking'] as ReturnType<typeof finalRanking>);
  console.log('\nRescored the stored outputs (no API calls).');
  process.exit(0);
}

const key = (process.env['SARVAM_API_KEY'] ?? '').trim();
if (!key) {
  console.error('SARVAM_API_KEY is not set (.env). Nothing was called.');
  process.exit(2);
}

const card = loadRateCardFile();
const config = loadSpeechConfig();
const prior: Doc | null = repeatTop > 0 && existsSync(RESULTS) ? (JSON.parse(readFileSync(RESULTS, 'utf8')) as Doc) : null;
const budget = prior ? Math.max(0, CAP_PAISE - prior.spend.estimated_total_paise) : CAP_PAISE;
const spend = new SpendGuard({ file: path.join(mkdtempSync(path.join(os.tmpdir(), 'gl-eval-answers-')), 'usage.jsonl'), now: () => new Date(), dailyCapPaise: budget, totalCapPaise: budget });
const speech = new SpeechService({ stt: null, translate: sarvamTranslate(key), spend, config, rateCard: card, now: () => Date.now() });

/** Tamil phrasings (authored; a native speaker has not yet reviewed them). */
const PHRASINGS: { id: string; style: string; ta: string }[] = [
  { id: 'a3', style: 'A3 demo phrasing, colloquial', ta: 'பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.' },
  { id: 'a3_vocative', style: 'A3 with vocative அண்ணா (stripped before translation)', ta: 'அண்ணா, பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.' },
  { id: 'udane', style: 'colloquial, உடனே (immediately), obligation', ta: 'பிரேக்கை உடனே மாத்தணும். ஹாரன் அப்புறம் பார்க்கலாம்.' },
  { id: 'ippove_front', style: 'colloquial, time word first', ta: 'இப்போவே பிரேக் மாத்துங்க. ஹாரன் அப்புறம் பார்க்கலாம்.' },
  { id: 'formal_ippave', style: 'formal verb, இப்பவே', ta: 'பிரேக் இப்பவே மாற்றுங்கள். ஹாரன் பிறகு பார்க்கலாம்.' },
  { id: 'formal_udanadi', style: 'formal, உடனடியாக (urgently)', ta: 'பிரேக்கை உடனடியாக மாற்ற வேண்டும். ஹாரனை பிறகு மாற்றலாம்.' },
  { id: 'tanglish', style: 'Tanglish (English item and verb)', ta: 'Brake-ஐ இப்பவே change பண்ணிடுங்க. Horn-ஐ அப்புறம் பார்த்துக்கலாம்.' },
  { id: 'urgent_word', style: 'colloquial with the English word urgent', ta: 'பிரேக் urgent-ஆ மாத்தணும். ஹாரன் அப்புறம் பண்ணலாம்.' },
  { id: 'today', style: 'colloquial, இன்னைக்கே (today itself)', ta: 'பிரேக்கை இன்னைக்கே மாத்தணும். ஹாரன் அடுத்த தடவை பார்க்கலாம்.' },
  { id: 'can_wait', style: 'colloquial, explicit "can wait"', ta: 'பிரேக்கை இப்பவே மாத்துங்க. ஹாரன் காத்திருக்கலாம்.' },
];

interface Row {
  id: string;
  style: string;
  tamil: string;
  sent_text: string;
  hindi: string | null;
  forward_status: TranslationOutcome['status'];
  forward_detail: string | null;
  forward_latency_ms: number;
  back_tamil: string | null;
  back_status: TranslationOutcome['status'] | null;
  back_latency_ms: number | null;
  est_paise: number;
  meaning: AnswerMeaning;
}

const rows: Row[] = [];
let aborted = false;
const spent = () => spend.totals().total_paise;

function write(): void {
  mkdirSync('results', { recursive: true });
  const doc = {
    script: 'scripts/eval-answers.ts',
    run_at: new Date().toISOString(),
    aborted,
    runs_per_phrasing: 1,
    config: { translate: config.translate, guards: 'DEC-56: strip leading vocative; normalise item names; number guard' },
    spend: { estimated_total_paise: spent(), cap_paise: CAP_PAISE, method: 'Mayura 2 paise per 10 characters of input (estimate, DEC-67)' },
    meaning_check: 'code only (src/understand/answer-meaning.ts): now/immediately idea, no already/earlier inversion, brake and horn names, later idea; penalties for "can" softening and for the back-translation. Patterns are drafts; a native speaker must still read every output.',
    rows,
    repeats: [],
    ranking: finalRanking(rows, []),
  };
  writeFileSync(RESULTS, `${JSON.stringify(doc, null, 2)}\n`);
}

if (prior) {
  const repeats: Repeat[] = [...(prior.repeats ?? [])];
  const top = (finalRanking(prior.rows, repeats).slice(0, repeatTop)).map((r) => prior.rows.find((x) => x.id === r.id)!);
  for (const r of top) {
    const before = spent();
    const fwd = await speech.translate('eval-answers', r.tamil, 'ta', 'hi');
    if (fwd.status === 'failed' && fwd.detail === 'PROVIDER_CAP') {
      console.error(`Spend guard refused the next call (remaining budget ${budget} paise of ${CAP_PAISE}). Stopping repeats.`);
      aborted = true;
      break;
    }
    const run = 1 + repeats.filter((x) => x.id === r.id).length + 1;
    repeats.push({ id: r.id, run, hindi: fwd.text, status: fwd.status, est_paise: spent() - before, meaning: checkAnswerMeaning(fwd.status === 'ok' ? fwd.text : null, null) });
    console.log(`[${r.id}] run ${run}: ${fwd.text ?? `(${fwd.status})`}  safe=${repeats.at(-1)!.meaning.safe}`);
  }
  prior.repeats = repeats;
  prior.spend.estimated_total_paise += spent();
  prior['repeated_at'] = new Date().toISOString();
  prior['ranking'] = finalRanking(prior.rows, repeats);
  writeFileSync(RESULTS, `${JSON.stringify(prior, null, 2)}\n`);
  printTable(prior['ranking'] as ReturnType<typeof finalRanking>);
  console.log(`\nRepeat spend: ${spent()} paise; evaluation total ${prior.spend.estimated_total_paise} paise (cap ${CAP_PAISE}).`);
  process.exit(aborted ? 3 : 0);
}

for (const p of PHRASINGS) {
  const before = spent();
  const fwd = await speech.translate('eval-answers', p.ta, 'ta', 'hi');
  if (fwd.status === 'failed' && fwd.detail === 'PROVIDER_CAP') {
    console.error(`Spend guard refused the next call (cap ${CAP_PAISE} paise). Aborting.`);
    aborted = true;
    break;
  }
  let back: TranslationOutcome | null = null;
  if (fwd.status === 'ok' && fwd.text) {
    back = await speech.translate('eval-answers', fwd.text, 'hi', 'ta');
    if (back.status === 'failed' && back.detail === 'PROVIDER_CAP') aborted = true;
  }
  const backText = back?.status === 'ok' ? back.text : null;
  rows.push({
    id: p.id,
    style: p.style,
    tamil: p.ta,
    sent_text: fwd.sent_text,
    hindi: fwd.text,
    forward_status: fwd.status,
    forward_detail: fwd.detail,
    forward_latency_ms: fwd.latency_ms,
    back_tamil: backText,
    back_status: back?.status ?? null,
    back_latency_ms: back?.latency_ms ?? null,
    est_paise: spent() - before,
    meaning: checkAnswerMeaning(fwd.status === 'ok' ? fwd.text : null, backText),
  });
  console.log(`\n[${p.id}] ${p.style}\n  ta  : ${p.ta}\n  hi  : ${fwd.text ?? `(${fwd.status}: ${fwd.detail ?? ''})`}\n  back: ${backText ?? '(none)'}\n  safe=${rows.at(-1)!.meaning.safe} score=${rows.at(-1)!.meaning.score} ${rows.at(-1)!.meaning.notes.join('; ')}`);
  if (aborted) break;
}

write();
printTable(finalRanking(rows, []));
console.log(`\nEstimated spend: ${spent()} paise (cap ${CAP_PAISE}). Written to results/answers-eval.json.${aborted ? ' ABORTED at the spend guard.' : ''}`);
process.exit(aborted ? 3 : 0);
