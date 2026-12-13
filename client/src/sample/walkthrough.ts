// B8 Task 2: the guided walkthrough, derived ONLY from real state: the mechanic view and the customer view (the
// same server views both panes render), plus what the panes' own pages currently show (which screen Deepak is on,
// whether a transcript draft or an answer preview is open, whether /verify shows VALID or INVALID). Nothing here
// counts clicks, and nothing here can change state: the coach only points at the real controls.
//
// "Do this step for me" (amendment A1) is a WHITELIST. One press runs exactly one of these actions through the same
// code path as the manual control. It never accepts, edits or dismisses a finding, sends findings, enters or
// changes the budget, selects or changes items, overrides a meaning check, touches the link, or confirms anything.

export type StepId = 'clip' | 'findings' | 'send' | 'ask' | 'answer' | 'choose' | 'confirm' | 'receipt' | 'verify';
export type PaneId = 'garage' | 'customer' | 'verify';

/** The complete list of "Do this step for me" actions (A1). A test fails if anything else appears. */
export const DO_FOR_ME = ['use-mechanic-clip', 'submit-question-line', 'use-answer-clip', 'open-receipt', 'open-verify', 'tamper-copy'] as const;
export type DoForMeId = (typeof DO_FOR_ME)[number];

/** Exactly what each action presses, in which pane (or does, for open-verify). Same code path as a manual press. */
export const DO_FOR_ME_PRESS: Record<DoForMeId, { readonly pane: PaneId | null; readonly selector: string | null; readonly what: string }> = {
  'use-mechanic-clip': { pane: 'garage', selector: '[data-composer="findings"] [data-sample="use-clip"]', what: "Feeds Selvam's recorded Tamil clip through the normal upload path. The transcript then waits for review." },
  'submit-question-line': { pane: 'customer', selector: '[data-sample-line="question"]', what: "Feeds the recorded customer question through the normal question path. Deepak's \"What I heard\" review still comes first." },
  'use-answer-clip': { pane: 'garage', selector: '[data-composer="answer"] [data-sample="use-clip"]', what: "Feeds Selvam's recorded answer through the normal answer path. The preview, meaning check and any override stay yours." },
  'open-receipt': { pane: 'customer', selector: '[data-action="open-receipt"], [data-action="topbar-receipt"]', what: "Opens the Decision Receipt on Deepak's phone." },
  'open-verify': { pane: null, selector: null, what: 'Opens /verify with this case record (in this browser only; nothing is uploaded).' },
  'tamper-copy': { pane: 'verify', selector: '[data-action="tamper"]', what: 'Changes one price in an in-memory COPY of the record inside /verify. The case itself is never touched.' },
};

/** Controls a walkthrough button must never press (approval, findings, sending, budget, selection, override, link). */
export const NEVER_PRESSED = ['confirm', 'accept-finding', 'dismiss-finding', 'map-finding', 'send', 'set-budget', 'save-budget', 'review', 'review-these', 'override', 'send-answer', 'apply-change', 'edit-item', 'create-link', 'revoke-link', 'send-question'] as const;

export interface MechanicFacts {
  readonly turns: number;
  readonly pendingFindings: number;
  readonly drafts: number;
  readonly sent: number;
  readonly questions: number;
  readonly unanswered: number;
  readonly hasReceipt: boolean;
  readonly selection: 'ACTIVE' | 'STALE' | 'CONFIRMED' | null;
  readonly reauth: boolean;
  /** The scenario's price edit has been applied (or the scenario has none). */
  readonly priceEditDone: boolean;
  /** B11: the item the optional price-change sub-step points at (the scenario's edit key, else the first approved item). */
  readonly editKey?: string | null;
}
export interface CustomerFacts {
  readonly items: number;
  readonly budgetSet: boolean;
  readonly selection: 'ACTIVE' | 'STALE' | 'CONFIRMED' | null;
  readonly selectionTotal: string | null;
}
/** What the panes' pages show right now (read from their DOM; never a click counter). */
export interface PaneFacts {
  readonly customerScreen: 'items' | 'budget' | 'choose' | 'review' | 'done' | 'receipt' | null;
  readonly customerHeard: 'question' | 'budget' | 'selection' | 'other' | null;
  readonly customerPicked: number;
  /** taps-and-stats Task A: the total the Choose screen shows on its Confirm button (read from the page), if any. */
  readonly customerTotal?: string | null;
  readonly garageDraft: 'findings' | 'answer' | null;
  readonly answerPreview: 'pass' | 'warn' | null;
  /** B10 (AD1): Selvam's findings voice note: never played, playing now, or started and then paused or ended. */
  readonly clipAudio?: 'none' | 'playing' | 'stopped';
  /** B11: sticky: an approval was voided by a mechanic edit at some point (any price, not only the scenario's). */
  readonly voidSeen?: boolean;
  /** B11: the user chose "Skip to the receipt" on the optional price-change sub-step. */
  readonly priceSkip?: boolean;
  /** B11: the open price field differs from the item's current price (the Save button is next). */
  readonly priceDirty?: boolean;
  /** B11: the price editor is open in the garage. */
  readonly priceEditorOpen?: boolean;
  readonly verifyOpen: boolean;
  /** Seen at least once in this walkthrough (sticky observations of the real /verify page). */
  readonly receiptSeen: boolean;
  readonly verifyValidSeen: boolean;
  readonly verifyInvalidSeen: boolean;
}
export interface ScenarioFacts {
  /** DEC-375: the RO scene (R1) is the Murugan / Priya water-purifier story; absent = garage. */
  readonly domain?: SceneDomain;
  readonly hasAnswer: boolean;
  readonly answerIsClip: boolean;
  readonly priceEdit: { readonly key: string; readonly rupees: number } | null;
}
export interface Facts {
  readonly m: MechanicFacts;
  readonly c: CustomerFacts;
  readonly p: PaneFacts;
  readonly s: ScenarioFacts;
}

export const STEPS: ReadonlyArray<{ readonly id: StepId; readonly title: string; readonly short: string }> = [
  { id: 'clip', title: "Selvam's voice note", short: 'Voice note' },
  { id: 'findings', title: 'Check and decide each finding', short: 'Decide' },
  { id: 'send', title: 'Send to Deepak', short: 'Send' },
  { id: 'ask', title: 'Deepak hears and asks', short: 'Ask' },
  { id: 'answer', title: 'Selvam answers', short: 'Answer' },
  { id: 'choose', title: 'Budget and choices', short: 'Choose' },
  { id: 'confirm', title: 'Deepak confirms', short: 'Confirm' },
  { id: 'receipt', title: 'The record', short: 'Record' },
  { id: 'verify', title: 'Verify the record', short: 'Verify' },
];

export type SceneDomain = 'garage' | 'ro';
/** The two people of each story (synthetic names). Priya is "she"; Deepak is "he". */
export const SCENE_PEOPLE: Readonly<Record<SceneDomain, { readonly tech: string; readonly customer: string; readonly place: string }>> = {
  garage: { tech: 'Selvam', customer: 'Deepak', place: 'garage' },
  ro: { tech: 'Murugan', customer: 'Priya', place: 'service' },
};
/** R1's coaching (DEC-375): every garage sentence that names the vehicle, the parts or a pronoun for the customer has
 * its own RO sentence here; the remaining sentences only swap the two names. A test walks every guide state. */
const RO_COACH: Readonly<Record<string, string>> = {
  "Selvam has checked the scooter. Listen to his voice note, then send it.": "Murugan has checked Priya's water purifier. Listen to his voice note, then send it.",
  "Selvam has checked the scooter. Hear his voice note, then send it.": "Murugan has checked Priya's water purifier. Hear his voice note, then send it.",
  'Deepak hears why the brake pad matters and asks Selvam a question.': 'Priya hears why the RO membrane matters and asks Murugan a question.',
  'Deepak sets a budget. Greenlight works out what fits.': 'Priya sets a budget. Greenlight works out what fits.',
  'The price changed, so the earlier approval no longer counts. Deepak confirms the new total with his own tap.': 'The price changed, so the earlier approval no longer counts. Priya confirms the new total with her own tap.',
  'The price changed: Deepak reviews the new total before he can confirm again.': 'The price changed: Priya reviews the new total before she can confirm again.',
  "Deepak's approval is sealed. Open the record: what he approved, at which versions, and the total.": "Priya's approval is sealed. Open the record: what she approved, at which versions, and the total.",
  'Save the new price. Deepak will have to confirm again.': 'Save the new price. Priya will have to confirm again.',
  'Try ₹400 or ₹500, or any price': 'Try ₹1,900, or any price',
};
const RO_CONFIRM = (total: string) => `This is exactly what Priya approves${total}. Only her own tap on the green Confirm button approves; the walkthrough cannot.`;
const swapNames = (t: string) => t.replace(/Selvam/g, 'Murugan').replace(/Deepak/g, 'Priya');
/** A text of the walkthrough in the scene's story (unchanged for the garage). */
export function sceneText(t: string, domain: SceneDomain | undefined): string {
  if (domain !== 'ro') return t;
  return RO_COACH[t] ?? swapNames(t);
}
/** The step strip in the scene's story. */
export function stepsFor(domain: SceneDomain | undefined): typeof STEPS {
  return domain === 'ro' ? STEPS.map((st) => ({ ...st, title: swapNames(st.title) })) : STEPS;
}

/** Each step's completion, from real state only. */
export function completion(f: Facts): Record<StepId, boolean> {
  const { m, c, p, s } = f;
  const clip = m.turns > 0;
  const findings = clip && m.pendingFindings === 0;
  const send = findings && m.sent > 0 && m.drafts === 0;
  const ask = send && m.questions > 0;
  const answer = ask && (!s.hasAnswer || m.unanswered === 0);
  // taps-and-stats Task A: Confirm sits on the Choose screen, so "Budget and choices" is done once the work is ticked
  // there (or a selection exists); the next step is the real Confirm tap on that same screen.
  const choose = answer && ((p.customerScreen === 'choose' && p.customerPicked > 0) || c.selection !== null || m.hasReceipt);
  // B11: step 7 is Deepak's first confirm; step 8 is the record: open it, then the optional price change (any price
  // that voids the approval, followed by Deepak's new confirm), or "Skip to the receipt"
  const confirm = choose && m.hasReceipt;
  const receipt = confirm && p.receiptSeen && !m.reauth && m.selection === 'CONFIRMED' && (!!p.voidSeen || !!p.priceSkip);
  const verify = receipt && p.verifyValidSeen && p.verifyInvalidSeen;
  return { clip, findings, send, ask, answer, choose, confirm, receipt, verify };
}

export function currentStep(f: Facts): StepId | null {
  const done = completion(f);
  return STEPS.find((st) => !done[st.id])?.id ?? null;
}

export interface Guide {
  readonly step: StepId | null;
  readonly pane: PaneId | null;
  /** data-guide-target values, most specific first; the coach spotlights the first one that is visible. */
  readonly targets: readonly string[];
  /** When no target is visible in a tabbed pane, spotlight this tab first. */
  readonly tab: 'findings' | 'conversation' | 'session' | null;
  readonly instruction: string;
  readonly doForMe: DoForMeId | null;
  /** The approval step: no walkthrough control may act; only the real tap. */
  readonly realTapOnly: boolean;
  /** B11: an animated arrow points at the target (confirmation-stage targets only: Confirm, Edit, price, Save, re-Confirm). */
  readonly arrow: boolean;
  /** B11: the tag on the target ("Next: tap here" when null). */
  readonly tag: string | null;
  /** B11: the optional price-change sub-step offers "Skip to the receipt". */
  readonly skip: boolean;
}

const g = (step: StepId, pane: PaneId | null, targets: readonly string[], instruction: string, extra: Partial<Pick<Guide, 'tab' | 'doForMe' | 'realTapOnly' | 'arrow' | 'tag' | 'skip'>> = {}): Guide => ({ step, pane, targets, instruction, tab: extra.tab ?? null, doForMe: extra.doForMe ?? null, realTapOnly: extra.realTapOnly ?? false, arrow: extra.arrow ?? false, tag: extra.tag ?? null, skip: extra.skip ?? false });

/** The current real next action: where it is, what to press, and whether a whitelisted shortcut exists. */
export function guide(f: Facts): Guide {
  const r = guideGarage(f);
  if (f.s.domain !== 'ro') return r;
  const confirm = r.step === 'confirm' && r.realTapOnly && r.arrow;
  const shown = f.p.customerScreen === 'choose' ? (f.p.customerTotal ?? null) : f.c.selectionTotal;
  const total = shown ? `: these items for ${shown}` : '';
  return { ...r, instruction: confirm ? RO_CONFIRM(total) : sceneText(r.instruction, 'ro'), tag: r.tag === null ? null : sceneText(r.tag, 'ro') };
}
function guideGarage(f: Facts): Guide {
  const { m, c, p, s } = f;
  const step = currentStep(f);
  switch (step) {
    case 'clip':
      if (p.garageDraft === 'findings') return g('clip', 'garage', ['transcript-findings', 'use-transcript'], 'Check what Selvam said in Tamil, correct it if needed, then press "Accept the transcript".', { tab: 'findings' });
      // B10 (AD1): while the note plays, "Hear Selvam" stays lit; once it was paused or has ended, the next action is
      // "Send Selvam's voice note". Never played: "Hear Selvam" first (Send is still clickable and "Do this step" works).
      if (p.clipAudio === 'playing') return g('clip', 'garage', ['play-clip', 'use-clip'], "Selvam has checked the scooter. Listen to his voice note, then send it.", { tab: 'findings', doForMe: 'use-mechanic-clip' });
      if (p.clipAudio === 'stopped') return g('clip', 'garage', ['use-clip', 'record-findings'], "Now send Selvam's voice note. The transcript waits for his review.", { tab: 'findings', doForMe: 'use-mechanic-clip' });
      return g('clip', 'garage', ['play-clip', 'use-clip', 'record-findings'], "Selvam has checked the scooter. Hear his voice note, then send it.", { tab: 'findings', doForMe: 'use-mechanic-clip' });
    case 'findings':
      return g('findings', 'garage', ['finding'], `Each card shows the part, Selvam's own words, his urgency and the price. Accept or dismiss each (${m.pendingFindings} left).`, { tab: 'findings' });
    case 'send':
      return g('send', 'garage', ['send'], 'Send the repairs to Deepak. Each reason goes in Hindi; prices come from the rate card.', { tab: 'findings' });
    case 'ask':
      if (p.customerHeard) return g('ask', 'customer', ['send-question', 'heard'], 'Deepak checks what was heard, then sends the question. Selvam will read it in Tamil.');
      if (p.customerScreen !== 'items' && p.customerScreen !== null) return g('ask', 'customer', ['back-to-items', 'customer-items'], "Go back to Deepak's list of repairs to ask a question.");
      return g('ask', 'customer', ['sample-line-question', 'ask-mic', 'customer-items'], "Deepak hears why the brake pad matters and asks Selvam a question.", { doForMe: 'submit-question-line' });
    case 'answer':
      if (p.answerPreview === 'warn') return g('answer', 'garage', ['answer-preview', 'override'], "The meaning check flagged the Hindi. Selvam decides: change his words, translate again, or send anyway (recorded).", { tab: 'conversation' });
      if (p.answerPreview === 'pass') return g('answer', 'garage', ['answer-preview', 'send-answer'], 'Read the Hindi read back into Tamil. If it means what Selvam said, send the reply.', { tab: 'conversation' });
      if (p.garageDraft === 'answer') return g('answer', 'garage', ['transcript-answer', 'check-translation'], 'Check Selvam\'s Tamil reply, then press "Check translation".', { tab: 'conversation' });
      return g('answer', 'garage', ['question-open', 'use-answer-clip', 'use-answer-text', 'go-questions'], "Deepak's question arrived in Tamil. Selvam replies: send his voice reply, or speak or type one.", { tab: 'conversation', ...(s.answerIsClip ? { doForMe: 'use-answer-clip' as const } : {}) });
    case 'choose': {
      if (p.customerHeard === 'budget') return g('choose', 'customer', ['set-budget', 'heard'], 'Check the amount that was heard, then set it as the budget.');
      if (p.customerHeard === 'selection') return g('choose', 'customer', ['review-these', 'heard'], 'Check what was heard, then show those items ticked.');
      if (p.customerScreen === 'budget' && !c.budgetSet) return g('choose', 'customer', ['budget-input', 'sample-line-budget', 'save-budget'], 'Deepak sets a budget. Greenlight works out what fits.');
      if (p.customerScreen === 'choose') return g('choose', 'customer', ['choose-items', 'sample-line-selection'], 'Deepak picks what to fix now; the rest can wait.');
      if (!c.budgetSet) return g('choose', 'customer', ['budget', 'choose'], 'Deepak sets a budget and picks what to fix now.');
      return g('choose', 'customer', ['choose', 'budget-options'], 'Choose the work within the budget.');
    }
    case 'confirm': {
      // B11 / taps-and-stats Task A: Deepak's first confirm, on the Choose screen with the ticked items and their total
      // (or on Review, the fallback when an ACTIVE selection is waiting). Only his tap counts.
      const total = p.customerScreen === 'choose' ? (p.customerTotal ?? null) : c.selectionTotal;
      if ((p.customerScreen === 'choose' && p.customerPicked > 0) || (c.selection === 'ACTIVE' && p.customerScreen === 'review'))
        return g('confirm', 'customer', ['confirm'], `This is exactly what Deepak approves${total ? `: these items for ${total}` : ''}. Only his own tap on the green Confirm button approves; the walkthrough cannot.`, { realTapOnly: true, arrow: true });
      return g('confirm', 'customer', ['choose-items', 'choose'], 'Pick the work, then confirm with the real tap.', { realTapOnly: true });
    }
    case 'receipt': {
      // B11: the record, then the optional price change and Deepak's new confirm
      if (m.reauth || c.selection === 'STALE' || (c.selection === 'ACTIVE' && m.hasReceipt)) {
        if ((c.selection === 'ACTIVE' && p.customerScreen === 'review') || (p.customerScreen === 'choose' && p.customerPicked > 0))
          return g('receipt', 'customer', ['confirm'], 'The price changed, so the earlier approval no longer counts. Deepak confirms the new total with his own tap.', { realTapOnly: true, arrow: true });
        return g('receipt', 'customer', ['choose-items', 'choose'], 'The price changed: Deepak reviews the new total before he can confirm again.', { realTapOnly: true });
      }
      if (!p.receiptSeen) return g('receipt', 'customer', ['open-receipt', 'receipt'], "Deepak's approval is sealed. Open the record: what he approved, at which versions, and the total.", { doForMe: 'open-receipt' });
      const key = m.editKey ?? s.priceEdit?.key ?? (s.domain === 'ro' ? 'ro_membrane' : 'brake_pad_set');
      if (p.priceEditorOpen) {
        if (p.priceDirty) return g('receipt', 'garage', ['apply-change'], 'Save the new price. Deepak will have to confirm again.', { tab: 'findings', arrow: true, tag: 'Save the new price', skip: true });
        return g('receipt', 'garage', ['price-input'], 'Type a new price for this item.', { tab: 'findings', arrow: true, tag: 'Try ₹400 or ₹500, or any price', skip: true });
      }
      return g('receipt', 'garage', [`edit-item-${key}`], 'Optional: Selvam can change a price after the approval; Deepak must then confirm again. Tap Edit, or skip to the receipt.', { tab: 'findings', arrow: true, skip: true });
    }
    case 'verify':
      if (!p.verifyOpen) return g('verify', 'verify', [], 'Check the record. It runs in this browser; nothing is uploaded.', { doForMe: 'open-verify' });
      if (!p.verifyValidSeen) return g('verify', 'verify', ['verdict'], 'Checking the record…');
      if (!p.verifyInvalidSeen) return g('verify', 'verify', ['tamper', 'verdict'], 'The record is VALID. Now change one price in a copy and check again.', { doForMe: 'tamper-copy' });
      return g('verify', 'verify', ['verdict'], 'INVALID: one changed price breaks the chain.');
    default:
      return { step: null, pane: null, targets: [], tab: null, instruction: 'Done. The consent logic ran live in this container; only the speech results were replayed. Try another scenario or explore.', doForMe: null, realTapOnly: false, arrow: false, tag: null, skip: false };
  }
}
