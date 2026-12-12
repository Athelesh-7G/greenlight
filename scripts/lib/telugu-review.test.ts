// Lane T (T3/T4/T6): the Telugu tables match their sources, and the review CSV applies atomically.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, cpSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { teluguTables, TeluguTableSchema, type TeluguTable } from '../../src/render/telugu.ts';
import { parseCsv, toCsv } from './csv.ts';
import { labelSources, stringSources } from './telugu-sources.ts';
import { applyReview, HEADER } from './telugu-review.ts';

describe('DEC-360/366: the committed Telugu tables cover exactly their sources', () => {
  it('labels: one entry per garage (35) and RO (15) rate-card item, English matching the card', () => {
    const src = labelSources();
    expect(src).toHaveLength(50);
    const t = teluguTables().labels;
    expect(Object.keys(t.entries).sort()).toEqual(src.map((s) => s.key).sort());
    for (const s of src) expect(t.entries[s.key]!.english).toBe(s.english);
  });
  it('strings: one entry per core-flow source, English matching the code (a stale entry would fall back to English)', () => {
    const src = stringSources();
    const t = teluguTables().strings;
    expect(Object.keys(t.entries).sort()).toEqual(src.map((s) => s.key).sort());
    for (const s of src) expect(t.entries[s.key]!.english).toBe(s.english);
  });
  it('DEC-372: every entry is reviewed, and its text is exactly the native Telugu speaker\'s final text in docs/reviews/', () => {
    for (const [file, t] of [['telugu-labels-reviewed.csv', teluguTables().labels], ['telugu-strings-reviewed.csv', teluguTables().strings]] as const) {
      const [, ...rows] = parseCsv(readFileSync(path.resolve('docs/reviews', file), 'utf8'));
      expect(rows.map((r) => r[0]).sort()).toEqual(Object.keys(t.entries).sort());
      for (const r of rows) {
        const final = (r[4]!.trim() ? r[4]! : r[3]!).normalize('NFC');
        const e = t.entries[r[0]!]!;
        expect(e.reviewed).toBe(true);
        expect(e.text).toBe(/\s$/.test(e.english) ? final.trimStart() : final.trim());
      }
    }
  });
});

const table = (): TeluguTable => ({
  note: 'n',
  entries: {
    horn: { english: 'Horn', tamil: 'ஹாரன்', text: 'కొమ్ము', reviewed: false },
    chain_set: { english: 'Chain set', text: 'చైన్ సెట్', reviewed: false },
    't.budget': { english: 'Your budget is {a}.', text: 'మీ బడ్జెట్ {a}.', reviewed: false },
  },
});
const csv = (rows: string[][]) => parseCsv(toCsv([[...HEADER], ...rows]));

describe('scripts/apply-telugu-review.ts (applyReview)', () => {
  it('ok=y uses corrected_telugu when filled, else the draft; ok=n stays draft; counts are reported', () => {
    const r = applyReview(table(), csv([
      ['horn', 'Horn', 'ஹாரன்', 'కొమ్ము', 'హారన్', 'y'],
      ['chain_set', 'Chain set', '', 'చైన్ సెట్', '', 'y'],
      ['t.budget', 'Your budget is {a}.', '', 'మీ బడ్జెట్ {a}.', '', 'n'],
    ]));
    expect(r.errors).toEqual([]);
    expect(r.table.entries['horn']).toMatchObject({ text: 'హారన్', reviewed: true });
    expect(r.table.entries['chain_set']).toMatchObject({ text: 'చైన్ సెట్', reviewed: true });
    expect(r.table.entries['t.budget']).toMatchObject({ reviewed: false });
    expect([r.reviewed, r.corrected, r.pending]).toEqual([2, 1, 1]);
  });
  it('atomic: a lost {placeholder}, an unknown key, a changed English or a bad ok value rejects the whole file', () => {
    for (const bad of [
      ['t.budget', 'Your budget is {a}.', '', 'మీ బడ్జెట్.', '', 'y'],
      ['nope', 'x', '', 'x', '', 'y'],
      ['horn', 'Horn!', '', 'హారన్', '', 'y'],
      ['horn', 'Horn', '', 'హారన్', '', 'yes'],
    ]) {
      const r = applyReview(table(), csv([['chain_set', 'Chain set', '', 'చైన్ సెట్', '', 'y'], bad]));
      expect(r.errors.length).toBeGreaterThan(0);
      expect(r.table).toEqual(table());
    }
  });
  it('DEC-372: an English prefix ending in a space (r.share_intro) matches and keeps the space in the Telugu text', () => {
    const t: TeluguTable = { note: 'n', entries: { 'r.share_intro': { english: 'Record: work — ', text: 'రికార్డు — ', reviewed: false } } };
    const r = applyReview(t, csv([['r.share_intro', 'Record: work — ', '', 'రికార్డు — ', 'రికార్డు: పని - ', 'y']]));
    expect(r.errors).toEqual([]);
    expect(r.table.entries['r.share_intro']).toMatchObject({ text: 'రికార్డు: పని - ', reviewed: true });
    const draft = applyReview(t, csv([['r.share_intro', 'Record: work — ', '', 'రికార్డు — ', '', 'y']]));
    expect(draft.table.entries['r.share_intro']!.text).toBe('రికార్డు — ');
  });
  it('the CLI applies a sample CSV to a copy of the repo tables (quotes, commas and a BOM survive the round trip)', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'gl-te-review-'));
    mkdirSync(path.join(dir, 'config'), { recursive: true });
    cpSync(path.resolve('config/telugu'), path.join(dir, 'config/telugu'), { recursive: true });
    const labels = TeluguTableSchema.parse(JSON.parse(readFileSync(path.join(dir, 'config/telugu/labels.json'), 'utf8')));
    const rows = Object.entries(labels.entries).map(([k, e]) => [k, e.english, e.tamil ?? '', e.text ?? '', k === 'horn' ? 'హారన్, "horn"' : '', 'y']);
    const file = path.join(dir, 'labels.csv');
    writeFileSync(file, toCsv([[...HEADER], ...rows]));
    const out = execFileSync(process.execPath, [path.resolve('scripts/apply-telugu-review.ts'), file], { cwd: dir, encoding: 'utf8' });
    expect(out).toContain('50 reviewed (ok=y), 1 corrected, 0 still draft');
    const after = TeluguTableSchema.parse(JSON.parse(readFileSync(path.join(dir, 'config/telugu/labels.json'), 'utf8')));
    expect(after.entries['horn']).toMatchObject({ text: 'హారన్, "horn"', reviewed: true });
    expect(Object.values(after.entries).every((e) => e.reviewed)).toBe(true);
  });
});
