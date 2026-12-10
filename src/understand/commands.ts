// Voice commands (lane A, DEC-203): a pure, deterministic grammar from a command-mic transcript to ONE command.
// Rules only, no LLM (DEC-59). Same text and context always give the same result. The grammar never decides an
// approval, a price or a send: those words resolve to a refusal (a spoken explanation), never to an action.
// Normalisation reuses normalizeForMatch; item names reuse keysIn (longest alias first); amounts reuse findNumbers.
import { normalizeForMatch } from '../engine/phrase.ts';
import { keysIn } from './findings.ts';
import { findNumbers } from './numbers.ts';

export type Role = 'mechanic' | 'customer';
export type Urgency = 'urgent' | 'can_wait' | 'unspecified';
export type MechanicScreen = 'list' | 'findings' | 'conversation' | 'session' | 'other';
export type CustomerScreen = 'items' | 'budget' | 'choose' | 'review' | 'done' | 'other';
export type Tab = 'findings' | 'conversation' | 'session';

/** One nameable item: its key and every name it may be spoken by (labels and aliases, any script). */
export interface CommandItem {
  readonly key: string;
  readonly names: readonly string[];
}

export interface CommandContext {
  readonly role: Role;
  readonly screen: MechanicScreen | CustomerScreen;
  /** Every item the speaker may name (mechanic: the rate card; customer: the items in the case). */
  readonly items: readonly CommandItem[];
  /** Mechanic: keys of the proposed findings on the case (accept / dismiss targets). */
  readonly findings?: readonly string[];
  /** Mechanic: keys of the case's items (edit price / change quantity / remove targets). */
  readonly caseItems?: readonly string[];
}

export type Command =
  // mechanic
  | { readonly command: 'use_transcript'; readonly args: Record<string, never> }
  | { readonly command: 'discard'; readonly args: Record<string, never> }
  | { readonly command: 'accept'; readonly args: { readonly key?: string; readonly urgency?: Urgency; readonly qty?: number } }
  | { readonly command: 'add_item'; readonly args: { readonly key: string; readonly urgency?: Urgency; readonly qty?: number } }
  | { readonly command: 'set_urgency'; readonly args: { readonly urgency: Urgency } }
  | { readonly command: 'set_qty'; readonly args: { readonly qty: number } }
  | { readonly command: 'dismiss'; readonly args: { readonly key?: string } }
  | { readonly command: 'remove_item'; readonly args: { readonly key?: string } }
  | { readonly command: 'edit_price'; readonly args: { readonly key?: string } }
  | { readonly command: 'change_qty'; readonly args: { readonly key: string; readonly qty: number } }
  | { readonly command: 'translate_again'; readonly args: Record<string, never> }
  | { readonly command: 'check_translation'; readonly args: Record<string, never> }
  | { readonly command: 'go_tab'; readonly args: { readonly tab: Tab } }
  | { readonly command: 'open_receipt'; readonly args: Record<string, never> }
  | { readonly command: 'refuse_send'; readonly args: Record<string, never> }
  | { readonly command: 'refuse_tap'; readonly args: Record<string, never> }
  // customer
  | { readonly command: 'replay'; readonly args: { readonly key?: string } }
  | { readonly command: 'ask'; readonly args: Record<string, never> }
  | { readonly command: 'send_question'; readonly args: Record<string, never> }
  | { readonly command: 'budget'; readonly args: { readonly amount_paise: number } }
  | { readonly command: 'choose'; readonly args: { readonly keys: readonly string[] } }
  | { readonly command: 'locale'; readonly args: { readonly locale: 'hi' | 'en' } }
  | { readonly command: 'refuse_confirm'; readonly args: Record<string, never> }
  // both
  | { readonly command: 'next'; readonly args: Record<string, never> }
  | { readonly command: 'back'; readonly args: Record<string, never> }
  | { readonly command: 'cancel'; readonly args: Record<string, never> };

export type CommandId = Command['command'];
export type ParseResult = Command | { readonly none: true };

export const NONE: ParseResult = Object.freeze({ none: true as const });

// ---------------------------------------------------------------- word lists (normalised at load)

const CANCEL = ['cancel', 'stop', 'cancel it', 'வேண்டாம்', 'வேணாம்', 'நிறுத்து', 'நிறுத்துங்க', 'vendam', 'venam', 'niruthu', 'रुको', 'रुकिए', 'रुक जाओ', 'कैंसल', 'ruko', 'mat karo', 'मत करो'];

// Send words: never an action (DEC-203). "anuppu" alone must not reach Send-to-customer.
const SEND_TA = ['anuppu', 'anupu', 'anuppunga', 'anuppidu', 'அனுப்பு', 'அனுப்புங்க', 'அனுப்பிடு', 'அனுப்பிடுங்க', 'அனுப்பவும்', 'send', 'send it', 'send to customer', 'send answer', 'send reply'];
const TAP_ONLY = ['override', 'link', 'லிங்க்', 'logout', 'log out', 'login', 'log in', 'delete case', 'case delete', 'revoke', 'confirm', 'approve', 'use this translation', 'use translation', 'apply translation', 'இந்த translation', 'இந்த மொழிபெயர்ப்பு'];

const USE_TRANSCRIPT = ['use this', 'use transcript', 'use the transcript', 'looks right', 'looks good', 'ok anuppu', 'சரியா இருக்கு', 'சரியாக இருக்கு', 'சரியா இருக்கு இத use பண்ணு', 'இத use பண்ணு', 'இதை use பண்ணு', 'இத யூஸ் பண்ணு', 'sariya irukku', 'accept the transcript', 'accept transcript'];
const DISCARD = ['discard', 'delete', 'delete this', 'அழி', 'அழிச்சிடு', 'அழிச்சுடு', 'அழிக்கவும்', 'வேண்டாம் இது', 'இது வேண்டாம்', 'azhi'];
const TRANSLATE = ['translate', 'translation', 'மொழிபெயர்', 'மொழிபெயர்ப்பு', 'டிரான்ஸ்லேட்'];
const AGAIN = ['again', 'திரும்ப', 'மறுபடி', 'மறுபடியும்', 'thirumba', 'marupadi', 'one more time'];
const RETRANSLATE = ['retranslate', 're translate', 're-translate'];
const CHECK = ['check', 'செக்', 'சரிபார்', 'சரி பார்'];

// Accept / add cues. "சேர்" and "add" add a new item when no finding of that item is waiting.
const ACCEPT = ['accept', 'ok', 'okay', 'yes', 'சரி', 'எடுத்துக்கோ', 'எடுத்துக்கலாம்', 'ஓகே', 'take it', 'edutthuko', 'eduthuko'];
const ADD = ['add', 'சேர்', 'சேரு', 'சேர்த்துக்கோ', 'சேர்த்துடு', 'போடு', 'போட்டுடு', 'போட்டுக்கோ', 'podu', 'new item'];
const DISMISS = ['dismiss', 'வேண்டாம்', 'வேணாம்', 'தேவையில்லை', 'தேவை இல்லை', 'vendam', 'venam', 'no need', 'not needed'];
const REMOVE = ['remove', 'நீக்கு', 'எடுத்துடு', 'எடுத்துவிடு', 'take out'];
const PRICE = ['price', 'rate', 'cost', 'விலை', 'ரேட்', 'காசு', 'vilai'];
const CHANGE = ['change', 'edit', 'மாத்து', 'மாற்று', 'மாத்தணும்', 'மாத்துங்க', 'மாற்றவும்', 'maathu', 'mathu'];
const QTY = ['qty', 'quantity', 'எண்ணிக்கை', 'எத்தனை', 'pieces', 'piece', 'nos', 'number'];

// Urgency: a small, local copy of the extraction lists (findings.ts keeps its lists private).
const URGENT = ['urgent', 'urgently', 'immediately', 'right now', 'அவசரம்', 'அவசரமா', 'இப்பவே', 'இப்போதே', 'உடனே', 'அர்ஜெண்ட்', 'அர்ஜென்ட்', 'ippave', 'ippove', 'udane', 'avasaram'];
const CAN_WAIT = ['can wait', 'later', 'அப்புறம் பார்க்கலாம்', 'அப்புறம் பார்த்துக்கலாம்', 'அப்புறம்', 'அப்பறம்', 'அப்புறமா', 'அப்பறமா', 'பிறகு', 'appuram', 'apram', 'next time'];

const TABS: ReadonlyArray<{ tab: Tab; words: readonly string[] }> = [
  { tab: 'conversation', words: ['questions', 'question', 'conversation', 'கேள்விகள்', 'கேள்வி', 'கேள்விங்க', 'kelvi', 'answers'] },
  { tab: 'findings', words: ['items', 'findings', 'repairs', 'work', 'பொருட்கள்', 'வேலை', 'ஐட்டம்', 'ஐட்டங்கள்'] },
  { tab: 'session', words: ['session', 'phone', 'customer phone', 'செஷன்'] },
];
const RECEIPT = ['receipt', 'record', 'ரசீது', 'ரெசிப்ட்', 'रसीद'];
const GO_FILLERS = ['go to', 'go', 'open', 'show', 'tab', 'காட்டு', 'போ', 'திற', 'திறந்து', 'பக்கம்', 'page', 'the'];

const NEXT = ['next', 'அடுத்து', 'அடுத்தது', 'அடுத்த', 'aduthu', 'आगे', 'अगला', 'आगे चलो', 'aage', 'agla'];
const BACK = ['back', 'previous', 'go back', 'பின்னாடி', 'பின்னால', 'முந்தைய', 'pinnadi', 'पीछे', 'वापस', 'वापस जाओ', 'peeche', 'wapas', 'vapas'];

// Customer
const CONFIRM_LIKE = ['हाँ', 'हां', 'हा', 'ठीक है', 'ठीक', 'कर दो', 'करो', 'पक्का', 'पक्का है', 'confirm', 'ok', 'okay', 'yes', 'haan', 'han', 'theek hai', 'pakka', 'done', 'approve', 'नहीं', 'नही', 'no', 'decline', 'मंज़ूर', 'मंजूर'];
const SEND_HI = ['भेजो', 'भेज दो', 'भेजिए', 'भेज दीजिए', 'send', 'send question', 'bhejo', 'bhej do', 'सवाल भेजो'];
const BUDGET = ['बजट', 'budget', 'मेरे पास', 'mere paas', 'रुपये', 'रुपए', 'रुपया', 'rupees', 'rs', '₹', 'तक', 'tak'];
const REPLAY = ['फिर से सुनाओ', 'फिर से', 'दोबारा', 'सुनाओ', 'सुनना है', 'play again', 'replay', 'play', 'listen', 'dobara', 'sunao', 'phir se'];
const ASK = ['सवाल पूछना है', 'सवाल पूछना', 'सवाल', 'पूछना है', 'पूछना', 'ask', 'question', 'sawal', 'puchna'];
const OPTIONS = ['विकल्प', 'विकल्प दिखाओ', 'options', 'show options', 'choose', 'चुनना है', 'चुनो', 'चुनें'];
const LOCALE_EN = ['english', 'अंग्रेज़ी', 'अंग्रेजी', 'इंग्लिश'];
const LOCALE_HI = ['hindi', 'हिंदी', 'हिन्दी'];

// Small quantities spoken bare ("ரெண்டு"); findNumbers counts bare words under 10 only next to a count word.
const QTY_WORDS = new Map<string, number>(
  Object.entries({
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    ஒன்னு: 1, ஒண்ணு: 1, ஒன்று: 1, ரெண்டு: 2, இரண்டு: 2, மூணு: 3, மூன்று: 3, நாலு: 4, நான்கு: 4, அஞ்சு: 5, ஐந்து: 5,
    ஆறு: 6, ஏழு: 7, எட்டு: 8, ஒம்பது: 9, ஒன்பது: 9, பத்து: 10,
    rendu: 2, moonu: 3, naalu: 4, anju: 5,
  }),
);

// ---------------------------------------------------------------- helpers

const PUNCT = /[.,!?।;:"'()…\-–—]+/gu;
/** normalizeForMatch plus punctuation folded to spaces, so "OK, anuppu!" and "ok anuppu" are the same. */
export function normCommand(text: string): string {
  return normalizeForMatch(normalizeForMatch(text).replace(PUNCT, ' '));
}
const N = (list: readonly string[]) => list.map((w) => normCommand(w)).filter(Boolean);
const L = {
  cancel: N(CANCEL), sendTa: N(SEND_TA), tapOnly: N(TAP_ONLY), use: N(USE_TRANSCRIPT), discard: N(DISCARD), translate: N(TRANSLATE), again: N(AGAIN),
  retranslate: N(RETRANSLATE), check: N(CHECK), accept: N(ACCEPT), add: N(ADD), dismiss: N(DISMISS), remove: N(REMOVE), price: N(PRICE), change: N(CHANGE),
  qty: N(QTY), urgent: N(URGENT), canWait: N(CAN_WAIT), receipt: N(RECEIPT), fillers: N(GO_FILLERS), next: N(NEXT), back: N(BACK), confirmLike: N(CONFIRM_LIKE),
  sendHi: N(SEND_HI), budget: N(BUDGET), replay: N(REPLAY), ask: N(ASK), options: N(OPTIONS), en: N(LOCALE_EN), hi: N(LOCALE_HI),
};
const TAB_WORDS = TABS.map((t) => ({ tab: t.tab, words: N(t.words) }));

const isWordChar = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{M}\p{N}]/u.test(ch);
/**
 * Word-start phrase match: the phrase must begin at a word start. Latin phrases must also end at a word end
 * ("ok" is not "okra"); Tamil and Devanagari phrases may carry a suffix ("பிரேக்கை" holds "பிரேக்").
 */
export function hasPhrase(norm: string, phrase: string): boolean {
  if (!phrase) return false;
  const latin = /^[\p{Script=Latin}\p{N}\s₹]+$/u.test(phrase);
  for (let at = norm.indexOf(phrase); at >= 0; at = norm.indexOf(phrase, at + 1)) {
    if (isWordChar(norm[at - 1])) continue;
    if (latin && isWordChar(norm[at + phrase.length])) continue;
    return true;
  }
  return false;
}
const any = (norm: string, list: readonly string[]) => list.some((p) => hasPhrase(norm, p));
const exact = (norm: string, list: readonly string[]) => list.includes(norm);
/** The words left after removing every listed phrase (longest first). */
function strip(norm: string, ...lists: (readonly string[])[]): string {
  let out = ` ${norm} `;
  const all = lists.flat().sort((a, b) => b.length - a.length);
  for (const p of all) out = out.split(` ${p} `).join(' ');
  return normCommand(out);
}

function aliasesOf(items: readonly CommandItem[]): Array<{ key: string; alias: string }> {
  const list: Array<{ key: string; alias: string }> = [];
  for (const it of items) for (const n of it.names) {
    const alias = normCommand(n.replace(/\s*\(.*\)$/u, ''));
    if (alias) list.push({ key: it.key, alias });
  }
  return list.sort((a, b) => b.alias.length - a.alias.length);
}

function urgencyIn(norm: string): Urgency | undefined {
  if (any(norm, L.urgent)) return 'urgent';
  if (any(norm, L.canWait)) return 'can_wait';
  return undefined;
}

/** A spoken quantity 1..99: digits, a bare small number word, or a number next to a count word. */
export function qtyIn(norm: string): number | undefined {
  for (const tok of norm.split(' ')) {
    if (/^[0-9०-९]{1,2}$/u.test(tok)) {
      const n = Number(tok.replace(/[०-९]/gu, (d) => String('०१२३४५६७८९'.indexOf(d))));
      if (n >= 1 && n <= 99) return n;
    }
    const w = QTY_WORDS.get(tok);
    if (w !== undefined) return w;
  }
  const found = findNumbers(norm).find((f) => Number.isInteger(f.value) && f.value >= 1 && f.value <= 99);
  return found?.value;
}

const MAX_BUDGET_RUPEES = 99_999;

// ---------------------------------------------------------------- the grammar

export function parseCommand(text: string, ctx: CommandContext): ParseResult {
  const norm = normCommand(text);
  if (!norm) return NONE;
  if (exact(norm, L.cancel)) return { command: 'cancel', args: {} };
  return ctx.role === 'mechanic' ? parseMechanic(norm, ctx) : parseCustomer(norm, ctx);
}

function parseMechanic(norm: string, ctx: CommandContext): ParseResult {
  if (ctx.screen === 'list') return navigation(norm);
  const aliases = aliasesOf(ctx.items);
  const keys = keysIn(norm, aliases);
  const findings = new Set(ctx.findings ?? []);
  const caseItems = new Set(ctx.caseItems ?? []);
  const urgency = urgencyIn(norm);

  // 1. Whole-phrase "use this" (including the table's "ok anuppu") comes first, then every send word is refused.
  if (exact(norm, L.use)) return { command: 'use_transcript', args: {} };
  if (any(norm, L.sendTa)) return { command: 'refuse_send', args: {} };
  // 2. Translation control: preview-only. Applying a translation is a tap.
  const translateWord = any(norm, L.translate);
  if (translateWord && any(norm, ['use', 'apply', 'யூஸ்', 'இந்த'].map(normCommand))) return { command: 'refuse_tap', args: {} };
  if (any(norm, L.tapOnly)) return { command: 'refuse_tap', args: {} };
  if (any(norm, L.retranslate) || (translateWord && any(norm, L.again))) return { command: 'translate_again', args: {} };
  if (any(norm, L.check) && (translateWord || strip(norm, L.check, ['பண்ணு', 'pannu', 'பண்ணுங்க'].map(normCommand)) === '')) return { command: 'check_translation', args: {} };
  // 3. Price: voice only opens the editor; the digits are typed. Any number said here is ignored on purpose.
  if (any(norm, L.price)) {
    if (!any(norm, L.change) && keys.length === 0) return NONE;
    const key = keys.find((k) => caseItems.has(k)) ?? keys[0];
    return { command: 'edit_price', args: key ? { key } : {} };
  }
  // 4. Named items.
  if (keys.length > 1) return NONE;
  const qty = qtyIn(strip(norm, ...aliases.map((a) => [a.alias])));
  if (keys.length === 1) {
    const key = keys[0]!;
    const rest = strip(norm, aliases.filter((a) => a.key === key).map((a) => a.alias));
    // "எடுத்துடு" (take it out) is never read as "எடுத்துக்கோ" (take it): removal words win and only prepare.
    if (any(rest, L.remove) || any(rest, L.dismiss)) return findings.has(key) ? { command: 'dismiss', args: { key } } : caseItems.has(key) ? { command: 'remove_item', args: { key } } : NONE;
    if (any(rest, L.qty) && qty !== undefined && caseItems.has(key) && !findings.has(key)) return { command: 'change_qty', args: { key, qty } };
    const acceptCue = any(rest, L.accept);
    const addCue = any(rest, L.add);
    const extra = { ...(urgency ? { urgency } : {}), ...(qty !== undefined ? { qty } : {}) };
    if (findings.has(key) && (acceptCue || addCue || urgency !== undefined || qty !== undefined)) return { command: 'accept', args: { key, ...extra } };
    if (addCue && !caseItems.has(key)) return { command: 'add_item', args: { key, ...extra } };
    return NONE;
  }
  // 5. No item named.
  if (exact(norm, L.discard)) return { command: 'discard', args: {} };
  if (exact(norm, ['dismiss'])) return { command: 'dismiss', args: {} };
  if (exact(norm, ['remove'])) return { command: 'remove_item', args: {} };
  const bare = strip(norm, L.accept, L.urgent, L.canWait, L.qty, [...QTY_WORDS.keys()], norm.split(' ').filter((t) => /^[0-9०-९]{1,2}$/u.test(t)));
  if (any(norm, L.accept) && bare === '' && !exact(norm, ['ok', 'okay', 'yes', 'சரி', 'ஓகே'])) return { command: 'accept', args: { ...(urgency ? { urgency } : {}), ...(qty !== undefined ? { qty } : {}) } };
  if (exact(norm, ['accept', 'எடுத்துக்கோ', 'எடுத்துக்கலாம்'].map(normCommand))) return { command: 'accept', args: {} };
  if (urgency !== undefined && strip(norm, L.urgent, L.canWait, ['பார்க்கலாம்', 'பண்ணு', 'போடு'].map(normCommand)) === '') return { command: 'set_urgency', args: { urgency } };
  if (qty !== undefined && strip(norm, L.qty, [...QTY_WORDS.keys()], norm.split(' ').filter((t) => /^[0-9०-९]{1,2}$/u.test(t))) === '') return { command: 'set_qty', args: { qty } };
  return navigation(norm);
}

/** Tabs, receipt, next and back: pure navigation. */
function navigation(norm: string): ParseResult {
  if (exact(norm, L.next)) return { command: 'next', args: {} };
  if (exact(norm, L.back)) return { command: 'back', args: {} };
  const core = strip(norm, L.fillers);
  if (core && exact(core, L.receipt)) return { command: 'open_receipt', args: {} };
  for (const t of TAB_WORDS) if (core && exact(core, t.words)) return { command: 'go_tab', args: { tab: t.tab } };
  return NONE;
}

function parseCustomer(norm: string, ctx: CommandContext): ParseResult {
  const words = norm.split(' ');
  // Confirm-like words never confirm (GL-1, GL-2): the answer is "tap the green button".
  if (any(norm, ['confirm', 'approve', 'decline', 'पक्का', 'मंज़ूर', 'मंजूर'].map(normCommand))) return { command: 'refuse_confirm', args: {} };
  if (any(norm, L.sendHi)) return { command: 'send_question', args: {} };
  const numbers = findNumbers(norm);
  if (numbers.length > 0 && any(norm, L.budget)) {
    const rupees = numbers[0]!.value;
    if (!Number.isInteger(rupees) || rupees < 1 || rupees > MAX_BUDGET_RUPEES) return NONE;
    return { command: 'budget', args: { amount_paise: rupees * 100 } };
  }
  if (words.length <= 4 && L.confirmLike.some((w) => norm === w || norm.startsWith(`${w} `))) return { command: 'refuse_confirm', args: {} };
  const keys = keysIn(norm, aliasesOf(ctx.items));
  if (any(norm, L.replay)) return { command: 'replay', args: keys.length === 1 ? { key: keys[0]! } : {} };
  if (exact(norm, L.next)) return { command: 'next', args: {} };
  if (exact(norm, L.back)) return { command: 'back', args: {} };
  if (exact(norm, L.en) || exact(strip(norm, ['में', 'mein', 'in', 'दिखाओ'].map(normCommand)), L.en)) return { command: 'locale', args: { locale: 'en' } };
  if (exact(norm, L.hi) || exact(strip(norm, ['में', 'mein', 'in', 'दिखाओ'].map(normCommand)), L.hi)) return { command: 'locale', args: { locale: 'hi' } };
  if (any(norm, L.options) || keys.length > 0) return { command: 'choose', args: { keys } };
  if (any(norm, L.ask) && words.length <= 4) return { command: 'ask', args: {} };
  return NONE;
}

// ---------------------------------------------------------------- DEC-300: the urgency words of a spoken command

const URGENCY_NEGATION = N(['இல்லை', 'இல்ல', 'வேண்டாம்', 'வேணாம்', 'தேவையில்லை', 'தேவை இல்லை', 'not', 'no need', 'illa', 'नहीं', 'नही']);

/**
 * The urgency a spoken command states and the exact list word that states it (the server records the command as a
 * mechanic turn and the engine checks the word against it, GL-10). Conservative: none when the command negates
 * ("அவசரம் இல்லை") or says both urgent and can-wait.
 */
export function spokenUrgency(text: string): { readonly urgency: 'urgent' | 'can_wait'; readonly phrase: string } | null {
  const norm = normCommand(text);
  if (!norm || any(norm, URGENCY_NEGATION)) return null;
  const longest = (list: readonly string[]) => [...list].sort((a, b) => b.length - a.length).find((p) => hasPhrase(norm, p));
  const urgent = longest(L.urgent);
  const later = longest(L.canWait);
  if (urgent && later) return null;
  if (urgent) return { urgency: 'urgent', phrase: urgent };
  if (later) return { urgency: 'can_wait', phrase: later };
  return null;
}
