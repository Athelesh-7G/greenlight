// taps-and-stats Task B: the customer's next useful action, derived from the server view and what the page shows.
// Pure: no DOM, no clock. The bar composes EXISTING reviewed strings (keys of strings.ts, the Confirm label) and
// English command phrases that the closed grammar (src/understand/commands.ts) already understands; English commands
// work for every customer language (DEC-390). Confirm, Send question and Review these are tap-only: never a phrase.
import type { CustomerView } from '../../../server/view-types.ts';
import type { StringKey } from './strings.ts';

export type CustomerScreenStep = 'items' | 'budget' | 'choose' | 'review' | 'done' | 'receipt';

export interface CustomerPageFacts {
  readonly step: CustomerScreenStep;
  /** What the open "What I heard" card was read as, if one is open. */
  readonly heard: 'question' | 'budget' | 'selection' | 'confirm_like' | 'unclear' | null;
  /** Ticked items on the Choose screen and the total its Confirm button shows (paise). */
  readonly picked: number;
  readonly shownTotalPaise: number | null;
}

export type CustomerNextLabel = { readonly kind: 'key'; readonly key: StringKey } | { readonly kind: 'confirm'; readonly amountPaise: number } | { readonly kind: 'receipt' };

export interface CustomerNext {
  /** data-action, else data-guide-target, of the control the bar points at. */
  readonly target: string;
  readonly label: CustomerNextLabel;
  /** English command phrases (shown only when voice commands are on). Empty for a tap-only control. */
  readonly say: readonly string[];
}

/** "Brake pad set (front)" -> "brake pad set": the item's English name as the grammar matches it. */
export const spokenName = (labelEn: string): string =>
  labelEn
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .trim()
    .toLowerCase();

export function customerNextStep(view: CustomerView, f: CustomerPageFacts): CustomerNext | null {
  if (view.integrity !== 'OK' || f.step === 'receipt') return null;
  // An open "What I heard" card comes first: the person checks it, then taps.
  if (f.heard === 'question') return { target: 'send-question', label: { kind: 'key', key: 'sendQuestion' }, say: [] };
  if (f.heard === 'selection') return { target: 'review-these', label: { kind: 'key', key: 'review' }, say: [] };
  if (f.heard === 'budget') return { target: 'set-budget', label: { kind: 'key', key: 'setBudget' }, say: [] };
  const sel = view.selection;
  if (f.step === 'review') {
    if (sel?.status === 'ACTIVE') return { target: 'confirm', label: { kind: 'confirm', amountPaise: sel.total_paise }, say: [] };
    return null;
  }
  if (f.step === 'done') return view.has_receipt ? { target: 'open-receipt', label: { kind: 'receipt' }, say: ['receipt'] } : null;
  const selectable = view.items.filter((i) => i.selectable);
  if (view.items.length === 0) return null;
  if (f.step === 'choose') {
    if (f.picked > 0 && f.shownTotalPaise !== null) return { target: 'confirm', label: { kind: 'confirm', amountPaise: f.shownTotalPaise }, say: [] };
    const first = selectable[0];
    return { target: 'choose-items', label: { kind: 'key', key: 'chooseTitle' }, say: first ? [spokenName(first.label_en)] : [] };
  }
  if (selectable.length === 0) return view.has_receipt ? { target: 'topbar-receipt', label: { kind: 'receipt' }, say: ['receipt'] } : null;
  if (f.step === 'budget') {
    if (view.budget_paise === null) return { target: 'budget-input', label: { kind: 'key', key: 'budgetTitle' }, say: ['budget 700'] };
    return { target: 'choose', label: { kind: 'key', key: 'chooseWork' }, say: ['choose'] };
  }
  // items
  // final-polish: Listen only when an item can be heard (no English voice; Telugu only behind its review gate).
  if (view.budget_paise === null && view.items.some((i) => i.has_audio)) return { target: 'listen-item', label: { kind: 'key', key: 'listen' }, say: ['listen', 'go to budget'] };
  return { target: 'choose', label: { kind: 'key', key: 'chooseWork' }, say: ['choose'] };
}
