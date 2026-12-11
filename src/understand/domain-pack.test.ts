// DEC-230: the pack-parameterised understanding functions, given the garage pack, behave exactly as before packs
// existed. The snapshot (__snapshots__/domain-pack.test.ts.snap) was recorded against the code BEFORE the refactor,
// over every recorded transcript and translation in samples/recorded/manifest.json plus a few hand phrases.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseRateCard } from '../engine/rate-card.ts';
import { loadDomainCard } from '../ledger/rate-card-file.ts';
import { checkTranslation } from './answer-meaning.ts';
import { domainOfCase, GARAGE_PACK, parseDomainPack } from './domain-pack.ts';
import { extractFindings } from './findings.ts';
import { parseCustomerIntent } from './intent.ts';
import { sensitiveConcepts, translationRisks } from './translation-risk.ts';

// The card the snapshot was recorded with: the original 15 items (B2 appended 20 more; DEC-234), same order.
const ORIGINAL_15 = ['brake_pad_set', 'chain_set', 'horn', 'clutch_cable', 'spark_plug', 'headlight_bulb', 'front_tyre', 'battery', 'engine_oil', 'air_filter', 'water_wash', 'general_service', 'puncture_repair', 'accelerator_cable', 'carburettor_cleaning'];
const full = parseRateCard(JSON.parse(readFileSync('config/rate-card.json', 'utf8')));
const card = { ...full, items: full.items.filter((i) => ORIGINAL_15.includes(i.key)) };
interface Manifest {
  stt: Array<{ transcript: string; language_code: string; scenario_id?: string }>;
  translate: Array<{ input: string; output: string; source: string; target: string; scenario_id?: string }>;
}
// DEC-378: the garage snapshot covers the garage scenes' entries only; RO scenes (R1, recorded on the RO card) were
// never part of it and are checked against the RO card in alias-collision.test.ts.
const all = JSON.parse(readFileSync('samples/recorded/manifest.json', 'utf8')) as Manifest;
const garageEntry = (e: { scenario_id?: string }) => !/^R\d+$/.test(e.scenario_id ?? '');
const m: Manifest = { stt: all.stt.filter(garageEntry), translate: all.translate.filter(garageEntry) };
const HAND = [
  'பிரேக் பேட் தேஞ்சு போச்சு, உடனே மாத்தணும். ஆயில் லீக் இருக்கு, அதை செக் பண்ணணும்.',
  'பின் டயர்ல பஞ்சர். ஹாரன் அப்புறம் பார்த்துக்கலாம்.',
  'battery dead, बैटरी मर गई, ब्रेक मार दो, तुम मर जाओगे',
  'சைலன்சர் சத்தம் வருது. மிரர் உடைஞ்ச போச்சு.',
];

describe('DEC-230 garage pack = old behaviour (snapshot)', () => {
  it('extractFindings over every recorded Tamil transcript', () => {
    const ta = [...m.stt.filter((s) => s.language_code !== 'hi-IN').map((s) => s.transcript), ...HAND];
    expect(ta.map((t) => extractFindings(t, card))).toMatchSnapshot();
  });
  it('parseCustomerIntent over every recorded Hindi transcript', () => {
    expect(m.stt.filter((s) => s.language_code === 'hi-IN').map((s) => parseCustomerIntent(s.transcript, card))).toMatchSnapshot();
  });
  it('checkTranslation and translationRisks over every recorded ta->hi translation', () => {
    const pairs = m.translate.filter((t) => t.source === 'ta-IN' && t.target === 'hi-IN');
    expect(pairs.map((p) => checkTranslation({ source: p.input, hindi: p.output, back: null, card }))).toMatchSnapshot();
    expect(pairs.map((p) => translationRisks({ source: p.input, hindi: p.output, back: null }))).toMatchSnapshot();
    expect(HAND.map((h) => [...sensitiveConcepts(h)])).toMatchSnapshot();
  });
});

describe('DEC-230 the garage pack file and explicit pack arguments', () => {
  it('config/domains/garage/pack.json equals the in-code garage defaults; the RO pack parses', () => {
    expect(parseDomainPack(JSON.parse(readFileSync('config/domains/garage/pack.json', 'utf8')))).toEqual(GARAGE_PACK);
    expect(parseDomainPack(JSON.parse(readFileSync('config/domains/ro/pack.json', 'utf8'))).id).toBe('ro');
  });
  it('passing the garage pack explicitly (card with pack, explicit lists) gives exactly the default results', () => {
    const loaded = loadDomainCard('garage');
    const packed = { ...loaded, items: loaded.items.filter((i) => ORIGINAL_15.includes(i.key)) };
    const ta = [...m.stt.map((s) => s.transcript), ...HAND];
    for (const t of ta) {
      expect(extractFindings(t, packed, GARAGE_PACK.findings)).toEqual(extractFindings(t, card));
      expect(parseCustomerIntent(t, packed)).toEqual(parseCustomerIntent(t, card));
      expect(translationRisks({ source: t, hindi: t, back: null }, GARAGE_PACK.risk)).toEqual(translationRisks({ source: t, hindi: t, back: null }));
    }
    for (const p of m.translate) expect(checkTranslation({ source: p.input, hindi: p.output, back: null, card: packed })).toEqual(checkTranslation({ source: p.input, hindi: p.output, back: null, card }));
  });
  it('domainOfCase: only the "ro-" prefix is the RO service', () => {
    expect(['ro-abc', 'ro-s-r1'].map(domainOfCase)).toEqual(['ro', 'ro']);
    expect(['cabc', 's-s1-x', 'rox', 'RO-abc'].map(domainOfCase)).toEqual(['garage', 'garage', 'garage', 'garage']);
  });
});
