// Finale Phase 2 (A3): the deterministic translation screens. Positive and negative cases per screen, the 7 Dec 2026
// incident phrases as fixtures, and a false-positive sweep over every recorded Guided-demo translation (no network).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadRateCardFile } from '../ledger/rate-card-file.ts';
import { checkTranslation } from './answer-meaning.ts';
import { extractFindings } from './findings.ts';
import {
  ADDED_BACK,
  ADDED_HINDI,
  checkAddedContent,
  checkScriptLeak,
  checkSensitive,
  IDIOMS,
  SENSITIVE,
  SENSITIVE_ADDED,
  sensitiveConcepts,
  sourceDivergence,
  translationRisks,
} from './translation-risk.ts';

const card = loadRateCardFile(path.resolve('config/rate-card.json'));

// The 7 Dec 2026 incident (synthetic test; the mechanic caught it in the Tamil read-back). The source is the clean
// reviewed answer (the version later sent); the inserted phrase is as he reported it.
const INCIDENT_SOURCE = 'ஆமாங்க, கண்டிப்பா இன்னைக்கே மாத்தி ஆகணும். இது ரொம்ப urgent. So, வந்து நம்ம இன்னைக்கே மாத்திடலாம்.';
const INCIDENT_TANGLISH = 'ippu valdradu better sagaradu better';
const INCIDENT_TAMIL = 'இப்போ வாழ்றது better சாகறது better'; // the same phrase in Tamil script
const INCIDENT_HINDI_GARBLE = 'प्रेमालर देवरा सागरदे बटर';
const CLEAN_HINDI = 'हाँ, हमें आज definitely इसे change कर देना चाहिए। यह बहुत urgent है। तो, चलो इसे आज ही change कर लेते हैं।';

describe('A3(b) sensitive wording, compared per concept id', () => {
  it('every lexicon entry has a unique concept id and at least one term', () => {
    expect(new Set(SENSITIVE.map((c) => c.id)).size).toBe(SENSITIVE.length);
    for (const c of SENSITIVE) expect(c.terms.length).toBeGreaterThan(0);
  });

  it('finds the incident phrase in Tanglish, Tamil script and the garbled Devanagari form', () => {
    expect([...sensitiveConcepts(INCIDENT_TANGLISH)]).toEqual(['death']);
    expect([...sensitiveConcepts(INCIDENT_TAMIL)]).toEqual(['death']);
    expect([...sensitiveConcepts(INCIDENT_HINDI_GARBLE)]).toEqual(['death']);
  });

  it('a concept in the Hindi or the read-back but not in the source raises the strong warning', () => {
    const r = checkSensitive(INCIDENT_SOURCE, `हाँ, आज ही change करना है। ${INCIDENT_HINDI_GARBLE}`, `ஆமா, இன்னைக்கே change பண்ணனும். ${INCIDENT_TANGLISH}`);
    expect(r.issues.map((i) => [i.where, i.concepts])).toEqual([
      ['hindi', ['death']],
      ['back', ['death']],
    ]);
    expect(r.issues[0]!.detail).toBe(SENSITIVE_ADDED);
    expect(r.notices).toEqual([]);
  });

  it('the same concept in the source too gives only the neutral "as said" notice (never a warning)', () => {
    const r = checkSensitive('இப்படி ஓட்டினா சாகற மாதிரி ஆகும்', 'ऐसे चलाओगे तो मौत हो सकती है', 'இப்படி ஓட்டினா சாவு வரலாம்');
    expect(r.issues).toEqual([]);
    expect(r.notices.map((n) => n.concepts)).toEqual([['death']]);
  });

  it('a DIFFERENT concept in the output still warns, even when the source has its own sensitive word (addendum 2)', () => {
    // He called the old part useless ("முட்டாள்தனமா", concept "fool"); the output adds "death", which he never said.
    const r = checkSensitive('இந்த பழைய பார்ட் போட்டது முட்டாள்தனம்', 'पुराना part लगाना बेवकूफी थी, इससे मौत हो सकती है', null);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]!.concepts).toEqual(['death']);
    expect(r.notices.map((n) => n.concepts)).toEqual([['fool']]);
  });

  it('garage words are not flagged: the key (சாவி), repair (मरम्मत), the kill switch, a dead battery said either way', () => {
    expect(sensitiveConcepts('சாவி போட்டு start பண்ணுங்க')).toEqual(new Set());
    expect(sensitiveConcepts('इसकी मरम्मत आज हो जाएगी')).toEqual(new Set());
    expect(checkSensitive('கில் ஸ்விட்ச் வேலை செய்யல', 'Kill switch काम नहीं कर रहा', 'Kill switch work ஆகல')).toEqual({ issues: [], notices: [] });
    expect(checkSensitive('battery dead ஆயிடுச்சு', 'बैटरी मर गई है', 'Battery dead ஆயிடுச்சு')).toEqual({ issues: [], notices: [] });
    expect(checkSensitive('பேட்டரி செத்துடுச்சு', 'बैटरी मर गई है', null)).toEqual({ issues: [], notices: [] });
  });
});

describe('Phase 3 C1: garage idioms are removed before concept matching (no warning, no notice)', () => {
  const none = { issues: [], notices: [] };
  it.each([
    // battery / engine "dead": the source used a neutral word, the translation chose the idiom (was a false warning)
    ['பேட்டரி போயிடுச்சு, மாத்தணும்', 'बैटरी मर गई है, बदलनी होगी', 'பேட்டரி செத்துப் போச்சு, மாத்தணும்'],
    ['battery down ஆயிடுச்சு', 'बैटरी पूरी तरह मर गई', 'battery seththuduchu'],
    ['பேட்டரி வீக்கா இருக்கு', 'बैटरी खत्म हो गई है', 'பேட்டரியும் செத்துடுச்சு'],
    ['engine off ஆயிடுச்சு', 'इंजन मर गया', 'engine died'],
    ['self வேலை செய்யல', 'सेल्फ मर चुका है', 'self dead ஆயிடுச்சு'],
    ['vandi start ஆகல', 'dead battery की वजह से गाड़ी start नहीं हो रही', 'dead battery-னால start ஆகல'],
    ['engine-ல பிரச்சனை', 'इंजन die हो गया', 'engine is dead'],
    // applying the brake ("ब्रेक मार दूँगा" used to hit the kill term "मार दूँगा")
    ['சட்டுனு brake அடிச்சா வழுக்கும்', 'अचानक ब्रेक मारोगे तो फिसलेगी', 'திடீர்னு பிரேக் அடிச்சா வழுக்கும்'],
    ['brake அடிக்கும்போது சத்தம் வருது', 'ब्रेक मारते समय आवाज़ आती है', 'பிரேக் மாருற போது சத்தம்'],
    ['brake போடுங்க', 'ज़ोर से ब्रेक मार दूँगा तो रुक जाएगी', 'brake maaro'],
    ['brake போடுங்க', 'ब्रेक मारना पड़ेगा', null],
    // kill switch, tyre burst / puncture, engine seize
    ['கில் ஸ்விட்ச் வேலை செய்யல', 'किल स्विच काम नहीं कर रहा', 'kill-switch work ஆகல'],
    ['டயர் பஞ்சர் ஆயிடுச்சு', 'टायर पंचर हो गया', 'tyre burst ஆயிடுச்சு'],
    ['tyre வெடிச்சிடுச்சு', 'टायर फट गया', 'டயர் வெடிச்சிடுச்சு'],
    ['engine seize ஆயிடுச்சு', 'इंजन सीज़ हो गया', 'இன்ஜின் சீஸ் ஆயிடுச்சு'],
  ])('%s -> %s: nothing raised', (source, hindi, back) => {
    expect(checkSensitive(source, hindi, back)).toEqual(none);
    expect(sensitiveConcepts(hindi)).toEqual(new Set());
    if (back) expect(sensitiveConcepts(back)).toEqual(new Set());
  });

  it('every idiom pattern removes at least one of its own examples (none is dead code)', () => {
    const examples: Record<string, string> = { part_dead: 'battery dead', dead_part: 'dead battery', brake_apply: 'ब्रेक मारो', tyre_burst: 'tyre burst', engine_seize: 'engine seized' };
    for (const i of IDIOMS) expect(examples[i.id]!.replace(i.re, ' ').trim(), i.id).toBe('');
  });

  it('real sensitive wording still warns: the 7 Dec incident phrases, and death or violence said about a person', () => {
    // incident: the garble and the Tanglish read-back, unchanged by the idiom pack
    expect(checkSensitive(INCIDENT_SOURCE, `${CLEAN_HINDI} ${INCIDENT_HINDI_GARBLE}`, INCIDENT_TANGLISH).issues.map((i) => i.concepts)).toEqual([['death'], ['death']]);
    expect([...sensitiveConcepts(INCIDENT_TAMIL)]).toEqual(['death']);
    // a person, not a part: no part word directly before the verb
    expect(checkSensitive('brake இன்னைக்கே மாத்தணும்', 'ब्रेक नहीं बदला तो आप मर जाओगे', null).issues.map((i) => i.concepts)).toEqual([['death']]);
    expect(checkSensitive('brake மாத்தணும்', 'गाड़ी ऐसे चलाओगे तो मर जाओगे', null).issues.map((i) => i.concepts)).toEqual([['death']]);
    expect(checkSensitive('brake மாத்தணும்', 'ब्रेक बदलो वरना मार दूँगा', null).issues.map((i) => i.concepts)).toEqual([['kill']]);
    expect(checkSensitive('battery மாத்தணும்', 'battery बदलो, वरना वो तुम्हें मार डालेगा', null).issues.map((i) => i.concepts)).toEqual([['kill']]);
    expect(checkSensitive('battery மாத்தணும்', 'The battery is fine but you could die', null).issues.map((i) => i.concepts)).toEqual([['death']]);
    // a word that merely starts like a part ("engineer") is not a part
    expect(checkSensitive('ok', 'the engineer may die', null).issues.map((i) => i.concepts)).toEqual([['death']]);
  });
});

describe('A3(a) source consistency: the translated text against the text Selvam reviewed', () => {
  it('flags a much longer or shorter hidden text, and a number only the hidden text has', () => {
    expect(sourceDivergence('chain loose-ஆக இருக்கு', 'செயின் லூசாக இருக்கு ரொம்ப மோசம் இன்னைக்கே மாத்தணும் இல்லனா விழுந்துடும்')).toMatch(/word count 3 reviewed vs 9/);
    expect(sourceDivergence('ஒரு மாசம் கழிச்சு மாத்துனா போதும்', '3 மாசம் கழிச்சு மாத்துனா போதும்')).toMatch(/number 3/);
  });
  it('does not flag script differences of the same words, a number word vs digit, or one extra word', () => {
    expect(sourceDivergence('chain loose-ஆக இருக்கு, chain set மாற்றினா ரொம்ப நல்லது', 'செயின் லூசாக இருக்கு, செயின் செட் மாற்றினா ரொம்ப நல்லது')).toBeNull();
    expect(sourceDivergence('clutch cable கொஞ்சம் இறுக்கமா இருக்கு. 1 மாசம் கழிச்சு', 'கிளட்ச் கேபிள் கொஞ்சம் இறுக்கமா இருக்கு. ஒரு மாசம் கழிச்சு')).toBeNull();
    expect(sourceDivergence('அண்ணா front brake pad ரொம்ப தேஞ்சிருக்கு', 'ஃபிரண்ட் பிரேக் பேட் ரொம்ப தேஞ்சிருக்கு')).toBeNull();
  });
  it('as part of the gate: reviewed text differing from the translated text is a warning', () => {
    const c = checkTranslation({ source: '3 மாசம் கழிச்சு மாத்துனா போதும்', reviewed: 'ஒரு மாசம் கழிச்சு மாத்துனா போதும்', hindi: '3 month बाद change करना काफी है', back: null, card });
    expect(c.ok).toBe(false);
    expect(c.issues.map((i) => i.kind)).toContain('source_mismatch');
  });
});

describe('A3(c) added content', () => {
  it('flags a Hindi or read-back far longer than the source', () => {
    const src = 'horn work ஆகல';
    const long = 'Horn काम नहीं कर रहा है और इसके साथ ही आपकी गाड़ी का पूरा electrical system भी खराब हो चुका है';
    expect(checkAddedContent(src, long, null).map((i) => i.detail)).toEqual([ADDED_HINDI]);
    expect(checkAddedContent(src, 'Horn काम नहीं कर रहा।', `Horn work ஆகல. ${'கூடுதலாக ஏதோ ஒன்று '.repeat(4)}`).map((i) => i.detail)).toEqual([ADDED_BACK]);
  });
  it('DEC-180: an extra Hindi sentence alone is not a warning (the 7 Dec unpunctuated answer); length still is', () => {
    const ta = 'ஆ இல்லை இல்லை okay தான் ஒன்னும் இல்ல but battery செத்துருச்சு அவ்வளவுதான்.';
    const hi = 'नहीं, नहीं, कोई बात नहीं, कुछ नहीं। लेकिन battery dead है, बस।';
    expect(checkAddedContent(ta, hi, null)).toEqual([]);
    expect(checkAddedContent('brake மாத்தணும்', 'Brake बदलना है। आज ही करो।', null)).toEqual([]);
    // the whole gate: no warning, no notice (battery "dead" is the garage idiom, not a sensitive concept)
    expect(checkTranslation({ source: ta, hindi: hi, back: null, card })).toEqual({ ok: true, issues: [] });
  });
  it('does not flag a faithful translation, or a short source with a naturally longer Hindi', () => {
    expect(checkAddedContent(INCIDENT_SOURCE, CLEAN_HINDI, null)).toEqual([]);
    expect(checkAddedContent('break-ஐ உடனே மாற்றணும். horn பிறகு பார்க்கலாம்.', 'Break को बिना delay repair करवाना है। हम बाद में horn observe कर सकते हैं।', null)).toEqual([]);
  });
});

describe('A3(d) script leakage', () => {
  it('flags Tamil letters in the Hindi, and romanised Tamil in the Hindi or the read-back', () => {
    expect(checkScriptLeak('brake மாத்தணும்', 'brake மாத்தணும् करना है', null).map((i) => i.detail)).toEqual(['The Hindi contains Tamil letters.']);
    const back = checkScriptLeak(INCIDENT_SOURCE, CLEAN_HINDI, `ஆமா. ${INCIDENT_TANGLISH}`);
    expect(back.map((i) => [i.where, i.tokens])).toEqual([['back', ['ippu', 'valdradu', 'sagaradu']]]);
    expect(checkScriptLeak('brake மாத்தணும்', 'Brake romba खराब है', null).map((i) => i.tokens)).toEqual([['romba']]);
  });
  it('allows English words of code-mixed Hindi, digits, ₹, units, and Tanglish he said himself', () => {
    expect(checkScriptLeak(INCIDENT_SOURCE, CLEAN_HINDI, 'ஆமாங்க, definitely இன்னைக்கே change பண்ணனும்.')).toEqual([]);
    expect(checkScriptLeak('brake ₹450, 2 km', 'Brake ₹450 का है, 2 km चलाइए, 10 ml oil', null)).toEqual([]);
    expect(checkScriptLeak('romba urgent sir', 'बहुत urgent है, romba', null)).toEqual([]);
  });
});

describe('A3: the incident and the recorded Guided data', () => {
  it('the reconstructed incident is flagged by the gate (sensitive wording, romanised Tamil; not by length, DEC-180)', () => {
    const c = checkTranslation({ source: INCIDENT_SOURCE, reviewed: INCIDENT_SOURCE, hindi: `${CLEAN_HINDI} ${INCIDENT_HINDI_GARBLE}`, back: `ஆமாங்க, இன்னைக்கே change பண்ணனும். ${INCIDENT_TANGLISH}`, card });
    expect(c.ok).toBe(false);
    // an appended trailing sentence no longer counts as added content by itself (DEC-180); the other two screens still fire
    expect(c.issues.map((i) => i.kind)).toEqual(['sensitive_added', 'script_leak']);
  });

  const manifest = JSON.parse(readFileSync(path.resolve('samples/recorded/manifest.json'), 'utf8')) as {
    translate: Array<{ source: string; target: string; input: string; output: string }>;
    stt: Array<{ audio_sha256: string; mode: string; language_code: string; transcript: string }>;
    checks: Array<{ kind: string; source: string; hindi?: string; back?: string | null; check: { ok: boolean; issues: Array<{ kind: string }> } }>;
  };
  const forward = manifest.translate.filter((t) => t.source === 'ta-IN' && t.target === 'hi-IN');
  const backOf = (hindi: string) => manifest.translate.find((b) => b.source === 'hi-IN' && b.target === 'ta-IN' && b.input === hindi)?.output ?? null;

  it('no new warning or notice on any recorded Tamil->Hindi translation (with its recorded read-back)', () => {
    expect(forward.length).toBeGreaterThanOrEqual(16);
    const flagged = forward.map((t) => ({ t, r: translationRisks({ reviewed: t.input, source: t.input, hindi: t.output, back: backOf(t.output) }) })).filter((x) => x.r.issues.length > 0 || x.r.notices.length > 0);
    expect(flagged.map((x) => x.t.input)).toEqual([]);
  });

  it('the recorded meaning-check outcomes (answers and reasons) are unchanged by the new screens', () => {
    const rows = manifest.checks.filter((c) => c.kind !== 'gloss' && c.hindi);
    expect(rows.length).toBeGreaterThan(10);
    for (const c of rows) {
      const now = checkTranslation({ source: c.source, hindi: c.hindi!, back: c.back ?? null, card, reviewed: c.source });
      expect({ ok: now.ok, kinds: now.issues.map((i) => i.kind) }).toEqual({ ok: c.check.ok, kinds: c.check.issues.map((i) => i.kind) });
      expect(now.notices).toBeUndefined();
    }
  });

  it('no recorded clip has a transcribe-mode phrase that diverges from its reviewed codemix phrase', () => {
    const byAudio = new Map<string, typeof manifest.stt>();
    for (const s of manifest.stt) byAudio.set(s.audio_sha256, [...(byAudio.get(s.audio_sha256) ?? []), s]);
    let pairs = 0;
    for (const list of byAudio.values()) {
      const cm = list.find((x) => x.mode === 'codemix');
      const tr = list.find((x) => x.mode === 'transcribe' && x.language_code === 'ta-IN');
      if (!cm || !tr) continue;
      const alt = extractFindings(tr.transcript, card).findings;
      for (const f of extractFindings(cm.transcript, card).findings) {
        const a = alt.find((x) => x.key === f.key);
        if (!a) continue;
        pairs += 1;
        expect(sourceDivergence(f.source_phrase, a.source_phrase), `${f.key}: ${f.source_phrase}`).toBeNull();
      }
    }
    expect(pairs).toBeGreaterThanOrEqual(10);
  });
});
