// B8 Task 2 / amendment A1: the walkthrough is derived from real state, "Do this step for me" is a closed whitelist,
// and nothing the walkthrough offers can approve, decide a finding, send, set a budget, select or override.
import { describe, expect, it } from 'vitest';
import { completion, currentStep, DO_FOR_ME, DO_FOR_ME_PRESS, guide, NEVER_PRESSED, STEPS, type Facts } from './walkthrough.ts';

const base: Facts = {
  m: { turns: 0, pendingFindings: 0, drafts: 0, sent: 0, questions: 0, unanswered: 0, hasReceipt: false, selection: null, reauth: false, priceEditDone: true },
  c: { items: 0, budgetSet: false, selection: null, selectionTotal: null },
  p: { customerScreen: 'items', customerHeard: null, customerPicked: 0, garageDraft: null, answerPreview: null, verifyOpen: false, receiptSeen: false, verifyValidSeen: false, verifyInvalidSeen: false },
  s: { hasAnswer: true, answerIsClip: true, priceEdit: null },
};
const with_ = (f: Partial<{ m: Partial<Facts['m']>; c: Partial<Facts['c']>; p: Partial<Facts['p']>; s: Partial<Facts['s']> }>): Facts => ({ m: { ...base.m, ...f.m }, c: { ...base.c, ...f.c }, p: { ...base.p, ...f.p }, s: { ...base.s, ...f.s } });

/** One plausible state per point in the S1 story, in order (the real views at each point). */
const story: Facts[] = [
  base,
  with_({ p: { garageDraft: 'findings' } }),
  with_({ m: { turns: 1, pendingFindings: 3 } }),
  with_({ m: { turns: 1, drafts: 3 } }),
  with_({ m: { turns: 1, sent: 3 }, c: { items: 3 } }),
  with_({ m: { turns: 1, sent: 3 }, c: { items: 3 }, p: { customerHeard: 'question' } }),
  with_({ m: { turns: 1, sent: 3, questions: 1, unanswered: 1 }, c: { items: 3 } }),
  with_({ m: { turns: 1, sent: 3, questions: 1, unanswered: 1 }, c: { items: 3 }, p: { answerPreview: 'warn' } }),
  with_({ m: { turns: 1, sent: 3, questions: 1 }, c: { items: 3 } }),
  with_({ m: { turns: 1, sent: 3, questions: 1 }, c: { items: 3 }, p: { customerScreen: 'budget' } }),
  with_({ m: { turns: 1, sent: 3, questions: 1 }, c: { items: 3, budgetSet: true }, p: { customerScreen: 'choose', customerPicked: 2 } }),
  with_({ m: { turns: 1, sent: 3, questions: 1, selection: 'ACTIVE' }, c: { items: 3, budgetSet: true, selection: 'ACTIVE', selectionTotal: '₹570' }, p: { customerScreen: 'review' } }),
  with_({ m: { turns: 1, sent: 3, questions: 1, selection: 'CONFIRMED', hasReceipt: true, priceEditDone: false }, c: { items: 3, selection: 'CONFIRMED' }, p: { customerScreen: 'done' }, s: { priceEdit: { key: 'brake_pad_set', rupees: 480 } } }),
  with_({ m: { turns: 1, sent: 3, questions: 1, selection: 'CONFIRMED', hasReceipt: true }, c: { items: 3, selection: 'CONFIRMED' }, p: { customerScreen: 'done' } }),
  with_({ m: { turns: 1, sent: 3, questions: 1, selection: 'CONFIRMED', hasReceipt: true }, c: { items: 3, selection: 'CONFIRMED' }, p: { customerScreen: 'receipt', receiptSeen: true, verifyOpen: true, verifyValidSeen: true, priceSkip: true } }),
];

describe('A1: "Do this step for me" is a closed whitelist', () => {
  it('the action ids are exactly the six allowed ones', () => {
    expect([...DO_FOR_ME].sort()).toEqual(['open-receipt', 'open-verify', 'submit-question-line', 'tamper-copy', 'use-answer-clip', 'use-mechanic-clip']);
    expect(Object.keys(DO_FOR_ME_PRESS).sort()).toEqual([...DO_FOR_ME].sort());
  });
  it('no whitelisted action presses a forbidden control (approval, findings, send, budget, selection, override, link)', () => {
    for (const id of DO_FOR_ME) {
      const sel = DO_FOR_ME_PRESS[id].selector ?? '';
      for (const bad of NEVER_PRESSED) expect(sel.includes(`"${bad}"`), `${id} must not press ${bad}`).toBe(false);
      expect(sel).not.toMatch(/button\.confirm|data-selection|data-action="override"/);
    }
  });
  it('the guide only ever offers whitelisted actions, and never at the confirm step', () => {
    const seen = new Set<string>();
    for (const f of story) {
      const gd = guide(f);
      if (gd.doForMe) seen.add(gd.doForMe);
      if (gd.doForMe) expect(DO_FOR_ME).toContain(gd.doForMe);
      if (gd.step === 'confirm' || gd.step === 'findings' || gd.step === 'send' || gd.step === 'choose') expect(gd.doForMe).toBeNull();
    }
    expect(seen.size).toBeGreaterThan(0);
  });
  it('a meaning-check warning is never offered as a shortcut (the override stays the judge\'s own action)', () => {
    const gd = guide(story[7]!);
    expect(gd.step).toBe('answer');
    expect(gd.doForMe).toBeNull();
    expect(gd.targets).toContain('override');
  });
  it('the confirm step is real-tap-only and spotlights the real Confirm and the exact selection', () => {
    const gd = guide(story[11]!);
    expect(gd.step).toBe('confirm');
    expect(gd.realTapOnly).toBe(true);
    expect(gd.doForMe).toBeNull();
    // B11: the green Confirm, with the arrow (confirmation-stage target)
    expect(gd.targets).toEqual(['confirm']);
    expect(gd.arrow).toBe(true);
    expect(gd.instruction).toContain('₹570');
  });
});

describe('taps-and-stats Task A: one-tap Confirm on Choose', () => {
  it('ticked work on Choose: the real Confirm with the shown total, arrow, real tap only, no shortcut', () => {
    const gd = guide(with_({ m: { turns: 1, sent: 3, questions: 1 }, c: { items: 3, budgetSet: true }, p: { customerScreen: 'choose', customerPicked: 2, customerTotal: '₹570' } }));
    expect(gd.step).toBe('confirm');
    expect(gd.targets).toEqual(['confirm']);
    expect([gd.realTapOnly, gd.arrow, gd.doForMe]).toEqual([true, true, null]);
    expect(gd.instruction).toContain('these items for ₹570');
  });
  it('nothing ticked on Choose is still the choose step; the guide never points at a Review button', () => {
    expect(currentStep(with_({ m: { turns: 1, sent: 3, questions: 1 }, c: { items: 3 }, p: { customerScreen: 'choose', customerPicked: 0 } }))).toBe('choose');
    for (const f of story) expect(guide(f).targets).not.toContain('review');
  });
  it('after a price change, ticked work on Choose is re-confirmed with one real tap', () => {
    const f = with_({ m: { turns: 1, sent: 3, questions: 1, selection: 'CONFIRMED', hasReceipt: true, reauth: true }, c: { items: 3, selection: 'CONFIRMED' }, p: { customerScreen: 'choose', customerPicked: 1, receiptSeen: true, voidSeen: true } });
    const gd = guide(f);
    expect([gd.step, gd.targets[0], gd.realTapOnly, gd.arrow]).toEqual(['receipt', 'confirm', true, true]);
  });
});

describe('Walkthrough progress is derived from real state (no click counter)', () => {
  it('the story moves through every step in order', () => {
    const steps = story.map((f) => currentStep(f));
    // B11: after the first confirm (hasReceipt) step 8 holds the record and the optional price change
    // taps-and-stats Task A: ticked work on Choose already is the confirm step (Confirm sits on that screen)
    expect(steps).toEqual(['clip', 'clip', 'findings', 'send', 'ask', 'ask', 'answer', 'answer', 'choose', 'choose', 'confirm', 'confirm', 'receipt', 'receipt', 'verify']);
  });
  it('no step completes without its underlying action', () => {
    // A transcript draft on screen is not a saved transcript.
    expect(completion(with_({ p: { garageDraft: 'findings' } })).clip).toBe(false);
    // Findings saved but undecided.
    expect(completion(with_({ m: { turns: 1, pendingFindings: 1 } })).findings).toBe(false);
    // Decided but not sent; or sent with drafts left.
    expect(completion(with_({ m: { turns: 1, drafts: 2 } })).send).toBe(false);
    expect(completion(with_({ m: { turns: 1, drafts: 1, sent: 2 } })).send).toBe(false);
    // "What I heard" on screen is not a submitted question.
    expect(completion(with_({ m: { turns: 1, sent: 2 }, p: { customerHeard: 'question' } })).ask).toBe(false);
    // An answer preview (even passing) is not a sent answer.
    expect(completion(with_({ m: { turns: 1, sent: 2, questions: 1, unanswered: 1 }, p: { answerPreview: 'pass' } })).answer).toBe(false);
    // Budget alone is not a selection.
    expect(completion(with_({ m: { turns: 1, sent: 2, questions: 1 }, c: { budgetSet: true } })).choose).toBe(false);
    // An ACTIVE selection is not a confirmation; neither is a stale one.
    expect(completion(with_({ m: { turns: 1, sent: 2, questions: 1, selection: 'ACTIVE' }, c: { selection: 'ACTIVE' } })).confirm).toBe(false);
    // B11: a voided approval (price change) keeps step 8 open until Deepak confirms again
    expect(completion(with_({ m: { turns: 1, sent: 2, questions: 1, selection: 'CONFIRMED', reauth: true, hasReceipt: true }, c: { selection: 'STALE' }, p: { receiptSeen: true, voidSeen: true } })).receipt).toBe(false);
    // B11: the record step stays open until the optional price change is re-confirmed or skipped
    const rec = with_({ m: { turns: 1, sent: 2, questions: 1, selection: 'CONFIRMED', hasReceipt: true }, c: { selection: 'CONFIRMED' }, p: { receiptSeen: true } });
    expect(completion(rec).receipt).toBe(false);
    expect(completion({ ...rec, m: { ...rec.m, reauth: true }, p: { ...rec.p, voidSeen: true } }).receipt).toBe(false);
    expect(completion({ ...rec, p: { ...rec.p, voidSeen: true } }).receipt).toBe(true);
    expect(completion({ ...rec, p: { ...rec.p, priceSkip: true } }).receipt).toBe(true);
    // /verify: VALID alone is not the tamper demonstration.
    const v = with_({ m: { turns: 1, sent: 2, questions: 1, selection: 'CONFIRMED', hasReceipt: true }, c: { selection: 'CONFIRMED' }, p: { receiptSeen: true, verifyOpen: true, verifyValidSeen: true, priceSkip: true } });
    expect(completion(v).verify).toBe(false);
    expect(completion({ ...v, p: { ...v.p, verifyInvalidSeen: true } }).verify).toBe(true);
  });
  it('a scenario without a recorded answer (S4) does not block on the answer step', () => {
    const f = with_({ m: { turns: 1, sent: 2, questions: 1, unanswered: 1 }, s: { hasAnswer: false, answerIsClip: false } });
    expect(completion(f).answer).toBe(true);
    expect(currentStep(f)).toBe('choose');
  });
  it('every step has a title and the map has nine stops', () => {
    expect(STEPS.map((s) => s.id)).toEqual(['clip', 'findings', 'send', 'ask', 'answer', 'choose', 'confirm', 'receipt', 'verify']);
  });
});

describe('B10 AD1: the clip step follows the voice note playback', () => {
  it('never played: "Hear Selvam" first, Send still offered and "Do this step for me" available', () => {
    const gd = guide(with_({ p: { clipAudio: 'none' } }));
    expect(gd.targets[0]).toBe('play-clip');
    expect(gd.targets).toContain('use-clip');
    expect(gd.doForMe).toBe('use-mechanic-clip');
  });
  it('while playing: "Hear Selvam" stays lit', () => {
    expect(guide(with_({ p: { clipAudio: 'playing' } })).targets[0]).toBe('play-clip');
  });
  it('paused or ended after starting: the next action is "Send Selvam\'s voice note"', () => {
    const gd = guide(with_({ p: { clipAudio: 'stopped' } }));
    expect(gd.targets[0]).toBe('use-clip');
    expect(gd.targets).not.toContain('play-clip');
    expect(gd.doForMe).toBe('use-mechanic-clip');
  });
  it('Send pressed (even while still playing): the transcript review is next, whatever the audio does', () => {
    for (const a of ['none', 'playing', 'stopped'] as const) expect(guide(with_({ p: { garageDraft: 'findings', clipAudio: a } })).targets[0]).toBe('transcript-findings');
  });
});

describe('B11: the final stretch (steps 7-9)', () => {
  const base7 = with_({ m: { turns: 1, sent: 3, questions: 1, selection: 'CONFIRMED', hasReceipt: true, editKey: 'brake_pad_set' }, c: { items: 3, selection: 'CONFIRMED' } });
  it('after the confirm: open the record (the only shortcut), then the optional price change with Edit, price, Save, and a skip', () => {
    let gd = guide({ ...base7, p: { ...base7.p, customerScreen: 'done' } });
    expect(gd.step).toBe('receipt');
    expect(gd.doForMe).toBe('open-receipt');
    expect(gd.arrow).toBe(false);
    gd = guide({ ...base7, p: { ...base7.p, receiptSeen: true } });
    expect(gd.targets).toEqual(['edit-item-brake_pad_set']);
    expect(gd.arrow && gd.skip).toBe(true);
    expect(gd.doForMe).toBeNull();
    gd = guide({ ...base7, p: { ...base7.p, receiptSeen: true, priceEditorOpen: true } });
    expect(gd.targets).toEqual(['price-input']);
    expect(gd.tag).toBe('Try ₹400 or ₹500, or any price');
    gd = guide({ ...base7, p: { ...base7.p, receiptSeen: true, priceEditorOpen: true, priceDirty: true } });
    expect(gd.targets).toEqual(['apply-change']);
    expect(gd.doForMe).toBeNull();
  });
  it('after any price change the new confirm is Deepak\'s own tap (arrow, real tap only, no shortcut)', () => {
    const changed = { ...base7, m: { ...base7.m, reauth: true, selection: 'ACTIVE' as const }, c: { ...base7.c, selection: 'ACTIVE' as const }, p: { ...base7.p, receiptSeen: true, voidSeen: true, customerScreen: 'review' as const } };
    const gd = guide(changed);
    expect(gd.step).toBe('receipt');
    expect(gd.targets).toEqual(['confirm']);
    expect(gd.arrow && gd.realTapOnly).toBe(true);
    expect(gd.doForMe).toBeNull();
  });
  it('the arrow appears only on confirmation-stage targets', () => {
    for (const f of story) {
      const gd = guide(f);
      if (gd.arrow) expect(gd.targets.every((t) => /^(confirm|apply-change|price-input|edit-item-.+)$/.test(t))).toBe(true);
      if (!['confirm', 'receipt'].includes(gd.step ?? '')) expect(gd.arrow).toBe(false);
    }
  });
});
