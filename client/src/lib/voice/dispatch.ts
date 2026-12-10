// The voice dispatcher (lane A, DEC-203): turns one parsed command into a plan over the REAL controls on screen.
// `do` presses the control inside runAsVoice (so the seven voice-capable handlers send source 'stt'); `navigate`
// presses a control that only moves the screen or changes local UI state; `prepare` focuses and pulses a tap-only
// control and never presses it. A price is never typed by voice: the price editor is opened and focused only.
import type { Command, CommandContext, CustomerScreen, MechanicScreen, Tab, Urgency } from '../../../../src/understand/commands.ts';
import { REFUSALS, voiceAction, type VoiceSide } from './registry.ts';
import { runAsVoice } from './source.ts';

export interface LexiconItem {
  readonly key: string;
  readonly label_en: string;
  readonly label_ta: string;
  readonly label_hi: string;
  readonly names: readonly string[];
}
export interface Lexicon {
  readonly items: readonly LexiconItem[];
  readonly findings?: readonly { readonly finding_id: string; readonly key: string | null }[];
  readonly case_items: readonly { readonly item_id: string; readonly key: string }[];
}

export type Step = () => Promise<void> | void;
export type Plan =
  | { readonly kind: 'act'; readonly label: string; readonly wait: boolean; readonly prep: readonly Step[]; readonly commit: Step | null }
  | { readonly kind: 'refuse'; readonly message: string }
  | { readonly kind: 'none'; readonly hint?: string };

export const NO_COMMAND = 'No command recognised';
export const WAIT_MS = 1500;
const PULSE_MS = 2400;

// ---------------------------------------------------------------- DOM helpers

const isJsdom = () => typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
/** Visible, enabled and not hidden from the user (the same rule a walkthrough click follows). */
export function usable(el: Element | null | undefined): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  return isJsdom() || el.getClientRects().length > 0;
}
export function find(action: string, scope: ParentNode = document): HTMLElement | null {
  for (const el of Array.from(scope.querySelectorAll(`[data-action="${CSS.escape(action)}"]`))) if (usable(el)) return el as HTMLElement;
  return null;
}
const findAll = (action: string, scope: ParentNode = document) => Array.from(scope.querySelectorAll(`[data-action="${CSS.escape(action)}"]`)).filter(usable);

/** Lets React render between two presses (a stepper's onClick reads the value of the last render). */
export const settle = () => new Promise<void>((r) => window.setTimeout(r, 30));

/** Presses a registry control: `do` inside runAsVoice, `navigate` plainly. `prepare` never comes here. */
function press(id: string, el: HTMLElement): void {
  const a = voiceAction(id);
  if (a.kind === 'prepare') throw new Error(`voice may not press ${a.dataAction}`);
  if (el.dataset['action'] !== a.dataAction) throw new Error(`voice action ${id} expects ${a.dataAction}`);
  if (a.kind === 'do') runAsVoice(() => el.click());
  else el.click();
}
/** Focuses and pulses a control so a tap can finish it. Never clicks. */
export function pulse(el: HTMLElement): void {
  el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  el.focus({ preventScroll: true });
  el.classList.add('voice-pulse');
  window.setTimeout(() => el.classList.remove('voice-pulse'), PULSE_MS);
}
function prepare(id: string, el: HTMLElement): void {
  if (voiceAction(id).kind !== 'prepare') throw new Error(`${id} is not a prepare action`);
  pulse(el);
}

/** Sets a React-controlled input as typing would (the native setter, then an input event). */
function typeInto(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

// ---------------------------------------------------------------- screen and context

export function mechanicScreen(path: string, doc: Document = document): MechanicScreen {
  if (!/^\/garage\/case\//.test(path) && !/^\/sample\/garage\//.test(path)) return 'list';
  const tab = doc.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('data-tab');
  return tab === 'findings' || tab === 'conversation' || tab === 'session' ? tab : 'other';
}
export function customerScreen(doc: Document = document): CustomerScreen {
  if (find('confirm', doc) || find('listen-selection', doc) || find('change-selection', doc)) return 'review';
  if (doc.querySelector('[data-guide-target="choose-items"]')) return 'choose';
  if (doc.querySelector('[data-guide-target="budget-input"]')) return 'budget';
  if (find('see-all-work', doc)) return 'done';
  if (doc.querySelector('[data-guide-target="customer-items"]')) return 'items';
  return 'other';
}
export function contextFor(side: VoiceSide, lex: Lexicon, screen: MechanicScreen | CustomerScreen): CommandContext {
  return {
    role: side,
    screen,
    items: lex.items.map((i) => ({ key: i.key, names: i.names })),
    ...(side === 'mechanic' ? { findings: (lex.findings ?? []).flatMap((f) => (f.key ? [f.key] : [])), caseItems: lex.case_items.map((i) => i.key) } : {}),
  };
}

// ---------------------------------------------------------------- plans

const labelOf = (lex: Lexicon, key: string | undefined) => (key ? (lex.items.find((i) => i.key === key)?.label_en ?? key) : '');
const URGENCY_WORD: Record<Urgency, string> = { urgent: 'urgent', can_wait: 'can wait', unspecified: 'urgency not set' };
const describe = (verb: string, name: string, u?: Urgency, q?: number) => [`${verb}${name ? `: ${name}` : ''}`, u ? URGENCY_WORD[u] : null, q ? `qty ${q}` : null].filter(Boolean).join(', ');

const act = (label: string, wait: boolean, prep: Step[], commit: Step | null): Plan => ({ kind: 'act', label, wait, prep, commit });
const none = (hint?: string): Plan => ({ kind: 'none', ...(hint ? { hint } : {}) });

/** The finding card for a key (or the only card when no key was said). */
function findingCard(lex: Lexicon, key: string | undefined): HTMLElement | null {
  const cards = Array.from(document.querySelectorAll<HTMLElement>('li[data-finding]')).filter((li) => find('accept-finding', li) || find('dismiss-finding', li));
  if (!key) return cards.length === 1 ? cards[0]! : null;
  const ids = new Set((lex.findings ?? []).filter((f) => f.key === key).map((f) => f.finding_id));
  return cards.find((li) => ids.has(li.dataset['finding'] ?? '')) ?? null;
}
function itemCard(key: string | undefined): HTMLElement | null {
  const edits = findAll('edit-item');
  const cards = Array.from(document.querySelectorAll<HTMLElement>('li.item-card'));
  if (key) return (edits.find((e) => e.dataset['key'] === key)?.closest('li') as HTMLElement | null) ?? cards.find((c) => c.querySelector(`[data-item-key="${CSS.escape(key)}"]`)) ?? null;
  return edits.length === 1 ? (edits[0]!.closest('li') as HTMLElement | null) : null;
}

/** Local steps: urgency and quantity inside one scope (a finding card, the add panel or an item editor). */
async function setUrgency(scope: ParentNode, u: Urgency) {
  const el = find(`urgency-${u}`, scope);
  if (el && el.getAttribute('aria-pressed') !== 'true') press(`urgency_${u}`, el);
  await settle();
}
async function setQty(scope: ParentNode, qty: number) {
  for (let guard = 0; guard < 100; guard += 1) {
    const out = scope.querySelector('.qty-stepper output');
    const now = Number(out?.textContent ?? NaN);
    if (!Number.isFinite(now) || now === qty) return;
    const dir = now < qty ? 'qty_more' : 'qty_less';
    const el = find(dir === 'qty_more' ? 'qty-more' : 'qty-less', scope);
    if (!el) return;
    press(dir, el);
    await settle();
  }
}

export function planFor(cmd: Command, side: VoiceSide, lex: Lexicon, path: string): Plan {
  const refusal = REFUSALS[cmd.command];
  if (refusal) return { kind: 'refuse', message: refusal };
  return side === 'mechanic' ? planMechanic(cmd, lex, path) : planCustomer(cmd, lex);
}

function planMechanic(cmd: Command, lex: Lexicon, path: string): Plan {
  const tabs: Tab[] = ['findings', 'conversation', 'session'];
  const toTab = (t: Tab): Step | null => {
    const el = find(`tab-${t}`);
    if (!el) return null;
    return async () => {
      if (el.getAttribute('aria-selected') !== 'true') press(`tab_${t}`, el);
      await settle();
    };
  };
  switch (cmd.command) {
    case 'use_transcript':
    case 'check_translation': {
      const el = find('use-transcript');
      if (!el) return none('No transcript to use on this screen.');
      const id = cmd.command;
      return act(id === 'use_transcript' ? 'Use the transcript' : 'Check the translation', true, [], () => press(id, el));
    }
    case 'discard': {
      const el = find('discard');
      return el ? act('Discard the transcript', true, [], () => press('discard', el)) : none('Nothing to discard on this screen.');
    }
    case 'translate_again': {
      const el = find('translate-again');
      return el ? act('Translate again', true, [], () => press('translate_again', el)) : none('Nothing to translate again on this screen.');
    }
    case 'accept': {
      const card = findingCard(lex, cmd.args.key);
      if (!card) return none(cmd.args.key ? `No waiting finding for ${labelOf(lex, cmd.args.key)}.` : 'Say which item to accept.');
      const key = cmd.args.key ?? (lex.findings ?? []).find((f) => f.finding_id === card.dataset['finding'])?.key ?? undefined;
      const { urgency, qty } = cmd.args;
      const prep: Step[] = [];
      if (urgency || qty) {
        prep.push(async () => {
          const edit = find('edit-finding', card);
          if (edit && edit.getAttribute('aria-expanded') !== 'true') press('edit_finding', edit);
          await settle();
        });
        if (urgency) prep.push(() => setUrgency(card, urgency));
        if (qty) prep.push(() => setQty(card, qty));
      }
      return act(describe('Accept', labelOf(lex, key), urgency, qty), true, prep, () => {
        const el = find('accept-finding', card);
        if (el) press('accept', el);
      });
    }
    case 'add_item': {
      const item = lex.items.find((i) => i.key === cmd.args.key);
      if (!item) return none();
      const { urgency, qty } = cmd.args;
      const panel = () => document.querySelector<HTMLElement>('[data-guide-target="add-item"]');
      const prep: Step[] = [];
      if (!panel()) {
        const t = toTab('findings');
        if (t) prep.push(t);
      }
      prep.push(async () => {
        const p = panel();
        const search = p?.querySelector<HTMLInputElement>('input.search');
        if (!p || !search) return;
        typeInto(search, item.label_en.replace(/\s*\(.*\)$/u, ''));
        await settle();
        const picks = Array.from(p.querySelectorAll<HTMLElement>('button.pick')).filter(usable);
        const pick = picks.find((b) => b.textContent?.includes(item.label_en) || b.textContent?.includes(item.label_ta)) ?? (picks.length === 1 ? picks[0] : undefined);
        if (pick && pick.getAttribute('aria-pressed') !== 'true') pick.click();
        await settle();
      });
      if (urgency) prep.push(async () => setUrgency(panel() ?? document, urgency));
      if (qty) prep.push(async () => setQty(panel() ?? document, qty));
      return act(describe('Add', item.label_en, urgency, qty), true, prep, () => {
        const p = panel();
        const el = p ? find('add-item', p) ?? find('add-item') : null;
        if (el) press('add_item', el);
      });
    }
    case 'set_urgency': {
      const scope = find(`urgency-${cmd.args.urgency}`)?.closest('li, .ws-add') ?? null;
      if (!scope) return none('Open an item first (say its name), then the urgency.');
      return act(`Urgency: ${URGENCY_WORD[cmd.args.urgency]}`, false, [], () => setUrgency(scope, cmd.args.urgency));
    }
    case 'set_qty': {
      const scope = document.querySelector('.qty-stepper')?.closest('li, .ws-add') ?? null;
      if (!scope || !usable(scope.querySelector('[data-action="qty-more"]'))) return none('Open an item first (say its name), then the quantity.');
      return act(`Quantity: ${cmd.args.qty}`, false, [], () => setQty(scope, cmd.args.qty));
    }
    case 'dismiss': {
      const card = findingCard(lex, cmd.args.key);
      const el = card ? find('dismiss-finding', card) : null;
      return el ? act(`Dismiss is a tap: ${labelOf(lex, cmd.args.key) || 'this finding'} is highlighted`, false, [], () => prepare('dismiss', el)) : none('Say which finding.');
    }
    case 'remove_item': {
      const card = itemCard(cmd.args.key);
      const el = card ? find('remove-item', card) ?? find('confirm-remove-item', card) : null;
      return el ? act(`Remove is a tap: ${labelOf(lex, cmd.args.key) || 'this item'} is highlighted`, false, [], () => prepare('remove_item', el)) : none('Say which item.');
    }
    case 'edit_price': {
      const card = itemCard(cmd.args.key);
      if (!card) return none('Say which item.');
      return act(`Open the price of ${labelOf(lex, cmd.args.key) || 'this item'}: type the new price`, false, [], async () => {
        const edit = find('edit-item', card);
        if (edit) press('edit_price', edit);
        await settle();
        const input = card.querySelector<HTMLInputElement>('input[data-field="price"]');
        if (input) {
          pulse(input);
          input.select();
        }
      });
    }
    case 'change_qty': {
      const card = itemCard(cmd.args.key);
      if (!card) return none('Say which item.');
      const { key, qty } = cmd.args;
      return act(describe('Change quantity', labelOf(lex, key), undefined, qty), true, [
        async () => {
          const edit = find('edit-item', card);
          if (edit) press('edit_price', edit);
          await settle();
        },
        () => setQty(card, qty),
      ], () => {
        const el = find('apply-change', card);
        if (el) press('change_qty', el);
      });
    }
    case 'go_tab': {
      const step = toTab(cmd.args.tab);
      return step ? act(`Open ${cmd.args.tab}`, false, [], step) : none();
    }
    case 'open_receipt': {
      const el = find('garage-receipt');
      return el ? act('Open the receipt', false, [], () => press('open_receipt', el)) : none('The receipt appears after the customer confirms.');
    }
    case 'next':
    case 'back': {
      if (mechanicScreen(path) === 'list') return none();
      const present = tabs.filter((t) => find(`tab-${t}`));
      const cur = present.findIndex((t) => find(`tab-${t}`)?.getAttribute('aria-selected') === 'true');
      const to = present[cur + (cmd.command === 'next' ? 1 : -1)];
      const step = to ? toTab(to) : null;
      return step && to ? act(`Open ${to}`, false, [], step) : none();
    }
    default:
      return none();
  }
}

function planCustomer(cmd: Command, lex: Lexicon): Plan {
  const screen = customerScreen();
  const nav = (id: string, action: string, label: string): Plan => {
    const el = find(action);
    return el ? act(label, false, [], () => press(id, el)) : none();
  };
  const itemIdOf = (key: string) => lex.case_items.find((i) => i.key === key)?.item_id;
  switch (cmd.command) {
    case 'next':
      if (screen === 'choose') {
        const el = find('review');
        return el ? act('Review is a tap: the button is highlighted', false, [], () => prepare('review', el)) : none('Pick the work first.');
      }
      return nav('go_choose', 'choose', 'Choose the work');
    case 'back':
      for (const [id, action] of [['back', 'back'], ['change_selection', 'change-selection'], ['see_all_work', 'see-all-work']] as const) {
        const el = find(action);
        if (el) return act('Back', false, [], () => press(id, el));
      }
      return none();
    case 'replay': {
      const id = cmd.args.key ? itemIdOf(cmd.args.key) : undefined;
      const row = id ? document.querySelector(`li[data-item="${CSS.escape(id)}"]`) : null;
      if (row) {
        const el = find('listen-item', row);
        return el ? act(`Play again: ${labelOf(lex, cmd.args.key)}`, false, [], () => press('replay_item', el)) : none();
      }
      const sel = find('listen-selection');
      if (sel) return act('Play again', false, [], () => press('replay_selection', sel));
      const answers = findAll('listen-answer');
      if (answers.length) return act('Play the answer again', false, [], () => press('replay_answer', answers.at(-1)!));
      const item = find('listen-item');
      return item ? act('Play again', false, [], () => press('replay_item', item)) : none();
    }
    case 'ask': {
      const prep: Step[] = [];
      if (screen !== 'items') {
        const back = find('back');
        if (!back) return none();
        prep.push(async () => {
          press('back', back);
          await settle();
        });
      }
      return act('Ask a question: tap the microphone', false, prep, () => {
        const mic = document.querySelector<HTMLElement>('[data-guide-target="ask-mic"]');
        if (mic && usable(mic)) pulse(mic);
      });
    }
    case 'send_question': {
      const el = find('send-question');
      return el ? act('Send the question', true, [], () => press('send_question', el)) : none('Ask first: the question appears under "What I heard".');
    }
    case 'budget': {
      const rupees = String(cmd.args.amount_paise / 100);
      const prep: Step[] = [];
      if (screen !== 'budget') {
        const go = find('budget');
        if (!go) return none();
        prep.push(async () => {
          press('go_budget', go);
          await settle();
        });
      }
      prep.push(async () => {
        const input = document.querySelector<HTMLInputElement>('[data-guide-target="budget-input"] input');
        if (input) typeInto(input, rupees);
        await settle();
      });
      return act(`Set the budget: ₹${Number(rupees).toLocaleString('en-IN')}`, true, prep, () => {
        const el = find('save-budget');
        if (el) press('budget', el);
      });
    }
    case 'choose': {
      const prep: Step[] = [];
      if (screen !== 'choose') {
        const go = find('choose');
        if (!go) return none();
        prep.push(async () => {
          press('go_choose', go);
          await settle();
        });
      }
      const key = cmd.args.keys[0];
      return act(key ? `Choosing is a tap: ${cmd.args.keys.map((k) => labelOf(lex, k)).join(' + ')} highlighted` : 'Choosing is a tap: the list is highlighted', false, prep, () => {
        const list = document.querySelector<HTMLElement>('[data-guide-target="choose-items"]');
        const id = key ? itemIdOf(key) : undefined;
        const row = id ? list?.querySelector<HTMLElement>(`li[data-item="${CSS.escape(id)}"]`) : null;
        const box = row?.querySelector<HTMLElement>('input') ?? list?.querySelector<HTMLElement>('input');
        if (box) pulse(box);
      });
    }
    case 'locale':
      return nav(`locale_${cmd.args.locale}`, `locale-${cmd.args.locale}`, cmd.args.locale === 'en' ? 'English screen' : 'Hindi screen');
    default:
      return none();
  }
}
