// B7 Task 0: re-run the CURRENT meaning check over the recorded library (every recorded take and every answer/reason
// check in the manifest) and list what changed against the result stored when it was recorded. No provider calls.
// Run: node scripts/recheck-library.ts   (writes results/b7-recheck.json)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadRateCardFile } from '../src/ledger/rate-card-file.ts';
import { checkTranslation } from '../src/understand/answer-meaning.ts';

const card = loadRateCardFile(path.resolve('config/rate-card.json'));
type Take = { hindi: string; back: string | null; issues: string[] };
type Set = { scenario_id: string; step_id: string; input: string; takes: Take[]; selected: number };
const sets = (JSON.parse(readFileSync('samples/recorded/takes.json', 'utf8')) as { sets: Record<string, Set> }).sets;
const rows: Array<Record<string, unknown>> = [];
for (const s of Object.values(sets)) {
  s.takes.forEach((t, i) => {
    const now: string[] = checkTranslation({ source: s.input, hindi: t.hindi, back: t.back, card }).issues.map((x) => x.kind);
    const removed = t.issues.filter((k) => !now.includes(k));
    const added = now.filter((k) => !t.issues.includes(k));
    if (removed.length || added.length) rows.push({ scenario: s.scenario_id, step: s.step_id, take: i + 1, selected: i + 1 === s.selected, before: t.issues, after: now, removed, added, hindi: t.hindi, back: t.back });
  });
}
const manifest = JSON.parse(readFileSync('samples/recorded/manifest.json', 'utf8')) as { checks: Array<{ scenario: string; step: string; kind: string; source: string | null; hindi?: string | null; back?: string | null; check?: { issues?: Array<{ kind: string }> } | null }> };
const checks: Array<Record<string, unknown>> = [];
for (const c of manifest.checks.filter((x) => (x.kind === 'answer' || x.kind === 'reason') && x.source && x.hindi)) {
  const before = (c.check?.issues ?? []).map((i) => i.kind);
  const after: string[] = checkTranslation({ source: c.source!, hindi: c.hindi!, back: c.back ?? null, card }).issues.map((x) => x.kind);
  checks.push({ scenario: c.scenario, step: c.step, before, after, removed: before.filter((k) => !after.includes(k)), added: after.filter((k) => !before.includes(k)) });
}
writeFileSync('results/b7-recheck.json', `${JSON.stringify({ script: 'scripts/recheck-library.ts', at: new Date().toISOString(), changed_takes: rows, library_checks: checks }, null, 2)}\n`);
for (const r of rows) console.log(`take ${r['scenario']} ${r['step']} #${r['take']}${r['selected'] ? ' (KEPT)' : ''}: ${JSON.stringify(r['before'])} -> ${JSON.stringify(r['after'])}`);
console.log('--- library (kept translations as checked by the app):');
for (const c of checks) console.log(`${c['scenario']} ${c['step']}: ${JSON.stringify(c['before'])} -> ${JSON.stringify(c['after'])}`);
