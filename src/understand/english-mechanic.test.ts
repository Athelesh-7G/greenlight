// DEC-397: an English-speaking mechanic. Rule-based English findings on the garage and RO cards (GL-17: every phrase is
// in the transcript), the English-source meaning gate (English read-back; no Tamil-script screens), the pair matrix and
// the English voice-command words. Tamil and Hindi behaviour is unchanged (the English names live only in the packs'
// `english` lists, read only for an English case).
import { describe, expect, it } from 'vitest';
import { phraseInTranscript } from '../engine/phrase.ts';
import { loadDomainCard } from '../ledger/rate-card-file.ts';
import { checkTranslationFromEnglish } from './answer-meaning.ts';
import { parseUtterance, spokenUrgency } from './commands.ts';
import { packOf } from './domain-pack.ts';
import { extractFindings, mechanicAliases } from './findings.ts';
import { keytermsFor } from './keyterms.ts';
import { CUSTOMER_LANGUAGES_FOR, customerLanguageAllowed, extractFindingsIn, mechanicItemNames, MECHANIC_PROFILES } from './mechanic-language.ts';

const garage = loadDomainCard('garage');
const ro = loadDomainCard('ro');
const SENTENCE = 'front brake pad is worn, change it urgently, the chain is loose, the horn can wait';
const RO_SENTENCE = 'the sediment filter is choked, change it urgently, the membrane is weak, the tap can wait';
const keysUrg = (t: string, card = garage) => extractFindingsIn(t, card, 'en').findings.map((f) => [f.key, f.urgency]);

describe('DEC-397: English findings', () => {
  it('the reference sentence gives the three findings and "can wait" on the garage card', () => {
    expect(keysUrg(SENTENCE)).toEqual([['brake_pad_set', 'urgent'], ['chain_set', 'unspecified'], ['horn', 'can_wait']]);
  });

  it('the RO counterpart gives the three findings and "can wait" on the RO card', () => {
    expect(keysUrg(RO_SENTENCE, ro)).toEqual([['ro_sediment_filter', 'urgent'], ['ro_membrane', 'unspecified'], ['ro_pipe_fitting', 'can_wait']]);
  });

  it('GL-17: every source phrase and urgency phrase is an exact slice of the transcript', () => {
    const texts = [SENTENCE, 'Sir, the front brake pads are almost finished, we must change them today itself. The engine oil is very dirty, change it now.', 'The rear tyre is worn out and the tube is punctured. Replace the rear tyre immediately. The air filter is dirty but it is not urgent.'];
    for (const t of texts) {
      const ex = extractFindingsIn(t, garage, 'en');
      expect(ex.findings.length).toBeGreaterThan(0);
      for (const f of ex.findings) {
        expect(t.slice(f.start, f.end)).toBe(f.source_phrase);
        expect(phraseInTranscript(f.source_phrase, t)).toBe(true);
        if (f.urgency_phrase) expect(phraseInTranscript(f.urgency_phrase, t)).toBe(true);
      }
    }
  });

  it('English urgency words: "not urgent" / "no hurry" mean can wait; "don\'t delay" means urgent; bare "now" is not urgency', () => {
    expect(keysUrg('The air filter is dirty, not urgent.')).toEqual([['air_filter', 'can_wait']]);
    expect(keysUrg('Spark plug needs replacing, no hurry for that.')).toEqual([['spark_plug', 'can_wait']]);
    expect(keysUrg("The battery is weak, don't delay it.")).toEqual([['battery', 'urgent']]);
    expect(keysUrg('The horn is fine now.')).toEqual([['horn', 'unspecified']]);
    expect(keysUrg('Front tyre is good, no need to change it.')).toEqual([['front_tyre', 'unspecified']]);
  });

  it('pack English aliases cover plurals and common names ("brake pads", "flat tyre", "UV bulb")', () => {
    expect(keysUrg('Both brake pads are gone.')).toEqual([['brake_pad_set', 'unspecified']]);
    expect(keysUrg('He came with a flat tyre.')).toEqual([['puncture_repair', 'unspecified']]);
    expect(keysUrg('The UV bulb is not glowing.', ro)).toEqual([['ro_uv_lamp', 'unspecified']]);
  });

  it('an unknown part goes to Needs attention, never to a card item', () => {
    const ex = extractFindingsIn('There is an oil leak near the engine.', garage, 'en');
    expect(ex.findings).toEqual([]);
    expect(ex.unmatched.map((u) => u.text)).toEqual(['There is an oil leak near the engine']);
  });

  it('every pack English alias names an item on its own card and no alias text names two items', () => {
    for (const card of [garage, ro]) {
      const english = packOf(card).english!;
      expect(english.aliases.length).toBeGreaterThan(10);
      for (const a of english.aliases) expect(card.items.some((i) => i.key === a.key), `${a.key}`).toBe(true);
      const owner = new Map<string, string>();
      for (const { key, alias } of mechanicAliases(card, 'en')) {
        expect(owner.get(alias) ?? key, `"${alias}"`).toBe(key);
        owner.set(alias, key);
      }
    }
  });

  it('Tamil and Hindi are unchanged: their alias lists hold no pack English alias', () => {
    const extra = new Set(packOf(garage).english!.aliases.map((a) => a.alias));
    for (const lang of ['ta', 'hi'] as const) expect(mechanicAliases(garage, lang).filter((a) => extra.has(a.alias) && !garage.items.some((i) => i.aliases.includes(a.alias)))).toEqual([]);
    const tanglish = 'Brake pad தேஞ்சிருக்கு, உடனே மாத்தணும். Horn அப்புறம் பார்த்துக்கலாம்.';
    expect(extractFindingsIn(tanglish, garage, 'ta')).toEqual(extractFindings(tanglish, garage));
  });

  it('the English profile: en-IN, Latin script only, its own refusal message', () => {
    expect(MECHANIC_PROFILES.en).toMatchObject({ sttCode: 'en-IN', allowedCodes: ['en-IN'], scripts: ['Latin'], wrongLanguage: 'I could not understand this language. Please speak English.', nameEn: 'English' });
  });

  it('English speech hints and voice-command names are Latin script only, within the provider limits', () => {
    const hints = keytermsFor(garage, 'english');
    expect(hints.length).toBeGreaterThan(10);
    expect(hints.length).toBeLessThanOrEqual(50);
    expect(hints.every((h) => /^[\p{Script=Latin}\s'-]+$/u.test(h) && h.length <= 64)).toBe(true);
    for (const item of garage.items) expect(mechanicItemNames(item, 'en').every((n) => !/[஀-௿ऀ-ॿ]/u.test(n))).toBe(true);
  });
});

describe('DEC-397: the pair matrix', () => {
  it('Tamil -> hi/en/te, Hindi -> en/te, English -> hi/te; never the same language', () => {
    expect(CUSTOMER_LANGUAGES_FOR).toEqual({ ta: ['hi', 'en', 'te'], hi: ['en', 'te'], en: ['hi', 'te'] });
    expect(customerLanguageAllowed('en', 'en')).toBe(false);
    expect(customerLanguageAllowed('hi', 'hi')).toBe(false);
    expect(customerLanguageAllowed('en', 'ta')).toBe(false);
  });
});

describe('DEC-397: the English-source meaning gate', () => {
  const SRC = 'Change the brake pad right now, the horn can wait.';
  const HI = 'ब्रेक पैड अभी बदलें, हॉर्न बाद में देख सकते हैं।';

  it('a faithful Hindi with a faithful English read-back passes', () => {
    expect(checkTranslationFromEnglish({ source: SRC, out: HI, back: SRC, target: 'hi', card: garage })).toEqual({ ok: true, issues: [] });
  });

  it('Hindi that drops "now", "later" and the horn is flagged; so is a read-back that loses "now"', () => {
    const r = checkTranslationFromEnglish({ source: SRC, out: 'ब्रेक पैड बदला जा सकता है।', back: 'The brake pad can be changed.', target: 'hi', card: garage });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.kind)).toEqual(expect.arrayContaining(['urgency_lost', 'later_lost', 'item_lost', 'back_urgency_lost']));
  });

  it('"already" in the Hindi or the English read-back is an inversion; "don\'t delay" coming back as "delay" too', () => {
    expect(checkTranslationFromEnglish({ source: SRC, out: `${HI} पहले ही बदल दिया`, back: SRC, target: 'hi', card: garage }).issues.map((i) => i.kind)).toContain('inversion');
    expect(checkTranslationFromEnglish({ source: SRC, out: HI, back: 'The brake pad was already changed, the horn can wait.', target: 'hi', card: garage }).issues.map((i) => i.kind)).toContain('back_inversion');
    const src = "Don't delay the brake pad.";
    expect(checkTranslationFromEnglish({ source: src, out: 'ब्रेक पैड में देरी मत कीजिए, तुरंत बदलें।', back: 'Delay the brake pad.', target: 'hi', card: garage }).issues.map((i) => i.kind)).toContain('back_inversion');
  });

  it('"change it today" comes out as plain आज without a false "now lost"', () => {
    expect(checkTranslationFromEnglish({ source: 'Change the horn today.', out: 'हॉर्न आज बदलें।', back: 'Change the horn today.', target: 'hi', card: garage }).ok).toBe(true);
  });

  it('no Tamil-script assumptions: English words in the source or the read-back raise no script or Tanglish screen', () => {
    // English words that end like romanised Tamil ("south", "booth"-like endings) and Latin words in code-mixed Hindi.
    const src = 'The horn button is stuck, I will check the wiring and the switch later.';
    const out = 'हॉर्न का button अटका है, मैं wiring और switch बाद में check करूँगा।';
    const r = checkTranslationFromEnglish({ source: src, out, back: src, target: 'hi', card: garage });
    expect(r.issues.filter((i) => i.kind === 'script_leak')).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('a Hindi output with no Devanagari, or with Tamil letters, is a script problem', () => {
    expect(checkTranslationFromEnglish({ source: SRC, out: '[hi-IN] Change the brake pad right now', back: null, target: 'hi', card: garage }).issues.map((i) => i.kind)).toContain('script_leak');
    expect(checkTranslationFromEnglish({ source: SRC, out: `${HI} பிரேக்`, back: SRC, target: 'hi', card: garage }).issues.map((i) => i.kind)).toContain('script_leak');
  });

  it('Telugu is judged only through the English read-back and fails closed without one', () => {
    const te = 'బ్రేక్ ప్యాడ్ వెంటనే మార్చాలి, హారన్ తర్వాత చూడవచ్చు.';
    expect(checkTranslationFromEnglish({ source: SRC, out: te, back: SRC, target: 'te', card: garage })).toEqual({ ok: true, issues: [] });
    expect(checkTranslationFromEnglish({ source: SRC, out: te, back: null, target: 'te', card: garage })).toMatchObject({ ok: false, issues: [{ kind: 'read_back_missing' }] });
    const lost = checkTranslationFromEnglish({ source: SRC, out: te, back: 'Change the brake pad.', target: 'te', card: garage });
    expect(lost.issues.map((i) => i.kind)).toEqual(expect.arrayContaining(['back_urgency_lost', 'later_lost', 'item_lost']));
  });

  it('any other target is not checked (fail closed)', () => {
    expect(checkTranslationFromEnglish({ source: SRC, out: SRC, back: SRC, target: 'en', card: garage })).toMatchObject({ ok: false, issues: [{ kind: 'read_back_missing' }] });
  });

  it('sensitive wording that is not in the English source is flagged', () => {
    const r = checkTranslationFromEnglish({ source: 'Change the brake pad right now.', out: 'ब्रेक पैड अभी बदलें, वरना मौत हो सकती है।', back: 'Change the brake pad right now, or you may die.', target: 'hi', card: garage });
    expect(r.issues.map((i) => i.kind)).toContain('sensitive_added');
  });
});

describe('DEC-397: English voice commands (the shared grammar)', () => {
  const items = garage.items.map((i) => ({ key: i.key, names: mechanicItemNames(i, 'en') }));
  const ctx = { role: 'mechanic' as const, screen: 'findings' as const, items, findings: ['brake_pad_set', 'chain_set', 'horn'], caseItems: ['horn'] };
  const first = (t: string) => {
    const r = parseUtterance(t, ctx);
    return 'none' in r ? null : r.commands;
  };

  it('accept all, use transcript, accept with urgency, add, remove, dismiss', () => {
    expect(first('accept all')!.map((c) => c.command)).toEqual(['accept', 'accept', 'accept']);
    expect(first('use this')).toEqual([{ command: 'use_transcript', args: {} }]);
    expect(first('accept brake pad right away')).toEqual([{ command: 'accept', args: { key: 'brake_pad_set', urgency: 'urgent' } }]);
    expect(first('accept chain next week')).toEqual([{ command: 'accept', args: { key: 'chain_set', urgency: 'can_wait' } }]);
    expect(first('add spark plug')).toEqual([{ command: 'add_item', args: { key: 'spark_plug' } }]);
    expect(first('dismiss horn')).toEqual([{ command: 'dismiss', args: { key: 'horn' } }]);
  });

  it('"not urgent" states no urgency (as the server reads it)', () => {
    expect(first('add air filter not urgent')).toEqual([{ command: 'add_item', args: { key: 'air_filter' } }]);
    expect(spokenUrgency('add air filter not urgent')).toBeNull();
  });

  it('Send, Send answer and override stay tap-only: voice only highlights the button', () => {
    for (const [t, target] of [['send', 'send'], ['send it', 'send'], ['send answer', 'send-answer'], ['override', 'override']] as const) expect(first(t)).toEqual([{ command: 'tap', args: { target } }]);
  });
});
