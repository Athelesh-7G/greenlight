// The voice dispatcher (DEC-203, policy v2 DEC-303/305): turns each parsed command into a queued job over the REAL
// controls. A job finds its target when it RUNS. `do` controls that write the ledger are pressed inside
// runAsVoice(commandId), so the request carries {source:'stt', commandId}, and the job awaits the server's answer;
// navigation presses controls that only move the screen; tap-only controls and a spoken price are only highlighted
// (persistently) for the person to tap. Nothing here decides an approval, a send or a price (GL-1, GL-6).
import type { Command, CommandContext, CustomerScreen, CustomerSection, MechanicScreen, Panel, Urgency } from '../../../../src/understand/commands.ts';
import { highlight, navOutline } from './highlight.ts';
import { NOTHING_TO_PRESS, humanError } from './feed.ts';
import { ACTION_TIMEOUT_MS, type Job, type Outcome, type Undo } from './queue.ts';
import { TAP_NAMES, voiceAction, type VoiceSide } from './registry.ts';
import { awaitVoiceResult, runAsVoice } from './source.ts';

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

/** What a job needs when it runs: who is speaking, the spoken command's id, and a fresh lexicon. */
export interface RunEnv {
  readonly side: VoiceSide;
  readonly commandId: string;
  readonly lexicon: () => Promise<Lexicon>;
  readonly path: () => string;
}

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
const findAll = (action: string, scope: ParentNode = document) => Array.from(scope.querySelectorAll(`[data-action="${CSS.escape(action)}"]`)).filter(usable) as HTMLElement[];

/** Lets React render between two presses (a stepper's onClick reads the value of the last render). */
export const settle = () => new Promise<void>((r) => window.setTimeout(r, 30));

/** Sets a React-controlled input as typing would (the native setter, then an input event). */
function typeInto(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Presses a control that writes nothing (navigation, local UI state, or a provider preview). */
function press(id: string, el: HTMLElement): void {
  const a = voiceAction(id);
  if (a.kind === 'prepare' || a.ledger) throw new Error(`voice may not press ${a.dataAction} plainly`);
  if (el.dataset['action'] !== a.dataAction) throw new Error(`voice action ${id} expects ${a.dataAction}`);
  el.click();
}

const done = (message?: string, extra: { changed?: boolean; undo?: Undo } = {}): Outcome => ({ status: 'done', ...(message ? { message } : {}), ...extra });
const failed = (message: string): Outcome => ({ status: 'failed', message });
const ignored = (message: string = NOTHING_TO_PRESS): Outcome => ({ status: 'ignored', message });
const needsTap = (message: string): Outcome => ({ status: 'needs-tap', message });

/**
 * Presses a ledger-writing control as voice (commandId) and waits for the server's answer; or, with commandId null
 * (the person tapped Undo), presses it as their own tap.
 */
async function voiceDo(id: string, el: HTMLElement, commandId: string | null): Promise<Outcome> {
  const a = voiceAction(id);
  if (a.kind !== 'do' || !a.ledger || el.dataset['action'] !== a.dataAction) throw new Error(`voice action ${id} expects ${a.dataAction}`);
  if (commandId === null) {
    el.click();
    await settle();
    return done('Pressed: check the screen', { changed: true });
  }
  const wait = awaitVoiceResult(commandId, ACTION_TIMEOUT_MS - 250);
  runAsVoice(() => el.click(), commandId);
  const r = await wait;
  if (r === 'timeout') return failed('No answer from the server. Check the screen');
  return r.ok ? done(undefined, { changed: true }) : failed(humanError(r.code, r.message));
}

/** A tap-only control: highlighted until tapped. */
function pointAt(dataAction: keyof typeof TAP_NAMES): Outcome {
  const el = find(dataAction);
  if (!el) return ignored(`${NOTHING_TO_PRESS} (${TAP_NAMES[dataAction]})`);
  highlight(el);
  return needsTap(`Tap ${TAP_NAMES[dataAction]}`);
}

// ---------------------------------------------------------------- screen and context

export function mechanicScreen(path: string, doc: Document = document): MechanicScreen {
  if (!/^\/garage\/case\//.test(path) && !/^\/sample\/garage\//.test(path)) return 'list';
  const tab = doc.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('data-tab');
  return tab === 'findings' || tab === 'conversation' || tab === 'session' ? tab : 'other';
}
export function customerScreen(doc: Document = document): CustomerScreen {
  // taps-and-stats Task A: Choose now carries its own Confirm, so it is recognised first; Review is the screen with
  // the selection snapshot.
  if (doc.querySelector('[data-guide-target="choose-items"]')) return 'choose';
  if (find('confirm', doc) || find('listen-selection', doc) || find('change-selection', doc)) return 'review';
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

// ---------------------------------------------------------------- labels (what the feed lists, from the lexicon at parse time)

const URGENCY_WORD: Record<Urgency, string> = { urgent: 'urgent', can_wait: 'can wait', unspecified: 'urgency not set' };
const PANEL_NAME: Record<Panel, string> = { findings: 'Findings', items: 'Repair items', add: 'Add item', conversation: 'Questions', decision: 'Authorised work', session: 'Customer link', log: 'Conversation log' };
const nameOf = (lex: Lexicon, key: string | undefined) => (key ? (lex.items.find((i) => i.key === key)?.label_en ?? key) : '');
const withParts = (verb: string, name: string, u?: Urgency, q?: number) => [`${verb}${name ? ` ${name}` : ''}`, u ? URGENCY_WORD[u] : null, q ? `qty ${q}` : null].filter(Boolean).join(', ');

export function labelFor(cmd: Command, lex: Lexicon): string {
  switch (cmd.command) {
    case 'use_transcript': return 'Use the transcript';
    case 'discard': return 'Discard the transcript';
    case 'accept': return withParts('Accept', nameOf(lex, cmd.args.key), cmd.args.urgency, cmd.args.qty);
    case 'accept_all': return 'Accept all';
    case 'add_item': return withParts('Add', nameOf(lex, cmd.args.key), cmd.args.urgency, cmd.args.qty);
    case 'add_more': return `One more ${nameOf(lex, cmd.args.key)}`;
    case 'set_urgency': return `Urgency: ${URGENCY_WORD[cmd.args.urgency]}`;
    case 'set_qty': return `Quantity ${cmd.args.qty}`;
    case 'dismiss': return `Dismiss ${nameOf(lex, cmd.args.key) || 'the finding'}`;
    case 'remove_item': return `Remove ${nameOf(lex, cmd.args.key) || 'the item'}`;
    case 'edit_price': return `Price of ${nameOf(lex, cmd.args.key) || 'the item'}${cmd.args.rupees !== undefined ? `: ₹${cmd.args.rupees.toLocaleString('en-IN')}` : ''}`;
    case 'change_qty': return withParts('Quantity of', nameOf(lex, cmd.args.key), undefined, cmd.args.qty);
    case 'translate_again': return 'Translate again';
    case 'check_translation': return 'Check the translation';
    case 'apply_reason': return 'Use this translation';
    case 'go_panel': return `Go to ${PANEL_NAME[cmd.args.panel]}`;
    case 'open_receipt': return 'Open the receipt';
    case 'replay': return cmd.args.what === 'answer' ? 'Play the answer again' : cmd.args.what === 'selection' ? 'Play the selection' : `Play again${cmd.args.key ? `: ${nameOf(lex, cmd.args.key)}` : ''}`;
    case 'record_question': return cmd.args.on ? 'Record a question' : 'Stop recording';
    case 'budget': return `Budget ₹${(cmd.args.amount_paise / 100).toLocaleString('en-IN')}`;
    case 'choose': return cmd.args.keys.length ? `Tick ${cmd.args.keys.map((k) => nameOf(lex, k)).join(', ')}` : 'Choose the work';
    case 'unchoose': return `Untick ${cmd.args.keys.map((k) => nameOf(lex, k)).join(', ')}`;
    case 'locale': return cmd.args.locale === 'en' ? 'English screen' : cmd.args.locale === 'hi' ? 'Hindi screen' : cmd.args.locale === 'both' ? 'Both languages' : 'Next screen language';
    case 'go_section': return SECTION_LABEL[cmd.args.section];
    case 'tap': return `Tap ${TAP_NAMES[cmd.args.target]}`;
    case 'next': return 'Next';
    case 'back': return 'Back';
    case 'undo': return 'Undo';
    case 'stop_listening': return 'Stop listening';
  }
}

// ---------------------------------------------------------------- mechanic building blocks

/** The finding card for a key (or the only card when no key was said). */
function findingCard(lex: Lexicon, key: string | undefined): HTMLElement | null {
  const cards = Array.from(document.querySelectorAll<HTMLElement>('li[data-finding]')).filter((li) => find('accept-finding', li) || find('dismiss-finding', li));
  if (!key) return cards.length === 1 ? cards[0]! : null;
  const ids = new Set((lex.findings ?? []).filter((f) => f.key === key).map((f) => f.finding_id));
  return cards.find((li) => ids.has(li.dataset['finding'] ?? '')) ?? null;
}
const cardById = (itemId: string) => document.querySelector<HTMLElement>(`li.item-card[data-item-id="${CSS.escape(itemId)}"]`);
/** The repair-item card for a key (the first), or the only card when no key was said. */
function itemCard(lex: Lexicon, key: string | undefined): HTMLElement | null {
  if (key) {
    for (const ci of lex.case_items) {
      if (ci.key !== key) continue;
      const c = cardById(ci.item_id);
      if (c) return c;
    }
    const edit = findAll('edit-item').find((e) => e.dataset['key'] === key);
    return (edit?.closest('li') as HTMLElement | null) ?? null;
  }
  const edits = findAll('edit-item');
  return edits.length === 1 ? (edits[0]!.closest('li') as HTMLElement | null) : null;
}
const stepperValue = (scope: ParentNode): number | null => {
  const n = Number(scope.querySelector('.qty-stepper output')?.textContent ?? NaN);
  return Number.isFinite(n) ? n : null;
};
const pressedUrgency = (scope: ParentNode): Urgency | null => {
  for (const u of ['urgent', 'can_wait', 'unspecified'] as const) if (scope.querySelector(`[data-action="urgency-${u}"][aria-pressed="true"]`)) return u;
  return null;
};

async function setUrgency(scope: ParentNode, u: Urgency) {
  const el = find(`urgency-${u}`, scope);
  if (el && el.getAttribute('aria-pressed') !== 'true') press(`urgency_${u}`, el);
  await settle();
}
async function setQty(scope: ParentNode, qty: number) {
  for (let guard = 0; guard < 100; guard += 1) {
    const now = stepperValue(scope);
    if (now === null || now === qty) return;
    const more = now < qty;
    const el = find(more ? 'qty-more' : 'qty-less', scope);
    if (!el) return;
    press(more ? 'qty_more' : 'qty_less', el);
    await settle();
  }
}
/** Opens a repair item's editor (Edit); returns the (re-rendered) card. */
async function openEditor(card: HTMLElement): Promise<HTMLElement> {
  const id = card.dataset['itemId'];
  const edit = find('edit-item', card);
  if (edit) press('edit_item', edit);
  await settle();
  return (id ? cardById(id) : null) ?? card;
}

/** Sets a repair item's quantity and saves it (voice, or the person's tap for an Undo chip). */
async function changeQty(itemId: string, qty: number, commandId: string | null, undoable: boolean): Promise<Outcome> {
  let card = cardById(itemId);
  if (!card) return ignored('That item is no longer on the case');
  card = await openEditor(card);
  const prev = stepperValue(card);
  await setQty(card, qty);
  const save = find('apply-change', card);
  if (!save) return ignored();
  const out = await voiceDo('change_qty', save, commandId);
  if (out.status !== 'done' || !undoable || prev === null || prev === qty) return out;
  return done(out.message, { changed: true, undo: (cid) => changeQty(itemId, prev, cid, false) });
}

/** Removes a repair item: Remove opens the confirm step, then the confirm control writes. */
async function removeItem(itemId: string, commandId: string | null): Promise<Outcome> {
  const card = cardById(itemId);
  if (!card) return ignored('That item is no longer on the case');
  const open = find('remove-item', card);
  if (open) {
    press('remove_item', open);
    await settle();
  }
  const confirm = find('confirm-remove-item', cardById(itemId) ?? card);
  return confirm ? voiceDo('confirm_remove', confirm, commandId) : ignored();
}

/** After a write that adds items: the undo removes exactly the items it added (diffed by item id). */
async function addedUndo(env: RunEnv, before: Lexicon, key: string): Promise<Undo | undefined> {
  const had = new Set(before.case_items.map((i) => i.item_id));
  const after = await env.lexicon();
  const added = after.case_items.filter((i) => i.key === key && !had.has(i.item_id)).map((i) => i.item_id);
  if (added.length === 0) return undefined;
  return async (cid) => {
    for (const id of added) {
      const r = await removeItem(id, cid);
      if (r.status !== 'done') return r;
    }
    return done('Removed');
  };
}

const withUndo = (out: Outcome, undo: Undo | undefined): Outcome => (out.status === 'done' ? done(out.message, { changed: true, ...(undo ? { undo } : {}) }) : out);

// ---------------------------------------------------------------- mechanic navigation

const TABS = ['findings', 'conversation', 'session'] as const;
type Tab = (typeof TABS)[number];
const TAB_OF: Record<Panel, Tab> = { findings: 'findings', items: 'findings', add: 'findings', conversation: 'conversation', decision: 'conversation', log: 'conversation', session: 'session' };
const PANEL_ORDER: readonly Panel[] = ['findings', 'items', 'add', 'conversation', 'decision', 'session', 'log'];
let lastPanel: Panel | null = null;

async function toTab(t: Tab): Promise<boolean> {
  const el = find(`tab-${t}`);
  if (!el) return false;
  if (el.getAttribute('aria-selected') !== 'true') press(`tab_${t}`, el);
  await settle();
  return true;
}
async function goPanel(panel: Panel): Promise<Outcome> {
  await toTab(TAB_OF[panel]);
  const section = document.querySelector<HTMLElement>(`section[data-module="${panel}"]`);
  if (!section) return ignored();
  const toggle = section.querySelector<HTMLElement>('[data-action="module-toggle"]');
  if (toggle && toggle.getAttribute('aria-expanded') === 'false') {
    press('go_panel', toggle);
    await settle();
  }
  navOutline(section);
  lastPanel = panel;
  return done();
}
async function stepPanel(dir: 1 | -1): Promise<Outcome> {
  const present = TABS.filter((t) => find(`tab-${t}`));
  if (present.length > 0) {
    const cur = present.findIndex((t) => find(`tab-${t}`)?.getAttribute('aria-selected') === 'true');
    const to = present[cur + dir];
    if (!to) return ignored();
    await toTab(to);
    return done(`Open ${to}`);
  }
  const panels = PANEL_ORDER.filter((p) => document.querySelector(`section[data-module="${p}"]`));
  const at = lastPanel ? panels.indexOf(lastPanel) : -1;
  const to = panels[at < 0 ? (dir === 1 ? 0 : panels.length - 1) : at + dir];
  return to ? goPanel(to) : ignored();
}

// ---------------------------------------------------------------- jobs

/** The queued job for one command (labels from the lexicon the words were parsed with). */
export function jobFor(cmd: Command, env: RunEnv, lexAtParse: Lexicon): Job {
  const label = labelFor(cmd, lexAtParse);
  const run = env.side === 'mechanic' ? () => runMechanic(cmd, env) : () => runCustomer(cmd, env);
  return { label, run };
}

async function runMechanic(cmd: Command, env: RunEnv): Promise<Outcome> {
  const cid = env.commandId;
  const lex = await env.lexicon();
  switch (cmd.command) {
    case 'use_transcript': {
      const el = document.querySelector<HTMLElement>('[data-action="use-transcript"][data-guide-target="use-transcript"]') ?? find('use-transcript');
      return usable(el) ? voiceDo('use_transcript', el, cid) : ignored();
    }
    case 'check_translation': {
      const el = document.querySelector<HTMLElement>('[data-guide-target="check-translation"]');
      if (!usable(el)) return ignored();
      press('check_translation', el);
      return done();
    }
    case 'discard':
    case 'translate_again': {
      const el = find(cmd.command === 'discard' ? 'discard' : 'translate-again');
      if (!el) return ignored();
      press(cmd.command, el);
      return done();
    }
    case 'accept': {
      const card = findingCard(lex, cmd.args.key);
      if (!card) return ignored(cmd.args.key ? `No waiting finding for ${nameOf(lex, cmd.args.key)}` : 'Say which item to accept');
      const key = cmd.args.key ?? lex.findings?.find((f) => f.finding_id === card.dataset['finding'])?.key ?? undefined;
      const { urgency, qty } = cmd.args;
      if (urgency || qty) {
        const edit = find('edit-finding', card);
        if (edit && edit.getAttribute('aria-expanded') !== 'true') press('edit_finding', edit);
        await settle();
        if (urgency) await setUrgency(card, urgency);
        if (qty) await setQty(card, qty);
      }
      const btn = find('accept-finding', card);
      if (!btn) return ignored();
      const out = await voiceDo('accept', btn, cid);
      return withUndo(out, out.status === 'done' && key ? await addedUndo(env, lex, key) : undefined);
    }
    case 'accept_all':
      // parseUtterance expands this into one accept per finding; a lone one has nothing to do.
      return ignored('No waiting findings');
    case 'add_item':
      return addItem(cmd.args.key, cmd.args.urgency, cmd.args.qty, env, lex);
    case 'add_more': {
      const existing = lex.case_items.find((i) => i.key === cmd.args.key);
      if (!existing) return addItem(cmd.args.key, undefined, undefined, env, lex);
      const card = cardById(existing.item_id);
      if (!card) return ignored();
      const opened = await openEditor(card);
      const now = stepperValue(opened);
      return now === null ? ignored() : changeQty(existing.item_id, now + 1, cid, true);
    }
    case 'set_urgency': {
      const scope = find(`urgency-${cmd.args.urgency}`)?.closest<HTMLElement>('li, .ws-add') ?? null;
      if (!scope) return ignored('Open an item first (say its name), then the urgency');
      const prev = pressedUrgency(scope);
      await setUrgency(scope, cmd.args.urgency);
      const undo: Undo | undefined = prev ? async () => (await setUrgency(scope, prev), done()) : undefined;
      return done(undefined, { changed: true, ...(undo ? { undo } : {}) });
    }
    case 'set_qty': {
      const scope = document.querySelector('.qty-stepper')?.closest<HTMLElement>('li, .ws-add') ?? null;
      if (!scope || !usable(scope.querySelector('[data-action="qty-more"]'))) return ignored('Open an item first (say its name), then the quantity');
      const prev = stepperValue(scope);
      await setQty(scope, cmd.args.qty);
      const undo: Undo | undefined = prev !== null ? async () => (await setQty(scope, prev), done()) : undefined;
      return done(undefined, { changed: true, ...(undo ? { undo } : {}) });
    }
    case 'dismiss': {
      const card = findingCard(lex, cmd.args.key);
      const el = card ? find('dismiss-finding', card) : null;
      return el ? voiceDo('dismiss', el, cid) : ignored(cmd.args.key ? `No waiting finding for ${nameOf(lex, cmd.args.key)}` : 'Say which finding');
    }
    case 'remove_item': {
      const card = itemCard(lex, cmd.args.key);
      const id = card?.dataset['itemId'];
      return id ? removeItem(id, cid) : ignored(cmd.args.key ? NOTHING_TO_PRESS : 'Say which item');
    }
    case 'edit_price': {
      // Prepare only (GL-6, DEC-302): open the editor, fill the number, focus it, highlight Set. The tap commits.
      const card = itemCard(lex, cmd.args.key);
      if (!card) return ignored(cmd.args.key ? NOTHING_TO_PRESS : 'Say which item');
      const opened = await openEditor(card);
      const input = opened.querySelector<HTMLInputElement>('input[data-field="price"]');
      const set = find('apply-change', opened);
      if (!input || !set) return ignored();
      if (cmd.args.rupees !== undefined) {
        typeInto(input, String(cmd.args.rupees));
        await settle();
      }
      highlight(set, { focus: false });
      input.focus();
      input.select?.();
      return cmd.args.rupees !== undefined
        ? needsTap(`₹${cmd.args.rupees.toLocaleString('en-IN')} filled in: tap Set or press Enter`)
        : needsTap('No price heard: type the price, then tap Set');
    }
    case 'change_qty': {
      const card = itemCard(lex, cmd.args.key);
      const id = card?.dataset['itemId'];
      return id ? changeQty(id, cmd.args.qty, cid, true) : ignored();
    }
    case 'apply_reason': {
      const el = find('apply-reason');
      return el ? voiceDo('apply_reason', el, cid) : ignored('Translate again first: the preview has the button');
    }
    case 'go_panel':
      return goPanel(cmd.args.panel);
    case 'open_receipt': {
      const el = find('garage-receipt');
      if (!el) return ignored('The receipt appears after the customer confirms');
      press('open_receipt', el);
      return done();
    }
    case 'next':
    case 'back':
      return mechanicScreen(env.path()) === 'list' ? ignored() : stepPanel(cmd.command === 'next' ? 1 : -1);
    case 'tap':
      return pointAt(cmd.args.target);
    default:
      return ignored();
  }
}

async function addItem(key: string, urgency: Urgency | undefined, qty: number | undefined, env: RunEnv, lex: Lexicon): Promise<Outcome> {
  const item = lex.items.find((i) => i.key === key);
  if (!item) return ignored();
  const panel = () => document.querySelector<HTMLElement>('[data-guide-target="add-item"]');
  if (!panel()) await goPanel('add');
  const p = panel();
  const search = p?.querySelector<HTMLInputElement>('input.search');
  if (!p || !search) return ignored();
  typeInto(search, item.label_en.replace(/\s*\(.*\)$/u, ''));
  await settle();
  const picks = Array.from(p.querySelectorAll<HTMLElement>('button.pick')).filter(usable);
  const pick = picks.find((b) => b.textContent?.includes(item.label_en) || b.textContent?.includes(item.label_ta) || b.textContent?.includes(item.label_hi)) ?? (picks.length === 1 ? picks[0] : undefined);
  if (!pick) return ignored(`${item.label_en} is not in the list`);
  if (pick.getAttribute('aria-pressed') !== 'true') pick.click();
  await settle();
  if (urgency) await setUrgency(panel() ?? document, urgency);
  if (qty) await setQty(panel() ?? document, qty);
  const btn = find('add-item', panel() ?? document);
  if (!btn) return ignored();
  const out = await voiceDo('add_item', btn, env.commandId);
  return withUndo(out, out.status === 'done' ? await addedUndo(env, lex, key) : undefined);
}

// ---------------------------------------------------------------- customer

const SECTION_LABEL: Record<CustomerSection, string> = { questions: 'Go to questions', work: 'Go to the work', budget: 'Go to budget', choose: 'Change the selection', receipt: 'Open the receipt' };
const DISPLAY_FOR = { hi: 'display-native', en: 'display-en', both: 'display-both' } as const;
const DISPLAY_ID = { 'display-native': 'display_native', 'display-en': 'display_en', 'display-both': 'display_both' } as const;

/** Scrolls a section into view with the soft navigation outline (nothing is pressed). */
function reveal(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  navOutline(el);
  return true;
}

async function runCustomer(cmd: Command, env: RunEnv): Promise<Outcome> {
  const lex = await env.lexicon();
  const screen = customerScreen();
  const nav = (id: string, action: string): Outcome => {
    const el = find(action);
    if (!el) return ignored();
    press(id, el);
    return done();
  };
  const go = async (id: string, action: string): Promise<boolean> => {
    const el = find(action);
    if (!el) return false;
    press(id, el);
    await settle();
    return true;
  };
  const rowOf = (key: string) => {
    const id = lex.case_items.find((i) => i.key === key)?.item_id;
    return id ? document.querySelector<HTMLElement>(`li[data-item="${CSS.escape(id)}"]`) : null;
  };
  // DEC-390: back to the work list (at most three navigation presses: review -> choose -> items, or done -> items).
  const toItems = async (): Promise<boolean> => {
    for (let i = 0; i < 3 && !document.querySelector('[data-guide-target="customer-items"]'); i += 1) {
      const step = (find('see-all-work') && (['see_all_work', 'see-all-work'] as const)) || (find('back') && (['back', 'back'] as const)) || (find('change-selection') && (['change_selection', 'change-selection'] as const));
      if (!step || !(await go(step[0], step[1]))) break;
    }
    return !!document.querySelector('[data-guide-target="customer-items"]');
  };
  switch (cmd.command) {
    case 'go_section': {
      const s = cmd.args.section;
      if (s === 'receipt') {
        const el = find('open-receipt') ?? find('topbar-receipt');
        if (!el) return ignored('The receipt appears after you confirm');
        press(el.dataset['action'] === 'open-receipt' ? 'open_receipt_customer' : 'topbar_receipt', el);
        return done();
      }
      if (s === 'choose') {
        const change = find('change-selection');
        if (change) {
          press('change_selection', change);
          return done();
        }
        if (screen === 'choose') return done();
        if (!(await toItems())) return ignored();
        return (await go('go_choose', 'choose')) ? done() : ignored();
      }
      if (s === 'budget') {
        if (screen === 'budget') return reveal(document.querySelector<HTMLElement>('[data-guide-target="budget-input"]')) ? done() : ignored();
        if (!(await toItems())) return ignored();
        return (await go('go_budget', 'budget')) ? done() : ignored();
      }
      if (!(await toItems())) return ignored();
      if (s === 'work') return reveal(document.querySelector<HTMLElement>('[data-guide-target="customer-items"]')) ? done() : ignored();
      // questions: the questions list, else the speak card (where a question is asked).
      const q = document.getElementById('q-title')?.closest('section') ?? document.querySelector<HTMLElement>('section.speak');
      return reveal(q as HTMLElement | null) ? done() : ignored('No questions on this screen yet');
    }
    case 'next':
      if (screen === 'choose') return pointAt('confirm');
      return nav('go_choose', 'choose');
    case 'back':
      for (const [id, action] of [['back', 'back'], ['change_selection', 'change-selection'], ['see_all_work', 'see-all-work']] as const) {
        const el = find(action);
        if (el) {
          press(id, el);
          return done();
        }
      }
      return ignored();
    case 'replay': {
      if (cmd.args.what === 'answer') {
        const answers = findAll('listen-answer');
        if (!answers.length) return ignored('No answer to play yet');
        press('replay_answer', answers.at(-1)!);
        return done();
      }
      if (cmd.args.what === 'selection') {
        const sel = find('listen-selection');
        if (!sel) return ignored('No selection to play yet');
        press('replay_selection', sel);
        return done();
      }
      const row = cmd.args.key ? rowOf(cmd.args.key) : null;
      const own = row ? find('listen-item', row) : null;
      if (own) {
        press('replay_item', own);
        return done();
      }
      // DEC-310: a named item with nothing to play here is not a reason to play something else.
      if (cmd.args.key) return ignored('Nothing to play for that item on this screen');
      // Fallback (no item named): the selection, then the latest answer, then the first item with audio.
      const sel = find('listen-selection');
      if (sel) {
        press('replay_selection', sel);
        return done('Played the selection');
      }
      const answers = findAll('listen-answer');
      if (answers.length) {
        press('replay_answer', answers.at(-1)!);
        return done('Played the latest answer');
      }
      const first = find('listen-item');
      if (!first) return ignored('Nothing to play on this screen');
      press('replay_item', first);
      return done();
    }
    case 'record_question': {
      if (!cmd.args.on) {
        const mic = document.querySelector<HTMLElement>('[data-action="mic"][aria-pressed="true"]');
        if (!usable(mic)) return ignored('Not recording');
        press('record_question', mic);
        return done();
      }
      if (!find('mic') && !(await go('back', 'back'))) return ignored();
      const mic = find('mic');
      if (!mic) return ignored();
      if (mic.getAttribute('aria-pressed') !== 'true') press('record_question', mic);
      return done('Recording: say your question, then tap Send question');
    }
    case 'budget': {
      if (screen !== 'budget' && !(await go('go_budget', 'budget'))) return ignored();
      const input = document.querySelector<HTMLInputElement>('[data-guide-target="budget-input"] input');
      if (!input) return ignored();
      typeInto(input, String(cmd.args.amount_paise / 100));
      await settle();
      const save = find('save-budget');
      return save ? voiceDo('budget', save, env.commandId) : ignored();
    }
    case 'choose':
    case 'unchoose': {
      if (screen !== 'choose' && !(await go('go_choose', 'choose'))) return ignored();
      const want = cmd.command === 'choose';
      const missing: string[] = [];
      for (const key of cmd.args.keys) {
        const box = rowOf(key)?.querySelector<HTMLInputElement>('[data-action="tick-item"]');
        if (!box || !usable(box)) {
          missing.push(nameOf(lex, key));
          continue;
        }
        if (box.checked !== want) press('tick_item', box);
        await settle();
      }
      if (missing.length) return ignored(`Not in the list: ${missing.join(', ')}`);
      // taps-and-stats Task A: the next tap is Confirm on this screen (tap-only: highlighted, never pressed).
      const confirm = find('confirm');
      if (confirm && want) highlight(confirm);
      return done(want && confirm ? 'Tap Confirm when the list and total are right' : undefined);
    }
    case 'locale': {
      // DEC-390: the display toggle (both / own language / English); the older locale buttons as a fallback.
      const segs = Array.from(document.querySelectorAll<HTMLElement>('[data-action^="display-"]')).filter(usable);
      let target: keyof typeof DISPLAY_ID | null = null;
      if (cmd.args.locale === 'next') {
        const at = segs.findIndex((b) => b.getAttribute('aria-checked') === 'true');
        const nextEl = segs.length ? segs[(at + 1) % segs.length] : undefined;
        target = (nextEl?.dataset['action'] as keyof typeof DISPLAY_ID | undefined) ?? null;
      } else target = DISPLAY_FOR[cmd.args.locale];
      const el = target ? find(target) : null;
      if (el && target) {
        press(DISPLAY_ID[target], el);
        return done();
      }
      if (cmd.args.locale === 'hi' || cmd.args.locale === 'en') return nav(`locale_${cmd.args.locale}`, `locale-${cmd.args.locale}`);
      return ignored();
    }
    case 'tap':
      return pointAt(cmd.args.target);
    default:
      return ignored();
  }
}
