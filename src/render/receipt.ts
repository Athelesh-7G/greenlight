// Decision Receipt (B4, PLAN 10). Pure: everything is recomputed by folding the ledger events with the real engine;
// no stored summary is trusted. Money appears only as ledger values through formatRupees (GL-9). The same module runs
// on the server (API, trace) and in the browser (/verify), so it imports nothing from Node.
// Tamil strings reviewed by a native Tamil speaker (the maintainer); Hindi strings reviewed by a native Hindi speaker.
import { apply } from '../engine/apply.ts';
import { EventSchema, type EngineEvent } from '../engine/events.ts';
import type { Lang, RateCard } from '../engine/rate-card.ts';
import { initialState, type CaseState, type Item } from '../engine/state.ts';
import { lineTotal } from '../engine/money.ts';
import { summary, type SummaryLine } from '../engine/summary.ts';
import { canonicalJson, CHAIN_ALGORITHM, GENESIS_HASH, type ChainLine } from '../ledger/verify-core.ts';
import { formatRupees } from './numbers.ts';
import { labelIn, teString, type CustomerLang } from './telugu.ts';

export const RECEIPT_FORMAT = 'greenlight-receipt/1';

export interface Names {
  readonly en: string;
  readonly hi: string;
  readonly ta: string;
  /** Lane T: only on a Telugu case's lines, from the Telugu label table (never from translation). */
  readonly te?: string;
}
/** A name in a customer language; English when the record has none in that language. */
export const nameIn = (n: Names, lang: CustomerLang): string => n[lang] ?? n.en;

export interface ReceiptLine {
  readonly item_id: string;
  readonly key: string;
  readonly names: Names;
  readonly version: number;
  readonly qty: number;
  readonly unit_price_paise: number;
  readonly line_total_paise: number;
  readonly price_source: 'rate_card' | 'mechanic_typed';
  /** Only when the mechanic stated it (from his transcript or a tap); null otherwise. */
  readonly urgency: 'urgent' | 'can_wait' | null;
  readonly confirmed_at: string | null;
  readonly selection_id: string | null;
  readonly confirm_event_id: string | null;
}

export type Change =
  | { readonly kind: 'price'; readonly from_paise: number; readonly to_paise: number }
  | { readonly kind: 'qty'; readonly from_qty: number; readonly to_qty: number }
  | { readonly kind: 'removed' }
  | { readonly kind: 'other' };

export interface ApprovalRecord {
  readonly item_id: string;
  readonly key: string;
  readonly names: Names;
  readonly version: number;
  readonly qty: number;
  readonly unit_price_paise: number;
  readonly line_total_paise: number;
  readonly selection_id: string;
  readonly confirm_event_id: string;
  readonly confirmed_at: string;
  readonly actor: 'customer';
  readonly source: 'tap';
  readonly status: 'current' | 'voided';
  readonly voided: { readonly at: string; readonly event_id: string; readonly reason: 'edited' | 'removed'; readonly change: Change } | null;
}

export interface ConfirmationRecord {
  readonly confirm_event_id: string;
  readonly selection_id: string;
  readonly at: string;
  readonly actor: 'customer';
  readonly source: 'tap';
  readonly total_paise: number;
  readonly item_ids: readonly string[];
}

export interface Verification {
  readonly ledger_length: number;
  readonly head_hash: string;
  readonly record_code: string;
  readonly genesis_hash: string;
  readonly algorithm: string;
}

export interface Receipt {
  readonly case_id: string;
  readonly case_short_id: string;
  readonly garage_name: string | null;
  readonly vehicle_label: string | null;
  readonly customer_name: string | null;
  readonly customer_language: CustomerLang;
  readonly generated_at: string;
  readonly generated_at_ist: string;
  readonly ledger_length: number;
  readonly authorised: readonly ReceiptLine[];
  readonly total_paise: number;
  readonly budget: { readonly budget_paise: number; readonly fits: boolean } | null;
  readonly later: readonly ReceiptLine[];
  readonly declined: readonly ReceiptLine[];
  readonly pending: readonly ReceiptLine[];
  readonly history: readonly ApprovalRecord[];
  readonly confirmations: readonly ConfirmationRecord[];
  readonly verification: Verification;
  readonly disclaimer: Names;
  readonly draft_languages: readonly ['hi', 'ta'];
}

export interface ReceiptExport {
  readonly format: typeof RECEIPT_FORMAT;
  readonly receipt: Receipt;
  readonly events: readonly ChainLine[];
}

export class ReceiptError extends Error {
  readonly code: 'NO_CONFIRMATION' | 'EMPTY_LEDGER' | 'REPLAY_FAILED';
  constructor(code: ReceiptError['code'], message: string) {
    super(message);
    this.name = 'ReceiptError';
    this.code = code;
  }
}

// ---------------- wording (en, hi, ta) ----------------

export const DISCLAIMER: Names = {
  en: 'This is a tamper-evident record of what the customer authorised by tapping Confirm. If an entry were changed after the fact, verification fails. Removing the most recent entries cannot be detected without an external reference. It is not a bill, an invoice, a contract or proof of payment.',
  hi: 'यह एक छेड़छाड़-सूचक रिकॉर्ड है कि ग्राहक ने "पक्का करें" दबाकर क्या मंज़ूर किया। अगर बाद में किसी प्रविष्टि को बदला जाए, तो जाँच विफल हो जाती है। सबसे नई प्रविष्टियाँ हटाने का पता किसी बाहरी संदर्भ के बिना नहीं चल सकता। यह बिल, इनवॉइस, अनुबंध या भुगतान का प्रमाण नहीं है।',
  ta: 'இது வாடிக்கையாளர் "உறுதி செய்" அழுத்தி எதை அங்கீகரித்தார் என்பதற்கான, மாற்றம் கண்டறியக்கூடிய பதிவு. ஒரு பதிவு பின்னர் மாற்றப்பட்டால், சரிபார்ப்பு தோல்வியடையும். மிகச் சமீபத்திய பதிவுகள் நீக்கப்பட்டால், வெளிப்புறக் குறிப்பு இல்லாமல் அதைக் கண்டறிய முடியாது. இது பில், இன்வாய்ஸ், ஒப்பந்தம் அல்லது பணம் செலுத்தியதற்கான சான்று அல்ல.',
};

export const PRIVACY_NOTICE: Names = {
  en: 'The record file contains the conversation text. Share it only with people you trust.',
  hi: 'रिकॉर्ड फ़ाइल में बातचीत का लिखा हुआ पाठ है। इसे उन्हीं लोगों से साझा करें जिन पर आप भरोसा करते हैं।',
  ta: 'பதிவுக் கோப்பில் உரையாடலின் எழுத்து வடிவம் உள்ளது. நீங்கள் நம்பும் நபர்களிடம் மட்டும் பகிருங்கள்.',
};

type Fn1 = (a: string) => string;
type Fn2 = (a: string, b: string) => string;
interface Wording {
  readonly title: string;
  readonly receipt: string;
  readonly case_label: string;
  readonly vehicle: string;
  readonly made: Fn1;
  readonly confirmed_heading: string;
  readonly total: string;
  readonly budget_fits: Fn1;
  readonly budget_over: Fn1;
  readonly later: string;
  readonly declined: string;
  readonly pending: string;
  readonly history: string;
  readonly rate_card: string;
  readonly mechanic_typed: string;
  readonly urgent: string;
  readonly can_wait: string;
  readonly each: string;
  readonly confirmed_at: Fn1;
  readonly history_confirmed: Fn2;
  readonly voided_price: Fn2;
  readonly voided_qty: Fn2;
  readonly voided_removed: Fn1;
  readonly voided_other: Fn1;
  readonly updated_record: Fn1;
  readonly someone: string;
  readonly check_sentence: string;
  readonly technical: string;
  readonly t_entries: string;
  readonly t_code: string;
  readonly t_head: string;
  readonly t_genesis: string;
  readonly t_method: string;
  readonly share_intro: string;
  readonly share_total: string;
  readonly share_later: string;
  readonly share_pending: string;
  readonly share_code: string;
  readonly share_end: string;
  readonly list_sep: string;
  readonly a_print: string;
  readonly a_share: string;
  readonly a_copy: string;
  readonly a_copied: string;
  readonly a_download: string;
  readonly a_verify: string;
  readonly a_back: string;
  readonly a_working: string;
  readonly a_error: string;
  readonly a_loading: string;
  readonly none_yet: string;
  readonly draft_note: string;
  readonly sealed: string;
  readonly approved_by: string;
  readonly fingerprint: string;
  readonly copy_fp: string;
  readonly fp_copied: string;
  readonly check_fp: string;
  readonly short_note: string;
}

const RECEIPT_BASE: Readonly<Record<Lang, Wording>> = {
  en: {
    title: 'Greenlight record',
    receipt: 'Receipt',
    case_label: 'Case',
    vehicle: 'Vehicle',
    made: (t) => `Made ${t}`,
    confirmed_heading: 'Confirmed work',
    total: 'Total',
    budget_fits: (b) => `Budget ${b}: the total fits`,
    budget_over: (b) => `Budget ${b}: the total is over the budget`,
    later: 'Later',
    declined: 'Not doing',
    pending: 'Needs confirming again (not in the total)',
    history: 'Approval history',
    rate_card: 'rate card',
    mechanic_typed: 'mechanic typed',
    urgent: 'Mechanic said: urgent',
    can_wait: 'Mechanic said: can wait',
    each: 'each',
    confirmed_at: (t) => `Confirmed ${t} by customer tap`,
    history_confirmed: (what, t) => `${what} confirmed ${t} by customer tap`,
    voided_price: (t, p) => `, voided ${t} when price changed to ${p}`,
    voided_qty: (t, q) => `, voided ${t} when quantity changed to ${q}`,
    voided_removed: (t) => `, voided ${t} when the item was removed`,
    voided_other: (t) => `, voided ${t} when the item details changed`,
    updated_record: (name) => `Updated record: ${name} needs to confirm again`,
    someone: 'the customer',
    check_sentence: 'Anyone can check this record at /verify',
    technical: 'Technical details',
    t_entries: 'Entries in the record',
    t_code: 'Record code',
    t_head: 'Head hash',
    t_genesis: 'Genesis hash',
    t_method: 'Method',
    share_intro: 'Greenlight record: work confirmed by tap — ',
    share_total: 'Total',
    share_later: 'Later:',
    share_pending: 'Waiting to be confirmed again:',
    share_code: 'Record code',
    share_end: '.',
    list_sep: '; ',
    a_print: 'Print or save as PDF',
    a_share: 'Share on WhatsApp',
    a_copy: 'Copy summary',
    a_copied: 'Copied',
    a_download: 'Download record (.json)',
    a_verify: 'Verify this record',
    a_back: 'Back',
    a_working: 'Working…',
    a_error: 'Something went wrong. Try again.',
    a_loading: 'Loading the receipt…',
    none_yet: 'Nothing has been confirmed yet. The receipt appears after the customer taps Confirm.',
    draft_note: '',
    sealed: 'Record sealed',
    approved_by: "Approved by the customer's own confirm tap",
    fingerprint: 'Fingerprint',
    copy_fp: 'Copy fingerprint',
    fp_copied: 'Fingerprint copied',
    check_fp: 'Check it at /verify',
    short_note: 'A tamper-evident record of what was approved. Not a bill or a contract.',
  },
  hi: {
    title: 'Greenlight रिकॉर्ड',
    receipt: 'रसीद',
    case_label: 'केस',
    vehicle: 'गाड़ी',
    made: (t) => `बनाया गया: ${t}`,
    confirmed_heading: 'पक्का किया गया काम',
    total: 'कुल',
    budget_fits: (b) => `बजट ${b}: कुल रकम बजट के अंदर है`,
    budget_over: (b) => `बजट ${b}: कुल रकम बजट से ज़्यादा है`,
    later: 'बाद में',
    declined: 'नहीं करवाना',
    pending: 'फिर से पक्का करना है (कुल में शामिल नहीं)',
    history: 'मंज़ूरी का इतिहास',
    rate_card: 'रेट कार्ड से',
    mechanic_typed: 'मैकेनिक ने लिखा',
    urgent: 'मैकेनिक ने कहा: अर्जेंट',
    can_wait: 'मैकेनिक ने कहा: रुक सकता है',
    each: 'प्रति नग',
    confirmed_at: (t) => `${t} पर ग्राहक ने टैप करके पक्का किया`,
    history_confirmed: (what, t) => `${what}: ${t} पर ग्राहक ने टैप करके पक्का किया`,
    voided_price: (t, p) => `; ${t} पर रद्द, क्योंकि कीमत ${p} हो गई`,
    voided_qty: (t, q) => `; ${t} पर रद्द, क्योंकि संख्या ${q} हो गई`,
    voided_removed: (t) => `; ${t} पर रद्द, क्योंकि काम हटा दिया गया`,
    voided_other: (t) => `; ${t} पर रद्द, क्योंकि काम का ब्योरा बदल गया`,
    updated_record: (name) => `अपडेट किया गया रिकॉर्ड: ${name} को फिर से पक्का करना है`,
    someone: 'ग्राहक',
    check_sentence: 'इस रिकॉर्ड को कोई भी /verify पर जाँच सकता है',
    technical: 'तकनीकी जानकारी',
    t_entries: 'रिकॉर्ड में प्रविष्टियाँ',
    t_code: 'रिकॉर्ड कोड',
    t_head: 'आख़िरी हैश',
    t_genesis: 'शुरुआती हैश',
    t_method: 'तरीका',
    share_intro: 'Greenlight रिकॉर्ड: टैप से पक्का किया गया काम — ',
    share_total: 'कुल',
    share_later: 'बाद में:',
    share_pending: 'फिर से पक्का होना बाकी:',
    share_code: 'रिकॉर्ड कोड',
    share_end: '।',
    list_sep: '; ',
    a_print: 'प्रिंट करें या PDF सेव करें',
    a_share: 'WhatsApp पर भेजें',
    a_copy: 'सारांश कॉपी करें',
    a_copied: 'कॉपी हो गया',
    a_download: 'रिकॉर्ड डाउनलोड करें (.json)',
    a_verify: 'इस रिकॉर्ड की जाँच करें',
    a_back: 'वापस',
    a_working: 'हो रहा है…',
    a_error: 'कुछ गड़बड़ हुई। फिर से कोशिश करें।',
    a_loading: 'रसीद खुल रही है…',
    none_yet: 'अभी कुछ पक्का नहीं हुआ है। ग्राहक के "पक्का करें" दबाने के बाद रसीद दिखेगी।',
    draft_note: 'हिंदी पाठ ड्राफ़्ट है; मूल वक्ता से जाँच बाकी है।',
    sealed: 'रिकॉर्ड सील हुआ',
    approved_by: 'ग्राहक के अपने "पक्का करें" टैप से मंज़ूर',
    fingerprint: 'फ़िंगरप्रिंट',
    copy_fp: 'फ़िंगरप्रिंट कॉपी करें',
    fp_copied: 'फ़िंगरप्रिंट कॉपी हो गया',
    check_fp: '/verify पर जाँचें',
    short_note: 'मंज़ूर किए गए काम का छेड़छाड़-सूचक रिकॉर्ड। यह बिल या अनुबंध नहीं है।',
  },
  ta: {
    title: 'Greenlight பதிவு',
    receipt: 'ரசீது',
    case_label: 'கேஸ்',
    vehicle: 'வண்டி',
    made: (t) => `உருவாக்கப்பட்டது: ${t}`,
    confirmed_heading: 'உறுதி செய்யப்பட்ட வேலை',
    total: 'மொத்தம்',
    budget_fits: (b) => `பட்ஜெட் ${b}: மொத்தம் பட்ஜெட்டுக்குள் உள்ளது`,
    budget_over: (b) => `பட்ஜெட் ${b}: மொத்தம் பட்ஜெட்டை விட அதிகம்`,
    later: 'பிறகு',
    declined: 'வேண்டாம்',
    pending: 'மீண்டும் உறுதி செய்ய வேண்டும் (மொத்தத்தில் சேர்க்கப்படவில்லை)',
    history: 'அங்கீகார வரலாறு',
    rate_card: 'விலைப் பட்டியலிலிருந்து',
    mechanic_typed: 'மெக்கானிக் உள்ளிட்டது',
    urgent: 'மெக்கானிக் சொன்னது: அவசரம்',
    can_wait: 'மெக்கானிக் சொன்னது: காத்திருக்கலாம்',
    each: 'ஒன்றுக்கு',
    confirmed_at: (t) => `${t} மணிக்கு வாடிக்கையாளர் தட்டி உறுதி செய்தார்`,
    history_confirmed: (what, t) => `${what}: ${t} மணிக்கு வாடிக்கையாளர் தட்டி உறுதி செய்தார்`,
    voided_price: (t, p) => `; விலை ${p} ஆக மாறியதால் ${t} மணிக்கு ரத்தானது`,
    voided_qty: (t, q) => `; எண்ணிக்கை ${q} ஆக மாறியதால் ${t} மணிக்கு ரத்தானது`,
    voided_removed: (t) => `; வேலை நீக்கப்பட்டதால் ${t} மணிக்கு ரத்தானது`,
    voided_other: (t) => `; வேலை விவரம் மாறியதால் ${t} மணிக்கு ரத்தானது`,
    updated_record: (name) => `புதுப்பிக்கப்பட்ட பதிவு: ${name} மீண்டும் உறுதி செய்ய வேண்டும்`,
    someone: 'வாடிக்கையாளர்',
    check_sentence: 'இந்தப் பதிவை யார் வேண்டுமானாலும் /verify இல் சரிபார்க்கலாம்',
    technical: 'தொழில்நுட்ப விவரங்கள்',
    t_entries: 'பதிவில் உள்ள உள்ளீடுகள்',
    t_code: 'பதிவுக் குறியீடு',
    t_head: 'கடைசி ஹாஷ்',
    t_genesis: 'தொடக்க ஹாஷ்',
    t_method: 'முறை',
    share_intro: 'Greenlight பதிவு: தட்டி உறுதி செய்த வேலை — ',
    share_total: 'மொத்தம்',
    share_later: 'பிறகு:',
    share_pending: 'மீண்டும் உறுதி செய்யக் காத்திருக்கிறது:',
    share_code: 'பதிவுக் குறியீடு',
    share_end: '.',
    list_sep: '; ',
    a_print: 'அச்சிடு அல்லது PDF ஆக சேமி',
    a_share: 'WhatsApp-இல் பகிர்',
    a_copy: 'சுருக்கத்தை நகலெடு',
    a_copied: 'நகலெடுக்கப்பட்டது',
    a_download: 'பதிவைப் பதிவிறக்கு (.json)',
    a_verify: 'இந்தப் பதிவைச் சரிபார்',
    a_back: 'பின்செல்',
    a_working: 'நடக்கிறது…',
    a_error: 'ஏதோ தவறு நடந்தது. மீண்டும் முயலுங்கள்.',
    a_loading: 'ரசீது திறக்கிறது…',
    none_yet: 'இன்னும் எதுவும் உறுதி செய்யப்படவில்லை. வாடிக்கையாளர் "உறுதி செய்" அழுத்திய பிறகு ரசீது வரும்.',
    draft_note: 'தமிழ் உரை வரைவு; தாய்மொழியாளர் சரிபார்ப்பு நிலுவையில் உள்ளது.',
    sealed: 'பதிவு முத்திரையிடப்பட்டது',
    approved_by: 'வாடிக்கையாளரின் சொந்த "உறுதி செய்" தட்டலால் அங்கீகரிக்கப்பட்டது',
    fingerprint: 'கைரேகைக் குறியீடு',
    copy_fp: 'குறியீட்டை நகலெடு',
    fp_copied: 'குறியீடு நகலெடுக்கப்பட்டது',
    check_fp: '/verify இல் சரிபார்க்கவும்',
    short_note: 'அங்கீகரிக்கப்பட்டதன் மாற்றம் கண்டறியக்கூடிய பதிவு. இது பில் அல்லது ஒப்பந்தம் அல்ல.',
  },
};

// Lane T (DEC-363): Telugu receipt wording from the Telugu strings table ("r.<key>"; functions use {a}/{b} placeholders
// in their English); anything not drafted, or not usable, stays English. Read at call time, so a reviewed table applies.
const TE_KEEP = new Set(['list_sep', 'share_end', 'draft_note']);
type Fn1x = (a: string) => string;
type Fn2x = (a: string, b: string) => string;
function teWording(): Wording {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(RECEIPT_BASE.en) as Array<[string, string | Fn1x | Fn2x]>) {
    if (typeof v === 'string') out[k] = TE_KEEP.has(k) || !v ? v : teString(`r.${k}`, v);
    else if (v.length <= 1) out[k] = (a: string) => teString(`r.${k}`, (v as Fn1x)('{a}'), { a });
    else out[k] = (a: string, b: string) => teString(`r.${k}`, (v as Fn2x)('{a}', '{b}'), { a, b });
  }
  return out as unknown as Wording;
}
/** The receipt's Telugu table keys with their English (drafting and review scripts). */
export function receiptTeluguSources(): Array<{ key: string; english: string }> {
  const list: Array<{ key: string; english: string }> = [];
  for (const [k, v] of Object.entries(RECEIPT_BASE.en) as Array<[string, string | Fn1x | Fn2x]>) {
    if (typeof v === 'string') {
      if (!TE_KEEP.has(k) && v) list.push({ key: `r.${k}`, english: v });
    } else list.push({ key: `r.${k}`, english: v.length <= 1 ? (v as Fn1x)('{a}') : (v as Fn2x)('{a}', '{b}') });
  }
  list.push({ key: 'r.disclaimer', english: DISCLAIMER.en }, { key: 'r.privacy', english: PRIVACY_NOTICE.en }, { key: 'r.ro_vehicle', english: 'Water purifier' }, { key: 'r.ro_urgent', english: 'Technician said: urgent' });
  return list;
}
export const RECEIPT_TEXT: Readonly<Record<CustomerLang, Wording>> = {
  ...RECEIPT_BASE,
  get te() {
    return teWording();
  },
};
/** The disclaimer and privacy notice in a customer language. */
export const disclaimerIn = (lang: CustomerLang): string => (lang === 'te' ? teString('r.disclaimer', DISCLAIMER.en) : DISCLAIMER[lang]);
export const privacyIn = (lang: CustomerLang): string => (lang === 'te' ? teString('r.privacy', PRIVACY_NOTICE.en) : PRIVACY_NOTICE[lang]);

// ---------------- time (IST = UTC+05:30, no Intl so output is identical everywhere) ----------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
function ist(iso: string): Date {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) throw new TypeError(`bad timestamp ${iso}`);
  return new Date(ms + 330 * 60_000);
}
const two = (n: number) => String(n).padStart(2, '0');
/** "18:38" (IST). */
export function istTime(iso: string): string {
  const d = ist(iso);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
/** "28 Nov 2026, 18:38 IST". */
export function istDateTime(iso: string): string {
  const d = ist(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${istTime(iso)} IST`;
}

// ---------------- building ----------------

function namesFor(card: RateCard | null, item: Pick<Item, 'key' | 'label'>, te = false): Names {
  const r = card?.items.find((i) => i.key === item.key);
  const n = r ? { en: r.labels.en, hi: r.labels.hi, ta: r.labels.ta } : { en: item.label, hi: item.label, ta: item.label };
  // Lane T: a Telugu case's lines carry the Telugu label-table name (English when the table has none).
  return te && r && card ? { ...n, te: labelIn(card, item.key, 'te') } : n;
}

function toLine(item: Item, l: SummaryLine, card: RateCard | null, te = false): ReceiptLine {
  const stated = item.urgency_source !== null && item.urgency !== 'unspecified' ? item.urgency : null;
  return {
    item_id: item.item_id,
    key: item.key,
    names: namesFor(card, item, te),
    version: item.version,
    qty: item.qty,
    unit_price_paise: item.unit_price_paise,
    line_total_paise: l.line_total_paise,
    price_source: item.price_source === 'rate_card' ? 'rate_card' : 'mechanic_typed',
    urgency: stated,
    confirmed_at: item.approval?.at ?? null,
    selection_id: l.selection_id,
    confirm_event_id: l.confirm_event_id,
  };
}

function changeBetween(before: Item, after: Item | undefined, removed: boolean): Change {
  if (removed || !after) return { kind: 'removed' };
  if (before.unit_price_paise !== after.unit_price_paise) return { kind: 'price', from_paise: before.unit_price_paise, to_paise: after.unit_price_paise };
  if (before.qty !== after.qty) return { kind: 'qty', from_qty: before.qty, to_qty: after.qty };
  return { kind: 'other' };
}

interface Folded {
  readonly state: CaseState;
  readonly history: ApprovalRecord[];
  readonly confirmations: ConfirmationRecord[];
}

/** Folds the events with the real engine, recording every approval and how it ended. Throws on an invalid event. */
function fold(events: readonly unknown[], card: RateCard | null): Folded {
  let state = initialState();
  const history: (ApprovalRecord & { status: 'current' | 'voided'; voided: ApprovalRecord['voided'] })[] = [];
  const open = new Map<string, number>();
  const confirmations: ConfirmationRecord[] = [];
  for (const raw of events) {
    const event: EngineEvent = EventSchema.parse(raw);
    const prev = state;
    state = apply(state, event);
    if (prev.seen_event_ids[event.event_id]) continue; // an idempotent duplicate changes nothing
    if (event.type === 'CUSTOMER_CONFIRM') {
      const p = event.payload;
      confirmations.push({ confirm_event_id: event.event_id, selection_id: p.selection_id, at: event.at, actor: event.actor, source: event.source, total_paise: p.total_paise, item_ids: p.items.map((i) => i.item_id) });
      for (const snap of p.items) {
        const item = state.items[snap.item_id]!;
        open.set(snap.item_id, history.length);
        history.push({
          item_id: snap.item_id,
          key: snap.key,
          names: namesFor(card, item, state.customer_language === 'te'),
          version: snap.version,
          qty: snap.qty,
          unit_price_paise: snap.unit_price_paise,
          line_total_paise: lineTotal(snap.qty, snap.unit_price_paise),
          selection_id: p.selection_id,
          confirm_event_id: event.event_id,
          confirmed_at: event.at,
          actor: 'customer',
          source: 'tap',
          status: 'current',
          voided: null,
        });
      }
    }
    if (event.type === 'ITEM_EDITED' || event.type === 'ITEM_REMOVED') {
      const id = event.payload.item_id;
      const before = prev.items[id];
      const idx = open.get(id);
      if (before?.state === 'APPROVED' && idx !== undefined) {
        const rec = history[idx]!;
        history[idx] = { ...rec, status: 'voided', voided: { at: event.at, event_id: event.event_id, reason: event.type === 'ITEM_REMOVED' ? 'removed' : 'edited', change: changeBetween(before, state.items[id], event.type === 'ITEM_REMOVED') } };
        open.delete(id);
      }
    }
  }
  return { state, history, confirmations };
}

/** Builds the receipt from full ledger lines. `card` supplies trilingual names (null: the item's own label). */
export function buildReceipt(lines: readonly ChainLine[], card: RateCard | null, now: string): Receipt {
  if (lines.length === 0) throw new ReceiptError('EMPTY_LEDGER', 'The record is empty.');
  let folded: Folded;
  try {
    folded = fold(lines.map((l) => l.event), card);
  } catch (err) {
    throw new ReceiptError('REPLAY_FAILED', `The record cannot be replayed: ${err instanceof Error ? err.message.slice(0, 200) : 'invalid event'}`);
  }
  const { state } = folded;
  if (folded.confirmations.length === 0) throw new ReceiptError('NO_CONFIRMATION', 'Nothing has been confirmed yet.');
  const s = summary(state);
  const line = (l: SummaryLine) => toLine(state.items[l.item_id]!, l, card, state.customer_language === 'te');
  const head = lines.at(-1)!.hash;
  const caseId = state.case_id ?? '';
  return {
    case_id: caseId,
    case_short_id: caseId.length <= 10 ? caseId : caseId.slice(0, 7),
    garage_name: state.garage_name,
    vehicle_label: state.vehicle_label,
    customer_name: state.customer_name,
    customer_language: state.customer_language,
    generated_at: now,
    generated_at_ist: istDateTime(now),
    ledger_length: lines.length,
    authorised: s.approved.map(line),
    total_paise: s.total_paise,
    budget: state.budget_paise === null ? null : { budget_paise: state.budget_paise, fits: s.total_paise <= state.budget_paise },
    later: s.deferred.map(line),
    declined: s.declined.map(line),
    pending: s.pending_reauth.map(line),
    history: folded.history,
    confirmations: folded.confirmations,
    verification: { ledger_length: lines.length, head_hash: head, record_code: head.slice(0, 8), genesis_hash: GENESIS_HASH, algorithm: CHAIN_ALGORITHM },
    disclaimer: DISCLAIMER,
    draft_languages: ['hi', 'ta'],
  };
}

export function buildExport(lines: readonly ChainLine[], card: RateCard | null, now: string): ReceiptExport {
  return { format: RECEIPT_FORMAT, receipt: buildReceipt(lines, card, now), events: lines.map((l) => ({ seq: l.seq, prev_hash: l.prev_hash, event: l.event, hash: l.hash })) };
}

// ---------------- rendering ----------------

const shortName = (n: string) => n.replace(/\s*\([^)]*\)\s*/g, ' ').trim();

function lineText(l: ReceiptLine, lang: CustomerLang): string {
  const w = RECEIPT_TEXT[lang];
  const qty = l.qty > 1 ? ` × ${l.qty} (${formatRupees(l.unit_price_paise)} ${w.each})` : '';
  return `${nameIn(l.names, lang)} v${l.version}${qty}: ${formatRupees(l.line_total_paise)}`;
}

export function historyText(h: ApprovalRecord, lang: CustomerLang): string {
  const w = RECEIPT_TEXT[lang];
  let out = w.history_confirmed(`${nameIn(h.names, lang)} v${h.version} ${formatRupees(h.line_total_paise)}`, istTime(h.confirmed_at));
  if (h.voided) {
    const t = istTime(h.voided.at);
    const c = h.voided.change;
    out += c.kind === 'price' ? w.voided_price(t, formatRupees(c.to_paise)) : c.kind === 'qty' ? w.voided_qty(t, String(c.to_qty)) : c.kind === 'removed' ? w.voided_removed(t) : w.voided_other(t);
  }
  return out;
}

/** DEC-236: the receipt noun for what was serviced, by the case's domain ("ro-" case IDs are the RO / water-purifier
 * service). Every other word is the same in both domains. */
const RO_SUBJECT: Readonly<Record<Lang, string>> = { en: 'Water purifier', hi: 'वॉटर प्यूरीफ़ायर', ta: 'வாட்டர் ப்யூரிஃபையர்' };
/** DEC-382: the RO receipt's urgency line, as given by native speakers of Hindi, Telugu and Tamil (the maintainer) on
 * 11 Dec 2026 (Telugu from the strings table, "r.ro_urgent"). */
export const RO_URGENT: Readonly<Record<Lang, string>> = { en: 'Technician said: urgent', hi: 'टेक्नीशियन ने कहा: अर्जेंट', ta: 'டெக்னீஷியன் சொன்னார்: அவசரம்' };
export function receiptWording(lang: CustomerLang, caseId: string): Wording {
  if (!caseId.startsWith('ro-')) return RECEIPT_TEXT[lang];
  const te = lang === 'te';
  return { ...RECEIPT_TEXT[lang], vehicle: te ? teString('r.ro_vehicle', RO_SUBJECT.en) : RO_SUBJECT[lang], urgent: te ? teString('r.ro_urgent', RO_URGENT.en) : RO_URGENT[lang] };
}

/** Plain-text rendering (print view, evidence, tests). The verification block is last, under the plain sentence. */
export function receiptText(r: Receipt, lang: CustomerLang): string {
  const w = receiptWording(lang, r.case_id);
  const out: string[] = [];
  out.push(w.title);
  out.push(`${w.case_label} ${r.case_short_id}${r.vehicle_label ? ` · ${w.vehicle} ${r.vehicle_label}` : ''}${r.garage_name ? ` · ${r.garage_name}` : ''}`);
  out.push(w.made(r.generated_at_ist));
  if (r.pending.length > 0) out.push('', w.updated_record(r.customer_name ?? w.someone));
  out.push('', w.confirmed_heading);
  for (const l of r.authorised) {
    const chips = [l.price_source === 'rate_card' ? w.rate_card : w.mechanic_typed, l.urgency === 'urgent' ? w.urgent : l.urgency === 'can_wait' ? w.can_wait : null, l.confirmed_at ? w.confirmed_at(istTime(l.confirmed_at)) : null].filter((x): x is string => x !== null);
    out.push(`  ${lineText(l, lang)} (${chips.join('; ')})`);
  }
  out.push(`${w.total} ${formatRupees(r.total_paise)}`);
  if (r.budget) out.push((r.budget.fits ? w.budget_fits : w.budget_over)(formatRupees(r.budget.budget_paise)));
  if (r.pending.length > 0) {
    out.push('', w.pending);
    for (const l of r.pending) out.push(`  ${lineText(l, lang)}`);
  }
  if (r.later.length > 0) out.push('', `${w.later}: ${r.later.map((l) => nameIn(l.names, lang)).join(w.list_sep)}`);
  if (r.declined.length > 0) out.push('', `${w.declined}: ${r.declined.map((l) => nameIn(l.names, lang)).join(w.list_sep)}`);
  out.push('', w.history);
  for (const h of r.history) out.push(`  ${historyText(h, lang)}`);
  out.push('', w.check_sentence);
  out.push(`${w.technical}:`);
  out.push(`  ${w.t_entries}: ${r.verification.ledger_length}`);
  out.push(`  ${w.t_code}: ${r.verification.record_code}`);
  out.push(`  ${w.t_head}: ${r.verification.head_hash}`);
  out.push(`  ${w.t_genesis}: ${r.verification.genesis_hash}`);
  out.push(`  ${w.t_method}: ${r.verification.algorithm}`);
  out.push('', disclaimerIn(lang));
  if (w.draft_note) out.push(w.draft_note);
  return out.join('\n');
}

/** One-paragraph share summary from templates + ledger values. */
export function shareText(r: Receipt, lang: CustomerLang): string {
  const w = RECEIPT_TEXT[lang];
  const name = (l: ReceiptLine) => (lang === 'en' ? shortName(l.names.en) : nameIn(l.names, lang));
  const items = r.authorised.map((l) => `${name(l)} ${formatRupees(l.line_total_paise)}`).join(w.list_sep);
  const parts = [`${w.share_intro}${items}${w.share_end}`, `${w.share_total} ${formatRupees(r.total_paise)}${w.share_end}`];
  if (r.pending.length > 0) parts.push(`${w.share_pending} ${r.pending.map((l) => `${name(l)} ${formatRupees(l.line_total_paise)}`).join(w.list_sep)}${w.share_end}`);
  if (r.later.length > 0) parts.push(`${w.share_later} ${r.later.map(name).join(w.list_sep)}${w.share_end}`);
  parts.push(`${w.share_code} ${r.verification.record_code}${w.share_end}`);
  return parts.join(' ');
}

/** Both languages when the customer's language is not English. */
export function shareMessage(r: Receipt): string {
  return r.customer_language === 'en' ? shareText(r, 'en') : `${shareText(r, r.customer_language)}\n\n${shareText(r, 'en')}`;
}

/** wa.me text link: no phone number, no server call. Trims items from the end if the link would exceed 1,500 chars. */
export function whatsappUrl(r: Receipt): string {
  const base = 'https://wa.me/?text=';
  let rr = r;
  let url = base + encodeURIComponent(shareMessage(rr));
  while (url.length >= 1500 && rr.authorised.length > 1) {
    rr = { ...rr, authorised: rr.authorised.slice(0, -1) };
    url = base + encodeURIComponent(shareMessage(rr));
  }
  return url;
}

// ---------------- printed summary check (/verify) ----------------

function coreOf(r: Receipt) {
  const l = (x: ReceiptLine) => [x.item_id, x.key, x.version, x.qty, x.unit_price_paise, x.line_total_paise, x.selection_id, x.confirm_event_id];
  return {
    case: r.case_id,
    authorised: r.authorised.map(l),
    total: r.total_paise,
    budget: r.budget,
    pending: r.pending.map(l),
    later: r.later.map((x) => x.item_id),
    declined: r.declined.map((x) => x.item_id),
    history: r.history.map((h) => [h.item_id, h.version, h.qty, h.unit_price_paise, h.confirm_event_id, h.status, h.voided?.event_id ?? null]),
    entries: r.verification.ledger_length,
    head: r.verification.head_hash,
  };
}

export interface PrintedCheck {
  readonly ok: boolean;
  readonly mismatches: readonly string[];
}

const FIELD_NAMES: Record<keyof ReturnType<typeof coreOf>, string> = {
  case: 'case id',
  authorised: 'confirmed items',
  total: 'total',
  budget: 'budget',
  pending: 'items waiting for a new confirmation',
  later: 'Later items',
  declined: 'declined items',
  history: 'approval history',
  entries: 'number of entries',
  head: 'record code',
};

/** Compares the printed receipt in a file with the one recomputed from its events. Any difference is reported. */
export function checkPrintedReceipt(printed: unknown, lines: readonly ChainLine[]): PrintedCheck {
  let recomputed: Receipt;
  try {
    recomputed = buildReceipt(lines, null, '2000-01-01T00:00:00.000Z');
  } catch (err) {
    return { ok: false, mismatches: [err instanceof Error ? err.message : 'the record cannot be replayed'] };
  }
  let p: ReturnType<typeof coreOf>;
  try {
    p = coreOf(printed as Receipt);
  } catch {
    return { ok: false, mismatches: ['the printed summary is missing or unreadable'] };
  }
  const want = coreOf(recomputed);
  const mismatches: string[] = [];
  for (const k of Object.keys(want) as (keyof typeof want)[]) {
    let same: boolean;
    try {
      same = canonicalJson(p[k] ?? null) === canonicalJson(want[k] ?? null);
    } catch {
      same = false;
    }
    if (!same) {
      const detail = k === 'total' && Number.isSafeInteger(p.total) && p.total >= 0 ? ` (printed ${formatRupees(p.total)}, record ${formatRupees(want.total)})` : k === 'entries' && Number.isSafeInteger(p.entries) ? ` (printed ${p.entries}, file holds ${want.entries})` : '';
      mismatches.push(`${FIELD_NAMES[k]} differs${detail}`);
    }
  }
  return { ok: mismatches.length === 0, mismatches };
}
