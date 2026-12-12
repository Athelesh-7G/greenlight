// DEC-386: a Hindi-speaking mechanic. Findings, urgency, negation, voice commands, speech hints and the meaning gate
// for a Hindi source. The Hindi word lists are drafts; these tests pin behaviour, not accuracy.
import { describe, expect, it } from 'vitest';
import { phraseInTranscript } from '../engine/phrase.ts';
import { testRateCard } from '../engine/test-helpers.ts';
import { checkTranslationFromHindi } from './answer-meaning.ts';
import { parseUtterance, spokenUrgency } from './commands.ts';
import { extractFindings } from './findings.ts';
import { keytermsFor } from './keyterms.ts';
import { extractFindingsIn, mechanicItemNames, mechanicKeyterms, MECHANIC_PROFILES } from './mechanic-language.ts';

const card = testRateCard();
const hi = (t: string) => extractFindingsIn(t, card, 'hi');
const shape = (t: string) => hi(t).findings.map((f) => [f.key, f.urgency]);

describe('DEC-386: Hindi findings (the maintainer\'s test sentences)', () => {
  it('DEC-386: "ब्रेक पैड घिस गया है, तुरंत बदलना है। चेन ढीली है।" -> brake pad set (urgent) and the chain', () => {
    const ex = hi('ब्रेक पैड घिस गया है, तुरंत बदलना है। चेन ढीली है।');
    expect(ex.findings.map((f) => [f.key, f.urgency])).toEqual([['brake_pad_set', 'urgent'], ['chain_set', 'unspecified']]);
    expect(ex.findings[0]!.source_phrase).toBe('ब्रेक पैड घिस गया है, तुरंत बदलना है');
    expect(ex.findings[0]!.urgency_phrase).toBe('तुरंत बदलना है');
    expect(ex.unmatched).toEqual([]);
  });
  it('DEC-386: "हॉर्न बाद में देख सकते हैं।" -> horn, can wait', () => {
    expect(shape('हॉर्न बाद में देख सकते हैं।')).toEqual([['horn', 'can_wait']]);
  });
  it('DEC-386: "आगे का टायर खराब है, आज ही बदलना पड़ेगा।" -> front tyre, urgent', () => {
    expect(shape('आगे का टायर खराब है, आज ही बदलना पड़ेगा।')).toEqual([['front_tyre', 'urgent']]);
  });
  it('DEC-386: Hinglish "Brake pad घिस गया है" -> brake pad set', () => {
    expect(shape('Brake pad घिस गया है')).toEqual([['brake_pad_set', 'unspecified']]);
  });
  it('DEC-386: "चेन बदलने की ज़रूरत नहीं है" -> the same negation behaviour as the Tamil equivalent', () => {
    const hiEx = hi('चेन बदलने की ज़रूरत नहीं है');
    const taEx = extractFindings('செயின் மாத்த தேவையில்லை', card);
    const strip = (e: typeof hiEx) => ({ findings: e.findings.map((f) => ({ key: f.key, urgency: f.urgency, urgency_phrase: f.urgency_phrase })), unmatched: e.unmatched.length });
    expect(strip(hiEx)).toEqual(strip(taEx));
    expect(strip(hiEx)).toEqual({ findings: [{ key: 'chain_set', urgency: 'unspecified', urgency_phrase: null }], unmatched: 0 });
    // a negated urgency word is not urgency ("not urgent")
    expect(shape('हॉर्न तुरंत नहीं बदलना है')).toEqual([['horn', 'unspecified']]);
  });
  it('DEC-386: more mechanic sentences', () => {
    expect(shape('पीछे का टायर घिस गया है, अगले महीने बदल लेना।')).toEqual([['rear_tyre', 'can_wait']]);
    expect(shape('बैटरी कमजोर है। इसे अभी के अभी बदलो।')).toEqual([['battery', 'urgent']]);
    expect(shape('क्लच वायर ढीला है, उसे मत टालो।')).toEqual([['clutch_cable', 'urgent']]);
    expect(shape('स्पार्क प्लग ठीक है, बदलने की ज़रूरत नहीं।')).toEqual([['spark_plug', 'unspecified']]);
    // "और" ends a clause: the horn's "later" does not spill onto the brake pad
    expect(shape('भैया, ब्रेक पैड भी घिस गया है और हॉर्न बाद में।')).toEqual([['brake_pad_set', 'unspecified'], ['horn', 'can_wait']]);
    expect(shape('ब्रेक पैड घिस गया है और तुरंत बदलना है')).toEqual([['brake_pad_set', 'urgent']]);
    expect(shape('टायरों में हवा कम है')).toEqual([['front_tyre', 'unspecified']]);
  });
  it('DEC-386: sentences that must yield nothing', () => {
    for (const t of ['भैया, गाड़ी अच्छी चल रही है।', 'कोई दिक्कत नहीं है।', 'चाय पी लो भैया।', 'अभी ठीक है।', 'सर, दस मिनट में हो जाएगा।', 'नमस्ते जी']) {
      const ex = hi(t);
      expect(ex.findings, t).toEqual([]);
      expect(ex.unmatched, t).toEqual([]);
    }
  });
  it('DEC-386: a part not on the card goes to Needs attention (never a finding)', () => {
    const ex = hi('साइलेंसर से आवाज़ आ रही है।');
    expect(ex.findings).toEqual([]);
    expect(ex.unmatched.map((u) => u.text)).toEqual(['साइलेंसर से आवाज़ आ रही है']);
    // "oil leak" is a topic for diagnosis, not an engine-oil change (DEC-58 unchanged in Hindi)
    const leak = hi('इंजन ऑयल लीक हो रहा है।');
    expect(leak.findings).toEqual([]);
    expect(leak.unmatched).toHaveLength(1);
  });
  it('DEC-386 GL-17: every Hindi source phrase is an exact slice of the transcript', () => {
    const t = 'ब्रेक पैड घिस गया है, तुरंत बदलना है। चेन ढीली है। हॉर्न बाद में देख सकते हैं।';
    for (const f of hi(t).findings) {
      expect(t.slice(f.start, f.end)).toBe(f.source_phrase);
      expect(phraseInTranscript(f.source_phrase, t)).toBe(true);
    }
  });
  it('DEC-386: a Tamil case extracts exactly as before (the Hindi path is chosen only by the language)', () => {
    const t = 'Brake pad தேஞ்சிருக்கு, உடனே மாத்தணும். Horn அப்புறம் பார்த்துக்கலாம்.';
    expect(extractFindingsIn(t, card, 'ta')).toEqual(extractFindings(t, card));
    expect(extractFindingsIn(t, card)).toEqual(extractFindings(t, card));
    // and Devanagari words mean nothing to the Tamil lists
    expect(extractFindings('ब्रेक पैड घिस गया है, तुरंत बदलना है', card).findings.map((f) => f.urgency)).not.toContain('urgent');
  });
});

describe('DEC-386: voice commands in a Hindi case', () => {
  const items = card.items.map((i) => ({ key: i.key, names: mechanicItemNames(i, 'hi') }));
  it('DEC-386: "सब ले लो" accepts every pending finding', () => {
    const r = parseUtterance('सब ले लो', { role: 'mechanic', screen: 'findings', items, findings: ['brake_pad_set', 'chain_set'] });
    expect(r).toEqual({ commands: [{ command: 'accept', args: { key: 'brake_pad_set' } }, { command: 'accept', args: { key: 'chain_set' } }] });
  });
  it('DEC-386: Hindi item names reach the grammar (they do not with the Tamil lexicon)', () => {
    const ctx = (lang: 'ta' | 'hi') => ({ role: 'mechanic' as const, screen: 'findings' as const, items: card.items.map((i) => ({ key: i.key, names: mechanicItemNames(i, lang) })), caseItems: ['chain_set'], findings: ['horn'] });
    expect(parseUtterance('चेन हटाओ', ctx('hi'))).toEqual({ commands: [{ command: 'remove_item', args: { key: 'chain_set' } }] });
    expect(parseUtterance('हॉर्न नहीं चाहिए', ctx('hi'))).toEqual({ commands: [{ command: 'dismiss', args: { key: 'horn' } }] });
    expect(parseUtterance('हॉर्न तुरंत ले लो', ctx('hi'))).toEqual({ commands: [{ command: 'accept', args: { key: 'horn', urgency: 'urgent' } }] });
    expect(parseUtterance('ब्रेक पैड जोड़ो', ctx('hi'))).toEqual({ commands: [{ command: 'add_item', args: { key: 'brake_pad_set' } }] });
    expect(parseUtterance('चेन हटाओ', ctx('ta'))).toEqual({ none: true });
  });
  it('DEC-386 DEC-300: a Devanagari urgency word is found and its phrase matches the command transcript (GL-10)', () => {
    for (const [t, u] of [['चेन तुरंत बदलो', 'urgent'], ['हॉर्न बाद में', 'can_wait'], ['हॉर्न, बाद में!', 'can_wait']] as const) {
      const s = spokenUrgency(t);
      expect(s?.urgency, t).toBe(u);
      expect(phraseInTranscript(s!.phrase, t), t).toBe(true);
    }
    expect(spokenUrgency('चेन तुरंत नहीं')).toBeNull();
  });
  it('DEC-386: the mechanic lexicon names: Tamil unchanged, Hindi without Tamil script', () => {
    const brake = card.items.find((i) => i.key === 'brake_pad_set')!;
    expect(mechanicItemNames(brake, 'ta')).toEqual([...brake.aliases, brake.labels.en, brake.labels.ta]);
    const names = mechanicItemNames(brake, 'hi');
    expect(names).toContain('ब्रेक पैड');
    expect(names).toContain('brake pad');
    expect(names.some((n) => /[஀-௿]/u.test(n))).toBe(false);
  });
});

describe('DEC-386: speech settings and hints', () => {
  it('DEC-386: Tamil hints are exactly the DEC-178 mechanic list; Hindi hints are Devanagari-first, no Tamil', () => {
    expect(mechanicKeyterms(card, 'ta')).toEqual(keytermsFor(card, 'mechanic'));
    const h = mechanicKeyterms(card, 'hi');
    expect(h.length).toBeGreaterThan(0);
    expect(h.length).toBeLessThanOrEqual(50);
    expect(h[0]).toBe(card.items[0]!.labels.hi);
    expect(h.some((t) => /[஀-௿]/u.test(t))).toBe(false);
  });
  it('DEC-386: the Tamil profile holds exactly the values the speech service used before', () => {
    expect(MECHANIC_PROFILES.ta).toMatchObject({ sttCode: 'ta-IN', allowedCodes: ['ta-IN', 'en-IN'], scripts: ['Tamil', 'Latin'], wrongLanguage: 'I could not understand this language. Please speak Tamil.' });
    expect(MECHANIC_PROFILES.hi).toMatchObject({ sttCode: 'hi-IN', allowedCodes: ['hi-IN', 'en-IN'], scripts: ['Devanagari', 'Latin'] });
  });
});

describe('DEC-386: the meaning gate for a Hindi source', () => {
  const SRC = 'ब्रेक पैड घिस गया है, तुरंत बदलना है। हॉर्न बाद में देख सकते हैं।';
  it('DEC-386: English output that keeps now, later and both items passes', () => {
    const c = checkTranslationFromHindi({ source: SRC, out: 'The brake pad is worn, change it immediately. The horn can be checked later.', back: 'ब्रेक पैड घिस गया है, तुरंत बदलें। हॉर्न बाद में देखा जा सकता है।', target: 'en', card });
    expect(c).toEqual({ ok: true, issues: [] });
  });
  it('DEC-386: English that loses the urgency, says "already" or drops an item is flagged', () => {
    const c = checkTranslationFromHindi({ source: SRC, out: 'The brake pad was already changed.', back: null, target: 'en', card });
    expect(c.ok).toBe(false);
    expect(c.issues.map((i) => i.kind).sort()).toEqual(['inversion', 'item_lost', 'later_lost', 'urgency_lost'].sort());
  });
  it('DEC-386: a Hindi read-back that loses the "now" is flagged', () => {
    const c = checkTranslationFromHindi({ source: SRC, out: 'The brake pad is worn, change it immediately. The horn can wait, later.', back: 'ब्रेक पैड घिसा है। हॉर्न बाद में।', target: 'en', card });
    expect(c.issues.map((i) => i.kind)).toEqual(['back_urgency_lost']);
  });
  it('DEC-386: Telugu without a Hindi read-back is NOT CHECKED (fails closed), never passed', () => {
    const c = checkTranslationFromHindi({ source: SRC, out: 'బ్రేక్ ప్యాడ్ అరిగిపోయింది.', back: null, target: 'te', card });
    expect(c.ok).toBe(false);
    expect(c.issues.map((i) => i.kind)).toEqual(['read_back_missing']);
    expect(c.issues[0]!.detail).toMatch(/not checked/);
  });
  it('DEC-386: Telugu judged through its Hindi read-back: pass, and item/urgency loss', () => {
    const ok = checkTranslationFromHindi({ source: SRC, out: 'బ్రేక్ ప్యాడ్ అరిగిపోయింది, వెంటనే మార్చాలి. హారన్ తర్వాత చూడవచ్చు.', back: 'ब्रेक पैड घिस गया है, तुरंत बदलना है। हॉर्न बाद में देख सकते हैं।', target: 'te', card });
    expect(ok).toEqual({ ok: true, issues: [] });
    const bad = checkTranslationFromHindi({ source: SRC, out: 'బ్రేక్ ప్యాడ్ అరిగిపోయింది.', back: 'ब्रेक पैड घिस गया है।', target: 'te', card });
    expect(bad.issues.map((i) => i.kind).sort()).toEqual(['back_urgency_lost', 'item_lost', 'later_lost'].sort());
  });
  it('DEC-386: Telugu with Hindi letters is a script leak', () => {
    const c = checkTranslationFromHindi({ source: 'हॉर्न बाद में', out: 'హారన్ बाद में', back: 'हॉर्न बाद में', target: 'te', card });
    expect(c.issues.map((i) => i.kind)).toContain('script_leak');
  });
  it('DEC-386: a target the gate cannot judge (Hindi, Tamil) is not checked', () => {
    for (const target of ['hi', 'ta']) {
      const c = checkTranslationFromHindi({ source: SRC, out: SRC, back: SRC, target, card });
      expect(c.ok).toBe(false);
      expect(c.issues.at(-1)!.kind).toBe('read_back_missing');
    }
  });
});
