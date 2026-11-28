// B4 eval:answers meaning check (code only). The B3 A3 Mayura output is the known inversion case.
import { describe, expect, it } from 'vitest';
import { checkAnswerMeaning, rankAnswers } from './answer-meaning.ts';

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
