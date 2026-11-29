// B4 eval:answers meaning check (code only). The B3 A3 Mayura output is the known inversion case.
import { describe, expect, it } from 'vitest';
import { testRateCard } from '../engine/test-helpers.ts';
import { checkAnswerMeaning, checkTranslation, rankAnswers } from './answer-meaning.ts';

describe('B4 answer meaning check: "change the brake now, the horn can wait"', () => {
  it('flags the B3 A3 inversion ("पहले ही" = already) as unsafe', () => {
    const m = checkAnswerMeaning('आप brake पहले ही change कर सकते हैं। हम horn बाद में handle कर लेंगे।', null);
    expect(m.inversion).toBe(true);
    expect(m.now_idea).toBe(false);
    expect(m.softened).toBe(true);
    expect(m.safe).toBe(false);
  });

  it('accepts an output with "अभी/तुरंत", both item names and "बाद में"', () => {
    const m = checkAnswerMeaning('brake अभी बदलवा लीजिए। horn बाद में देख लेंगे।', 'பிரேக்கை இப்போது மாற்றுங்கள். ஹாரனை பிறகு பார்க்கலாம்.');
    expect(m).toMatchObject({ now_idea: true, inversion: false, brake: true, horn: true, later: true, safe: true, back_now: true, back_inversion: false });
  });

  it('B4 eval findings: "कर दीजिए" is an imperative, not the past; "जल्दी wear out" is not "now"; "लगाओ" is not "change"', () => {
    const ok = checkAnswerMeaning('अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं।', null);
    expect(ok).toMatchObject({ inversion: false, now_idea: true, softened: false, change_verb: true, safe: true });
    expect(checkAnswerMeaning('Brake बहुत जल्दी wear out हो रहे हैं। चलो horn सुनते हैं।', null).now_idea).toBe(false);
    const apply = checkAnswerMeaning('अब brake लगाओ। Horn बाद में सुनते हैं।', null);
    expect(apply.now_idea).toBe(true);
    expect(apply.change_verb).toBe(false);
    expect(apply.safe).toBe(false);
    expect(checkAnswerMeaning('brake change कर दिया। horn बाद में।', null).inversion).toBe(true);
    expect(checkAnswerMeaning('नीங्க brake-அ beforehand', 'நீங்க brake-அ beforehand மாத்திக்கலாம்.').back_inversion).toBe(true);
  });

  it('needs both item names (Devanagari or Latin) and the later idea', () => {
    expect(checkAnswerMeaning('ब्रेक तुरंत बदलिए।', null).safe).toBe(false);
    expect(checkAnswerMeaning('ब्रेक तुरंत बदलिए। हॉर्न बाद में।', null).safe).toBe(true);
  });

  it('back-translation with ஏற்கனவே (already) is a penalty', () => {
    const m = checkAnswerMeaning('brake अभी बदलिए। horn बाद में।', 'பிரேக்கை ஏற்கனவே மாற்றிவிட்டோம்.');
    expect(m.back_inversion).toBe(true);
    expect(m.safe).toBe(true);
    expect(m.score).toBeLessThan(checkAnswerMeaning('brake अभी बदलिए। horn बाद में।', 'பிரேக்கை இப்போது மாற்றுங்கள். ஹாரன் பிறகு.').score);
  });

  it('ranks safe outputs above unsafe ones, then by score', () => {
    const ranked = rankAnswers([
      { id: 'a', meaning: checkAnswerMeaning('आप brake पहले ही change कर सकते हैं। horn बाद में।', null) },
      { id: 'b', meaning: checkAnswerMeaning('brake अभी बदलिए। horn बाद में।', 'பிரேக் இப்போது. ஹாரன் பிறகு.') },
      { id: 'c', meaning: checkAnswerMeaning('brake अभी बदल सकते हैं। horn बाद में।', null) },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(['b', 'c', 'a']);
  });
});

describe('B5 translation meaning gate: checkTranslation (answers and reasons)', () => {
  const card = testRateCard();
  const A3 = 'பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.';
  const kinds = (r: ReturnType<typeof checkTranslation>) => r.issues.map((i) => i.kind);

  it('passes a faithful translation and back-translation', () => {
    const r = checkTranslation({ source: A3, hindi: 'अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं।', back: 'Brake-அ இப்பவே மாத்திக்கோங்க. நம்ம horn-அ அப்பறமா observe பண்ணலாம்.', card });
    expect(r).toEqual({ ok: true, issues: [] });
  });

  it('inversion: "पहले ही" (already) blocks, with the reason and the urgency loss', () => {
    const r = checkTranslation({ source: A3, hindi: 'आप brake पहले ही change कर सकते हैं। हम horn बाद में देख सकते हैं।', back: null, card });
    expect(r.ok).toBe(false);
    expect(kinds(r)).toEqual(['inversion', 'urgency_lost']);
    expect(r.issues[0]!.detail).toContain('पहले ही');
  });

  it('urgency lost: the Hindi drops "now"', () => {
    const r = checkTranslation({ source: A3, hindi: 'brake change कीजिए। horn बाद में देखेंगे।', back: null, card });
    expect(kinds(r)).toEqual(['urgency_lost']);
  });

  it('"later" lost: the horn sentence no longer says later', () => {
    const r = checkTranslation({ source: A3, hindi: 'अभी brake change कर दीजिए। Horn बज जाएगा।', back: null, card });
    expect(kinds(r)).toEqual(['later_lost']);
  });

  it('item lost: horn missing from the Hindi', () => {
    const r = checkTranslation({ source: A3, hindi: 'अभी brake change कर दीजिए। बाकी बाद में।', back: null, card });
    expect(kinds(r)).toEqual(['item_lost']);
    expect(r.issues[0]!.detail).toContain('Horn');
  });

  it('item renamed: an item the mechanic did not mention appears', () => {
    const r = checkTranslation({ source: 'horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம்.', hindi: 'Headlight bulb काम नहीं कर रहा, बाद में देखेंगे।', back: null, card });
    expect(kinds(r)).toEqual(['item_lost', 'item_renamed']);
  });

  it('back-translation says "already" or drops the urgency', () => {
    const r = checkTranslation({ source: A3, hindi: 'अभी brake change कर दीजिए। हम horn बाद में देखेंगे।', back: 'நீங்க brake-அ ஏற்கனவே மாத்திட்டீங்க. horn அப்புறம்.', card });
    expect(kinds(r)).toEqual(['back_inversion', 'back_urgency_lost']);
  });

  it('a reason without timing words checks items only; "worn हो चुका है" is not an inversion', () => {
    const r = checkTranslation({ source: 'chain loose-ஆக இருக்கு. chain set மாத்துனா ரொம்ப நல்லது', hindi: 'Chain loose है, chain set change करना better रहेगा', back: 'Chain loose-ஆ இருக்கு', card });
    expect(r.ok).toBe(true);
    expect(checkTranslation({ source: 'front brake pad ரொம்ப தேஞ்சிருக்கு', hindi: 'front brake pad बहुत घिस चुका है', back: null, card }).ok).toBe(true);
  });

  it('B5 live finding: a read-back saying "beforehand" (or முன்னாடியே) is flagged as an inversion', () => {
    const live = checkTranslation({ source: A3, hindi: 'आप brake पहले ही change कर सकते हैं। हम horn बाद में देख सकते हैं।', back: 'நீங்க brake-அ beforehand மாத்திக்கலாம். நம்ம horn-அ அப்பறமா observe பண்ணலாம்.', card });
    expect(kinds(live)).toEqual(['inversion', 'urgency_lost', 'back_inversion', 'back_urgency_lost']);
    expect(kinds(checkTranslation({ source: A3, hindi: 'अभी brake change कर दीजिए। horn बाद में।', back: 'நீங்க brake-அ முன்னாடியே மாத்திக்கலாம். horn அப்புறம்.', card }))).toContain('back_inversion');
  });

  it('"இப்படி" (like this) is not an urgency word', () => {
    expect(checkTranslation({ source: 'horn இப்படி சத்தம் வருது', hindi: 'horn ऐसी आवाज़ कर रहा है', back: null, card }).ok).toBe(true);
  });
});
