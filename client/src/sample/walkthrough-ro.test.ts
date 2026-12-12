// DEC-375: R1 (the RO scene) gets its own coaching in the Murugan / Priya story. Same steps, panes, targets and
// whitelisted shortcuts as the garage scenes; only the words change, and the garage text is unchanged.
import { describe, expect, it } from 'vitest';
import { guide, sceneText, STEPS, stepsFor, type Facts } from './walkthrough.ts';

const base: Facts = {
  m: { turns: 0, pendingFindings: 0, drafts: 0, sent: 0, questions: 0, unanswered: 0, hasReceipt: false, selection: null, reauth: false, priceEditDone: true },
  c: { items: 0, budgetSet: false, selection: null, selectionTotal: null },
  p: { customerScreen: 'items', customerHeard: null, customerPicked: 0, garageDraft: null, answerPreview: null, verifyOpen: false, receiptSeen: false, verifyValidSeen: false, verifyInvalidSeen: false },
  s: { hasAnswer: true, answerIsClip: true, priceEdit: { key: 'ro_membrane', rupees: 1900 } },
};
type P = Partial<{ m: Partial<Facts['m']>; c: Partial<Facts['c']>; p: Partial<Facts['p']> }>;
const w = (f: P): Facts => ({ m: { ...base.m, ...f.m }, c: { ...base.c, ...f.c }, p: { ...base.p, ...f.p }, s: base.s });
const sent = { turns: 1, sent: 3 };
const asked = { ...sent, questions: 1 };
const done = { ...asked, selection: 'CONFIRMED' as const, hasReceipt: true };
/** One state per guide branch, in story order. */
const states: Facts[] = [
  base,
  w({ p: { clipAudio: 'playing' } }),
  w({ p: { clipAudio: 'stopped' } }),
  w({ p: { garageDraft: 'findings' } }),
  w({ m: { turns: 1, pendingFindings: 3 } }),
  w({ m: { turns: 1, drafts: 3 } }),
  w({ m: sent, c: { items: 3 } }),
  w({ m: sent, c: { items: 3 }, p: { customerScreen: 'budget' } }),
  w({ m: sent, c: { items: 3 }, p: { customerHeard: 'question' } }),
  w({ m: { ...asked, unanswered: 1 }, c: { items: 3 } }),
  w({ m: { ...asked, unanswered: 1 }, c: { items: 3 }, p: { garageDraft: 'answer' } }),
  w({ m: { ...asked, unanswered: 1 }, c: { items: 3 }, p: { answerPreview: 'warn' } }),
  w({ m: { ...asked, unanswered: 1 }, c: { items: 3 }, p: { answerPreview: 'pass' } }),
  w({ m: asked, c: { items: 3 } }),
  w({ m: asked, c: { items: 3 }, p: { customerHeard: 'budget' } }),
  w({ m: asked, c: { items: 3 }, p: { customerScreen: 'budget' } }),
  w({ m: asked, c: { items: 3, budgetSet: true }, p: { customerHeard: 'selection' } }),
  w({ m: asked, c: { items: 3, budgetSet: true }, p: { customerScreen: 'choose' } }),
  w({ m: asked, c: { items: 3, budgetSet: true }, p: { customerScreen: 'choose', customerPicked: 2 } }),
  w({ m: asked, c: { items: 3, budgetSet: true }, p: { customerScreen: 'review' } }),
  w({ m: asked, c: { items: 3, budgetSet: true } }),
  w({ m: { ...asked, selection: 'ACTIVE' }, c: { items: 3, budgetSet: true, selection: 'ACTIVE', selectionTotal: '₹2,099' }, p: { customerScreen: 'review' } }),
  w({ m: { ...asked, selection: 'ACTIVE' }, c: { items: 3, budgetSet: true, selection: 'ACTIVE' }, p: { customerScreen: 'choose' } }),
  w({ m: done, c: { items: 3, selection: 'CONFIRMED' }, p: { customerScreen: 'done' } }),
  w({ m: done, c: { items: 3, selection: 'CONFIRMED' }, p: { receiptSeen: true } }),
  w({ m: done, c: { items: 3, selection: 'CONFIRMED' }, p: { receiptSeen: true, priceEditorOpen: true } }),
  w({ m: done, c: { items: 3, selection: 'CONFIRMED' }, p: { receiptSeen: true, priceEditorOpen: true, priceDirty: true } }),
  w({ m: { ...done, reauth: true, selection: 'STALE' }, c: { items: 3, selection: 'STALE' }, p: { receiptSeen: true, voidSeen: true } }),
  w({ m: { ...done, reauth: true, selection: 'ACTIVE' }, c: { items: 3, selection: 'ACTIVE', selectionTotal: '₹1,900' }, p: { receiptSeen: true, voidSeen: true, customerScreen: 'review' } }),
  w({ m: done, c: { items: 3, selection: 'CONFIRMED' }, p: { receiptSeen: true, voidSeen: true } }),
  w({ m: done, c: { items: 3, selection: 'CONFIRMED' }, p: { receiptSeen: true, voidSeen: true, verifyOpen: true } }),
  w({ m: done, c: { items: 3, selection: 'CONFIRMED' }, p: { receiptSeen: true, voidSeen: true, verifyOpen: true, verifyValidSeen: true } }),
  w({ m: done, c: { items: 3, selection: 'CONFIRMED' }, p: { receiptSeen: true, voidSeen: true, verifyOpen: true, verifyValidSeen: true, verifyInvalidSeen: true } }),
];
const ro = (f: Facts): Facts => ({ ...f, s: { ...f.s, domain: 'ro' } });
const GARAGE_WORDS = /Selvam|Deepak|scooter|brake|horn|chain|₹400|\bhis own tap\b|\bhe approved\b|\bbefore he\b/;

describe('DEC-375 R1 coaching (Murugan / Priya, RO)', () => {
  it('every guide state in the RO story has the same step, pane, targets and shortcuts as the garage story', () => {
    for (const f of states) {
      const [g, r] = [guide(f), guide(ro(f))];
      expect({ ...r, instruction: '', tag: null }).toEqual({ ...g, instruction: '', tag: null });
      expect(r.tag === null).toBe(g.tag === null);
    }
  });
  it('no RO coaching text names the garage people, the vehicle or garage parts, or calls Priya "he"', () => {
    const seen = new Set<string>();
    for (const f of states) {
      const r = guide(ro(f));
      for (const t of [r.instruction, r.tag ?? '']) {
        expect(t, t).not.toMatch(GARAGE_WORDS);
        seen.add(t);
      }
    }
    expect([...seen].some((t) => t.includes('Murugan'))).toBe(true);
    expect([...seen].some((t) => t.includes('Priya'))).toBe(true);
    expect([...seen]).toContain("Murugan has checked Priya's water purifier. Hear his voice note, then send it.");
    expect([...seen]).toContain('This is exactly what Priya approves: these items for ₹2,099. Only her own tap on the green Confirm button approves; the walkthrough cannot.');
  });
  it('the garage coaching is unchanged (S1 wording)', () => {
    expect(guide(states[0]!).instruction).toBe('Selvam has checked the scooter. Hear his voice note, then send it.');
    expect(sceneText('Deepak sets a budget. Greenlight works out what fits.', 'garage')).toBe('Deepak sets a budget. Greenlight works out what fits.');
    expect(stepsFor(undefined)).toBe(STEPS);
  });
  it('the step strip names Murugan and Priya in R1', () => {
    expect(stepsFor('ro').map((s) => s.title)).toEqual(STEPS.map((s) => s.title.replace('Selvam', 'Murugan').replace('Deepak', 'Priya')));
    expect(stepsFor('ro').some((s) => /Selvam|Deepak/.test(s.title))).toBe(false);
  });
  it('the optional price step points at the membrane when the view names no item', () => {
    const f = ro(w({ m: done, c: { items: 3, selection: 'CONFIRMED' }, p: { receiptSeen: true } }));
    expect(guide({ ...f, s: { ...f.s, priceEdit: null } }).targets).toEqual(['edit-item-ro_membrane']);
  });
});
