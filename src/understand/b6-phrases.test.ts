// B6 Task 3: word-list gaps found in the real Saaras transcripts of the S1-S4 clips (results/record-samples-stt.json).
// Each addition is tested on the exact transcript (DEC-117).
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadRateCardFile } from '../ledger/rate-card-file.ts';
import { checkEnglishGloss, checkTranslation } from './answer-meaning.ts';
import { extractFindings } from './findings.ts';

const card = loadRateCardFile(path.resolve('config/rate-card.json'));
const ex = (t: string) => {
  const r = extractFindings(t, card);
  return { f: r.findings.map((x) => [x.key, x.urgency]), u: r.unmatched.map((x) => x.text) };
};

describe('B6 findings phrases (reviewed by native speakers)', () => {
  it('S2: "இன்னைக்கே" (today itself) after a symptom with "ஆகலை" makes the battery urgent; nothing is left over', () => {
    expect(ex('Sir, battery ரொம்ப weak-ஆக இருக்குது. காலையில் self start ஆகலை. இது இன்னைக்கே மாற்றிடலாம். Headlight bulb-உம் மங்கலாக எரியுது. ராத்திரியும் ஓட்டுனா கஷ்டம். அதையும் மாற்றினா நல்லது.')).toEqual({
      f: [
        ['battery', 'urgent'],
        ['headlight_bulb', 'unspecified'],
      ],
      u: [],
    });
  });

  it('S3: "உடனே" after one symptom clause, "மாசம் கழிச்சு" (after a month, digit or word) = can wait, "தேவையில்லை" stays with the spark plug', () => {
    for (const t of [
      'அண்ணா முன்னாடி tyre ரொம்ப தேஞ்சிருக்கு. மழையில வழுக்கும். உடனே மாத்தணும். clutch cable கொஞ்சம் இறுக்கமா இருக்கு. 1 மாசம் கழிச்சு மாத்துனா போதும். spark plug-உம் பழசு. ஆனா இப்போ தேவையில்லை.',
      'அண்ணா முன்னாடி டயர் ரொம்ப தேஞ்சிருக்கு. மழையில வழுக்கும். உடனே மாத்தணும். கிளட்ச் கேபிள் கொஞ்சம் இறுக்கமா இருக்கு. ஒரு மாசம் கழிச்சு மாத்துனா போதும். ஸ்பார்க் பிளக்கும் பழசு. ஆனா இப்போ தேவையில்லை.',
    ]) {
      expect(ex(t)).toEqual({
        f: [
          ['front_tyre', 'urgent'],
          ['clutch_cable', 'can_wait'],
          ['spark_plug', 'unspecified'],
        ],
        u: [],
      });
    }
  });

  it('S4: an oil LEAK is not an engine-oil change: it goes to Needs attention with its follow-up; a leading "அப்புறம்" means "then", not "later"', () => {
    expect(ex('Sir, brake pad தேஞ்சிருக்கு. இல்லை இல்லை, front brake pad தான். அது urgent. அப்புறம் கொஞ்சம் oil leak இருக்கு. அது என்னன்னு பார்க்கணும்.')).toEqual({
      f: [['brake_pad_set', 'urgent']],
      u: ['அப்புறம் கொஞ்சம் oil leak இருக்கு. அது என்னன்னு பார்க்கணும்'],
    });
    expect(ex('சார், பிரேக் பேட் தேஞ்சிருக்கு. இல்லை இல்லை, ஃபிரண்ட் பிரேக் பேட் தான். அது அர்ஜெண்ட். அப்புறம் கொஞ்சம் ஆயில் லீக் இருக்கு. அது என்னன்னு பார்க்கணும்.').u).toEqual(['அப்புறம் கொஞ்சம் ஆயில் லீக் இருக்கு. அது என்னன்னு பார்க்கணும்']);
    // An oil change is still an engine-oil item, and a "-லாம்" verb after அப்புறம் is still "later".
    expect(ex('engine oil மாத்தணும், அப்புறம் பார்த்துக்கலாம்.').f).toEqual([['engine_oil', 'can_wait']]);
    expect(ex('horn work ஆகல. அப்புறம் பார்த்துக்கலாம்.').f).toEqual([['horn', 'can_wait']]);
  });

  it('"தள்ளிப்போட வேண்டாம்" (do not postpone) is urgency, not a negation of it; "அடுத்த வாரம்" (next week) can wait', () => {
    expect(ex('battery-ஐ தள்ளிப்போட வேண்டாம்.').f).toEqual([['battery', 'urgent']]);
    expect(ex('headlight bulb-அ அடுத்த வாரம் மாத்திக்கலாம்.').f).toEqual([['headlight_bulb', 'can_wait']]);
  });

  it('only ONE part-less clause may sit between a finding and the clause that continues it (otherwise Needs attention)', () => {
    // Phase 4 D3 (DEC-181): the repair-only clause now joins the unknown part next to it (one entry per unknown part)
    expect(ex('brake pad தேஞ்சிருக்கு. seat கிழிஞ்சிருக்கு. silencer உடைஞ்சிருக்கு. உடனே மாத்தணும்.')).toEqual({ f: [['brake_pad_set', 'unspecified']], u: ['seat கிழிஞ்சிருக்கு', 'silencer உடைஞ்சிருக்கு. உடனே மாத்தணும்'] });
  });
});

describe('B6 meaning gate phrases (reviewed by native speakers)', () => {
  it('S2 negation: "don\'t postpone" translated as "postpone" is an inversion; "मत टालिए" passes the urgency check', () => {
    const source = 'தள்ளிப் போடாதீங்க. வண்டி நடுவுல நின்னுடும். Headlight bulb-அ அடுத்த வாரம் மாத்திக்கலாம்.';
    const bad = checkTranslation({ source, hindi: 'इसे टाल दीजिए। गाड़ी बीच रास्ते में रुक जाएगी। Headlight bulb अगले हफ़्ते बदल सकते हैं।', back: null, card });
    expect(bad.issues.map((i) => i.kind)).toEqual(['inversion', 'urgency_lost']);
    const good = checkTranslation({ source, hindi: 'इसे मत टालिए, गाड़ी बीच रास्ते में रुक जाएगी। Headlight bulb अगले हफ़्ते बदल सकते हैं।', back: null, card });
    expect(good).toEqual({ ok: true, issues: [] });
  });

  it('"இன்றைக்கே" (today itself) is urgency; "ஒரு மாதம் … அடுத்த வாரம்" style later words need a later idea in Hindi', () => {
    const r = checkTranslation({ source: 'tyre-ஐ மட்டும் இன்றைக்கே மாற்றிருங்க.', hindi: 'सिर्फ़ tyre बदल दीजिए।', back: null, card });
    expect(r.issues.map((i) => i.kind)).toEqual(['urgency_lost']);
    expect(checkTranslation({ source: 'clutch cable ஒரு மாசம் கழிச்சு மாத்தலாம்.', hindi: 'clutch cable एक महीने बाद बदल सकते हैं।', back: null, card }).ok).toBe(true);
    // Code-mixed Hindi as Mayura returned it for the S3 clutch reason ("एक month बाद").
    expect(checkTranslation({ source: 'clutch cable கொஞ்சம் இறுக்கமா இருக்கு. 1 மாசம் கழிச்சு மாத்துனா போதும்', hindi: 'Clutch cable एक month बाद change करना enough होगा', back: null, card }).issues.map((i) => i.kind)).toEqual([]);
  });

  it('"break" (Saaras spelling) counts as the brake in the Tamil, so a Hindi that drops it is flagged', () => {
    const r = checkTranslation({ source: 'break-ஐ உடனே மாத்தணும். horn பிறகு பார்க்கலாம்.', hindi: 'हॉर्न बाद में देख सकते हैं। तुरंत बदलिए।', back: null, card });
    expect(r.issues.map((i) => i.kind)).toEqual(['item_lost']);
  });

  it('English glosses: the same now/already/later/postpone screening', () => {
    expect(checkEnglishGloss({ source: 'பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.', english: 'You can already change the brake. We can look at the horn later.', card }).issues.map((i) => i.kind)).toEqual(['inversion', 'urgency_lost']);
    expect(checkEnglishGloss({ source: 'தள்ளிப் போடாதீங்க.', english: 'Postpone it.', card }).issues.map((i) => i.kind)).toEqual(['inversion', 'urgency_lost']);
    expect(checkEnglishGloss({ source: 'தள்ளிப் போடாதீங்க.', english: "Don't postpone it.", card }).ok).toBe(true);
  });
});
