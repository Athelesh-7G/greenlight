// Voice commands (lane A, DEC-203; voice v2, DEC-305): a pure, deterministic grammar from a command transcript to
// commands. Rules only, no LLM (DEC-59). Same text and context always give the same result. The grammar never decides an
// approval, a send or a price: tap-only words resolve to `tap` (the client only highlights that real button), and a
// spoken price only PREPARES the typed field (GL-6, DEC-302). parseCommand reads one command; parseUtterance splits a
// multi-action line ("brake pad accept, chain accept, horn dismiss"), carries the item, and expands "accept all".
// Normalisation reuses normalizeForMatch; item names reuse keysIn (longest alias first); amounts reuse findNumbers.
import { normalizeForMatch } from '../engine/phrase.ts';
import { keysIn } from './findings.ts';
import { findNumbers } from './numbers.ts';

export type Role = 'mechanic' | 'customer';
export type Urgency = 'urgent' | 'can_wait' | 'unspecified';
export type MechanicScreen = 'list' | 'findings' | 'conversation' | 'session' | 'other';
export type CustomerScreen = 'items' | 'budget' | 'choose' | 'review' | 'done' | 'other';
export type CustomerSection = 'questions' | 'work' | 'budget' | 'choose' | 'receipt';
/** Workspace modules (data-module in GarageApp): what panel navigation can bring into view. */
export type Panel = 'findings' | 'items' | 'add' | 'conversation' | 'decision' | 'session' | 'log';
/** Tap-only controls (DEC-303): voice only highlights them. `decline` is not built (D4). */
export type TapTarget = 'send' | 'send-answer' | 'override' | 'create-link' | 'revoke-link' | 'delete-case' | 'login' | 'logout' | 'confirm' | 'decline' | 'send-question' | 'review';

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
  /** Mechanic: keys of the undecided findings on the case, one entry per finding (accept / dismiss targets). */
  readonly findings?: readonly string[];
  /** Mechanic: keys of the case's items (edit price / change quantity / remove targets). */
  readonly caseItems?: readonly string[];
}

export type Command =
  // mechanic
  | { readonly command: 'use_transcript'; readonly args: Record<string, never> }
  | { readonly command: 'discard'; readonly args: Record<string, never> }
  | { readonly command: 'accept'; readonly args: { readonly key?: string; readonly urgency?: Urgency; readonly qty?: number } }
  | { readonly command: 'accept_all'; readonly args: Record<string, never> }
  | { readonly command: 'add_item'; readonly args: { readonly key: string; readonly urgency?: Urgency; readonly qty?: number } }
  | { readonly command: 'add_more'; readonly args: { readonly key: string } }
  | { readonly command: 'set_urgency'; readonly args: { readonly urgency: Urgency } }
  | { readonly command: 'set_qty'; readonly args: { readonly qty: number } }
  | { readonly command: 'dismiss'; readonly args: { readonly key?: string } }
  | { readonly command: 'remove_item'; readonly args: { readonly key?: string } }
  | { readonly command: 'edit_price'; readonly args: { readonly key?: string; readonly rupees?: number } }
  | { readonly command: 'change_qty'; readonly args: { readonly key: string; readonly qty: number } }
  | { readonly command: 'translate_again'; readonly args: Record<string, never> }
  | { readonly command: 'check_translation'; readonly args: Record<string, never> }
  | { readonly command: 'apply_reason'; readonly args: Record<string, never> }
  | { readonly command: 'go_panel'; readonly args: { readonly panel: Panel } }
  | { readonly command: 'open_receipt'; readonly args: Record<string, never> }
  // customer
  | { readonly command: 'replay'; readonly args: { readonly key?: string; readonly what?: 'answer' | 'selection' } }
  | { readonly command: 'record_question'; readonly args: { readonly on: boolean } }
  | { readonly command: 'budget'; readonly args: { readonly amount_paise: number } }
  | { readonly command: 'choose'; readonly args: { readonly keys: readonly string[] } }
  | { readonly command: 'unchoose'; readonly args: { readonly keys: readonly string[] } }
  /** DEC-390: 'hi' = the customer's own language (Hindi or Telugu), 'en' = English, 'both' = both, 'next' = the next display choice. */
  | { readonly command: 'locale'; readonly args: { readonly locale: 'hi' | 'en' | 'both' | 'next' } }
  /** DEC-390: customer screen sections (navigation only: nothing is pressed that writes, approves or sends). */
  | { readonly command: 'go_section'; readonly args: { readonly section: CustomerSection } }
  // both
  | { readonly command: 'tap'; readonly args: { readonly target: TapTarget } }
  | { readonly command: 'next'; readonly args: Record<string, never> }
  | { readonly command: 'back'; readonly args: Record<string, never> }
  | { readonly command: 'undo'; readonly args: Record<string, never> }
  | { readonly command: 'stop_listening'; readonly args: Record<string, never> };

export type CommandId = Command['command'];
export type ParseResult = Command | { readonly none: true };
/** A whole utterance: its commands in spoken order (accept_all already expanded), or none. */
export type UtteranceResult = { readonly commands: readonly Command[] } | { readonly none: true };

export const NONE: ParseResult = Object.freeze({ none: true as const });

// ---------------------------------------------------------------- word lists (normalised at load)

/** Whole-utterance undo (there is no countdown to cancel any more, DEC-305): undo the last voice action. */
// DEC-409: Hindi phrases added for parity with Tamil are DRAFTS (not natively reviewed).
const UNDO = ['undo', 'undo that', 'undo it', 'cancel', 'cancel that', 'cancel it', 'வேண்டாம்', 'வேணாம்', 'வேண்டாம் அதை', 'அதை வேண்டாம்', 'அத வேண்டாம்', 'ரத்து', 'ரத்து பண்ணு', 'கேன்சல்', 'கேன்சல் பண்ணு', 'அன்டூ', 'vendam', 'venam', 'रद्द', 'रद्द करो', 'रद्द कर दो', 'अनडू', 'वापस लो', 'कैंसल', 'cancel karo', 'रद्द करें', 'अनडू करो', 'वापस कर दो', 'कैंसल करो'];
/** Stop the listening session. Never a bare "stop" / "நிறுத்து" (too easy to say in a garage). */
const STOP_LISTENING = ['stop listening', 'listening stop', 'stop the listening', 'listening off', 'stop voice', 'voice off', 'கேட்பதை நிறுத்து', 'கேட்பதை நிறுத்துங்க', 'கேக்கறத நிறுத்து', 'கேட்கறத நிறுத்து', 'listening நிறுத்து', 'सुनना बंद करो', 'सुनना बंद', 'सुनना बंद कीजिए', 'सुनना रोको', 'सुनना बंद कर दो'];

// Send words: never an action (DEC-203, DEC-303). "anuppu" alone must not reach Send-to-customer: it is highlighted.
const SEND_TA = ['anuppu', 'anupu', 'anuppunga', 'anuppidu', 'அனுப்பு', 'அனுப்புங்க', 'அனுப்பிடு', 'அனுப்பிடுங்க', 'அனுப்பவும்', 'send', 'send it', 'send to customer', 'send items', 'भेजो', 'भेज दो', 'भेजिए', 'भेज दीजिए', 'ग्राहक को भेजो'];
const SEND_ANSWER = ['send answer', 'send reply', 'send the answer', 'பதில் அனுப்பு', 'பதிலை அனுப்பு', 'reply anuppu', 'answer anuppu', 'जवाब भेजो', 'जवाब भेज दो'];
const TAP_PHRASES: ReadonlyArray<{ target: TapTarget; words: readonly string[] }> = [
  { target: 'override', words: ['override', 'send anyway', 'ஓவர்ரைடு', 'फिर भी भेजो'] },
  { target: 'create-link', words: ['create link', 'new link', 'make link', 'link create', 'லிங்க் உருவாக்கு', 'புது லிங்க்', 'लिंक बनाओ', 'नया लिंक'] },
  { target: 'revoke-link', words: ['revoke', 'revoke link', 'cancel link', 'லிங்க் ரத்து', 'लिंक रद्द करो'] },
  { target: 'delete-case', words: ['delete case', 'case delete', 'delete the case', 'கேஸ் அழி', 'केस हटाओ'] },
  { target: 'logout', words: ['logout', 'log out', 'sign out'] },
  { target: 'login', words: ['login', 'log in', 'sign in'] },
];

const USE_TRANSCRIPT = ['use this', 'use transcript', 'use the transcript', 'looks right', 'looks good', 'ok anuppu', 'சரியா இருக்கு', 'சரியாக இருக்கு', 'சரியா இருக்கு இத use பண்ணு', 'இத use பண்ணு', 'இதை use பண்ணு', 'இத யூஸ் பண்ணு', 'sariya irukku', 'accept the transcript', 'accept transcript', 'यह सही है', 'सही लिखा है', 'यही इस्तेमाल करो', 'इसे इस्तेमाल करो', 'ट्रांसक्रिप्ट इस्तेमाल करो', 'यह ठीक लिखा है'];
/** Applying a previewed reason translation is a voice action (DEC-303). */
const APPLY_REASON = ['use this translation', 'use translation', 'apply translation', 'apply the translation', 'இந்த translation use பண்ணு', 'இந்த translation போடு', 'இந்த மொழிபெயர்ப்பு போடு', 'இந்த மொழிபெயர்ப்பு use பண்ணு', 'இந்த translation', 'இந்த மொழிபெயர்ப்பு', 'यह अनुवाद इस्तेमाल करो', 'अनुवाद इस्तेमाल करो', 'यह अनुवाद लगाओ', 'अनुवाद लगाओ', 'यह अनुवाद', 'यह translation'];
const DISCARD = ['discard', 'delete', 'delete this', 'அழி', 'அழிச்சிடு', 'அழிச்சுடு', 'அழிக்கவும்', 'வேண்டாம் இது', 'இது வேண்டாம்', 'azhi', 'मिटाओ', 'मिटा दो', 'यह मिटाओ', 'इसे मिटाओ', 'यह नहीं चाहिए', 'डिलीट करो'];
const TRANSLATE = ['translate', 'translation', 'மொழிபெயர்', 'மொழிபெயர்ப்பு', 'டிரான்ஸ்லேட்', 'अनुवाद', 'अनुवाद करो', 'ट्रांसलेट'];
const AGAIN = ['again', 'திரும்ப', 'மறுபடி', 'மறுபடியும்', 'thirumba', 'marupadi', 'one more time', 'फिर से', 'दोबारा', 'एक बार और'];
const RETRANSLATE = ['retranslate', 're translate', 're-translate'];
const CHECK = ['check', 'செக்', 'சரிபார்', 'சரி பார்', 'चेक', 'जाँच', 'जांच करो'];

// Accept / add cues. "சேர்" and "add" add a new item when no finding of that item is waiting.
const ACCEPT = ['accept', 'ok', 'okay', 'yes', 'சரி', 'எடுத்துக்கோ', 'எடுத்துக்கலாம்', 'ஓகே', 'take it', 'edutthuko', 'eduthuko', 'பண்ணிக்கோ', 'ठीक है', 'ले लो', 'हाँ', 'ठीक', 'ओके'];
const ACCEPT_ALL = ['accept all', 'all accept', 'accept everything', 'எல்லாம் எடுத்துக்கோ', 'எல்லாத்தையும் எடுத்துக்கோ', 'எல்லாம் accept', 'எல்லாத்தையும் accept', 'எல்லாமே எடுத்துக்கோ', 'எல்லாம் சரி', 'सब ले लो', 'सब accept', 'सब ठीक है', 'सब मंज़ूर', 'सब ले लीजिए', 'सारे ले लो'];
const ADD = ['add', 'சேர்', 'சேரு', 'சேர்த்துக்கோ', 'சேர்த்துடு', 'போடு', 'போட்டுடு', 'போட்டுக்கோ', 'podu', 'new item', 'जोड़ो', 'डालो', 'जोड़ दो', 'डाल दो', 'नया आइटम', 'जोड़िए', 'डालिए'];
/** "one more of this item": qty + 1 when it is already on the case, otherwise add it. */
const ANOTHER = ['another', 'one more', 'இன்னொன்னு', 'இன்னொண்ணு', 'இன்னொரு', 'இன்னும் ஒன்னு', 'இன்னும் ஒண்ணு', 'மேலும்', 'மேலும் ஒன்று', 'एक और', 'और एक', 'innonnu', 'extra one', 'और एक भी', 'एक और भी', 'और भी', 'एक और चाहिए', 'एक और लगेगा'];
const DISMISS = ['dismiss', 'வேண்டாம்', 'வேணாம்', 'தேவையில்லை', 'தேவை இல்லை', 'vendam', 'venam', 'no need', 'not needed', 'नहीं चाहिए', 'ज़रूरत नहीं', 'ज़रूरत नहीं है', 'छोड़ दो'];
const REMOVE = ['remove', 'நீக்கு', 'எடுத்துடு', 'எடுத்துவிடு', 'take out', 'cancel', 'கேன்சல்', 'ரத்து', 'delete', 'அழி', 'हटाओ', 'हटा दो', 'निकालो', 'रद्द', 'निकाल दो', 'हटाइए'];
const PRICE = ['price', 'rate', 'cost', 'விலை', 'ரேட்', 'காசு', 'vilai', 'कीमत', 'दाम', 'रेट'];
const CHANGE = ['change', 'edit', 'மாத்து', 'மாற்று', 'மாத்தணும்', 'மாத்துங்க', 'மாற்றவும்', 'maathu', 'mathu', 'बदलो', 'बदल दो', 'बदलना है', 'बदलिए', 'एडिट करो'];
const QTY = ['qty', 'quantity', 'எண்ணிக்கை', 'எத்தனை', 'pieces', 'piece', 'nos', 'number', 'संख्या', 'कितने'];

// Urgency: a small, local copy of the extraction lists (findings.ts keeps its lists private), plus Hindi.
// DEC-397: English phrases an English-speaking mechanic uses ("right away", "next week").
const URGENT = ['urgent', 'urgently', 'immediately', 'right now', 'right away', 'today itself', 'asap', 'as soon as possible', 'அவசரம்', 'அவசரமா', 'இப்பவே', 'இப்போதே', 'உடனே', 'அர்ஜெண்ட்', 'அர்ஜென்ட்', 'ippave', 'ippove', 'udane', 'avasaram', 'तुरंत', 'अर्जेंट', 'अभी के अभी', 'जल्दी', 'अभी तुरंत', 'आज ही', 'फ़ौरन'];
const CAN_WAIT = ['can wait', 'later', 'next week', 'next month', 'next service', 'அப்புறம் பார்க்கலாம்', 'அப்புறம் பார்த்துக்கலாம்', 'அப்புறம்', 'அப்பறம்', 'அப்புறமா', 'அப்பறமா', 'பிறகு', 'appuram', 'apram', 'next time', 'बाद में', 'रुक सकता है', 'बाद में देखेंगे', 'बाद में करेंगे', 'अगली बार', 'अगली सर्विस में', 'रुक सकते हैं'];

const PANELS: ReadonlyArray<{ panel: Panel; words: readonly string[] }> = [
  { panel: 'conversation', words: ['questions', 'question', 'conversation', 'கேள்விகள்', 'கேள்வி', 'கேள்விங்க', 'kelvi', 'answers', 'सवाल', 'प्रश्न', 'सवाल जवाब'] },
  { panel: 'findings', words: ['findings', 'finding', 'problems', 'கண்டுபிடிப்புகள்', 'பிரச்சனைகள்', 'பிரச்சனை', 'ஃபைண்டிங்ஸ்', 'समस्याएँ', 'समस्या', 'खराबी', 'फाइंडिंग्स'] },
  { panel: 'items', words: ['repair items', 'items', 'repairs', 'work', 'repair list', 'பொருட்கள்', 'வேலை', 'ஐட்டம்', 'ஐட்டங்கள்', 'ரிப்பேர்', 'ரிப்பேர் ஐட்டம்', 'काम', 'मरम्मत', 'आइटम', 'आइटम्स', 'रिपेयर', 'मरम्मत का काम'] },
  { panel: 'add', words: ['add item', 'add items', 'add panel', 'add new', 'புதுசா சேர்', 'ஐட்டம் சேர்', 'आइटम जोड़ो', 'आइटम डालो'] },
  { panel: 'decision', words: ['authorised work', 'authorized work', 'authorised', 'authorized', 'approved', 'approved work', 'அனுமதி', 'ஒப்புதல்', 'அனுமதித்த வேலை', 'मंज़ूर काम', 'मंज़ूरी', 'मंज़ूर किया काम'] },
  { panel: 'session', words: ['customer link', 'link', 'session', 'phone', 'customer phone', 'லிங்க்', 'செஷன்', 'கஸ்டமர் லிங்க்', 'लिंक', 'ग्राहक लिंक', 'सेशन'] },
  { panel: 'log', words: ['log', 'conversation log', 'history', 'activity', 'பதிவு', 'பதிவுகள்', 'வரலாறு', 'லாக்', 'इतिहास', 'लॉग', 'गतिविधि', 'हिस्ट्री'] },
];
const RECEIPT = ['receipt', 'ரசீது', 'ரெசிப்ட்', 'रसीद', 'रिसीट'];
const GO_FILLERS = ['go to', 'go', 'open', 'show', 'tab', 'panel', 'காட்டு', 'போ', 'திற', 'திறந்து', 'பக்கம்', 'page', 'the', 'दिखाओ', 'खोलो', 'जाओ', 'पर जाओ', 'दिखाइए'];

const NEXT = ['next', 'அடுத்து', 'அடுத்தது', 'அடுத்த', 'aduthu', 'आगे', 'अगला', 'आगे चलो', 'aage', 'agla'];
const BACK = ['back', 'previous', 'go back', 'பின்னாடி', 'பின்னால', 'பின்னால்', 'முந்தைய', 'pinnadi', 'पीछे', 'वापस', 'वापस जाओ', 'peeche', 'wapas', 'vapas', 'पिछला'];

// Customer
const CONFIRM_LIKE = ['हाँ', 'हां', 'हा', 'ठीक है', 'ठीक', 'कर दो', 'करो', 'पक्का', 'पक्का है', 'confirm', 'ok', 'okay', 'yes', 'haan', 'han', 'theek hai', 'pakka', 'done', 'approve', 'मंज़ूर', 'मंजूर'];
const CONFIRM_ANY = ['confirm', 'approve', 'पक्का', 'मंज़ूर', 'मंजूर', 'कन्फर्म'];
const DECLINE = ['decline', 'नहीं', 'नही', 'no', 'मना', 'नामंज़ूर', 'मना कर दो'];
const SEND_HI = ['भेजो', 'भेज दो', 'भेजिए', 'भेज दीजिए', 'send', 'send question', 'bhejo', 'bhej do', 'सवाल भेजो'];
const SUBMIT = ['review', 'review these', 'submit', 'यही चाहिए', 'चुन लिया', 'आगे बढ़ो'];
const BUDGET = ['बजट', 'budget', 'मेरे पास', 'mere paas', 'रुपये', 'रुपए', 'रुपया', 'rupees', 'rs', '₹', 'तक', 'tak'];
const REPLAY = ['फिर से सुनाओ', 'फिर से', 'दोबारा', 'सुनाओ', 'सुनना है', 'play again', 'replay', 'play', 'listen', 'dobara', 'sunao', 'phir se', 'audio', 'hear', 'listen again', 'hear it again'];
/** DEC-390: "listen to my selection" plays the selection read-back. */
const SELECTION = ['selection', 'my selection', 'summary', 'the summary'];
const ANSWER = ['जवाब', 'उत्तर', 'answer', 'reply'];
const ASK = ['सवाल पूछना है', 'सवाल पूछना', 'सवाल', 'पूछना है', 'पूछना', 'ask', 'question', 'sawal', 'puchna', 'start recording', 'रिकॉर्ड करो', 'रिकॉर्डिंग शुरू', 'ask a question', 'record a question', 'record question', 'record', 'new question'];
const STOP_RECORDING = ['stop recording', 'recording stop', 'रिकॉर्डिंग बंद', 'रिकॉर्डिंग बंद करो', 'बस हो गया', 'हो गया', 'stop the recording', 'finish recording', 'end recording', 'recording done'];
const UNCHOOSE = ['हटाओ', 'हटा दो', 'नहीं चाहिए', 'remove', 'मत करो', 'untick', 'निकालो', 'deselect', 'unselect', 'take off'];
const OPTIONS = ['विकल्प', 'विकल्प दिखाओ', 'options', 'show options', 'choose', 'चुनना है', 'चुनो', 'चुनें', 'tick', 'टिक', 'टिक करो', 'select', 'pick'];
const LOCALE_EN = ['english', 'अंग्रेज़ी', 'अंग्रेजी', 'इंग्लिश', 'english only'];
const LOCALE_HI = ['hindi', 'हिंदी', 'हिन्दी', 'telugu', 'తెలుగు', 'hindi only', 'telugu only'];
/** DEC-390: the display choice with both languages, and "change language" (the next display choice). */
const LOCALE_BOTH = ['both', 'both languages', 'two languages', 'दोनों', 'दोनों भाषाएँ'];
const LOCALE_NEXT = ['language', 'change language', 'switch language', 'other language', 'भाषा', 'भाषा बदलो'];
/** Words around a language name ("switch to english", "हिंदी में दिखाओ"). */
const LOCALE_FILLERS = ['में', 'mein', 'in', 'दिखाओ', 'switch to', 'change to', 'switch', 'screen', 'show', 'show me', 'set', 'make it', 'to', 'the'];

// DEC-390: customer screen sections. ANY: a section by these words alone. WITH_GO: ambiguous words that name a section
// only with a go word ("go to question", "सवाल दिखाओ"; a bare "सवाल" still starts a question, a bare "brake pad का काम"
// still ticks the item).
const SECTION_ANY: ReadonlyArray<{ section: CustomerSection; words: readonly string[] }> = [
  { section: 'questions', words: ['questions', 'questions section', 'question section', 'questions and answers', 'सवाल जवाब', 'सवालों', 'सारे सवाल'] },
  { section: 'work', words: ['see all work', 'all work', 'all the work', 'see all', 'work list', 'repairs', 'repair items', 'all items', 'सारा काम', 'सब काम', 'सभी काम', 'पूरा काम'] },
  { section: 'budget', words: ['budget', 'set budget', 'my budget', 'set my budget', 'set a budget', 'change budget', 'budget section', 'बजट', 'बजट बताओ', 'बजट डालो'] },
  { section: 'choose', words: ['change selection', 'change my selection', 'change the selection', 'edit selection', 'चुनाव बदलो', 'चुनाव बदलना है'] },
  { section: 'receipt', words: ['receipt', 'open receipt', 'show receipt', 'my receipt', 'रसीद', 'रसीद दिखाओ'] },
];
const SECTION_WITH_GO: ReadonlyArray<{ section: CustomerSection; words: readonly string[] }> = [
  { section: 'questions', words: ['question', 'सवाल', 'प्रश्न'] },
  { section: 'work', words: ['work', 'items', 'the items', 'काम'] },
];
const SECTION_GO = ['go to', 'go', 'open', 'show', 'show me', 'take me to', 'scroll to', 'goto', 'tab', 'section', 'page', 'the', 'दिखाओ', 'खोलो', 'पर जाओ', 'पे जाओ', 'जाओ', 'पर चलो'];

/**
 * DEC-390: English command words as Saaras `transcribe` mode writes them in Devanagari or Telugu script ("लिसन", "ప్లే").
 * Customer side only, applied per token, never inside an item name. These are English words in another script, not
 * Hindi or Telugu command words (listed for native review in docs/VOICE-ENGLISH-SPELLINGS.md).
 */
export const ENGLISH_IN_SCRIPT: Readonly<Record<string, readonly string[]>> = {
  listen: ['लिसन', 'लिसेन', 'लिस्न', 'లిసెన్', 'లిజన్', 'లిసన్'],
  play: ['प्ले', 'ప్లే'],
  audio: ['ऑडियो', 'आडियो', 'ओडियो', 'ఆడియో'],
  again: ['अगेन', 'अगैन', 'అగైన్', 'అగేన్'],
  replay: ['रिप्ले', 'రీప్లే'],
  go: ['गो', 'గో'],
  to: ['टू', 'टु', 'టు', 'టూ'],
  question: ['क्वेश्चन', 'क्वेस्चन', 'क्वेशन', 'క్వశ్చన్', 'క్వెశ్చన్'],
  questions: ['क्वेश्चन्स', 'क्वेश्चंस', 'क्वेस्चन्स', 'క్వశ్చన్స్', 'క్వెశ్చన్స్'],
  back: ['బ్యాక్'],
  next: ['नेक्स्ट', 'నెక్స్ట్'],
  budget: ['బడ్జెట్'],
  receipt: ['रिसीट', 'रिसिप्ट', 'रिसीप्ट', 'రిసీట్', 'రిసిప్ట్'],
  work: ['वर्क', 'వర్క్'],
  open: ['ओपन', 'ఓపెన్'],
  show: ['शो', 'షో'],
  click: ['क्लिक', 'క్లిక్'],
  tap: ['टैप', 'ట్యాప్'],
  press: ['प्रेस', 'ప్రెస్'],
  button: ['बटन', 'బటన్'],
  the: ['द', 'दि', 'ద', 'ది'],
  stop: ['स्टॉप', 'स्टाप', 'స్టాప్'],
  recording: ['रिकॉर्डिंग', 'रिकार्डिंग', 'రికార్డింగ్'],
  record: ['रिकॉर्ड', 'रिकार्ड', 'రికార్డ్'],
  answer: ['आंसर', 'आन्सर', 'ఆన్సర్'],
  selection: ['सिलेक्शन', 'सेलेक्शन', 'సెలక్షన్', 'సెలెక్షన్'],
  change: ['चेंज', 'చేంజ్'],
  undo: ['అన్డూ'],
  english: ['ఇంగ్లీష్', 'ఇంగ్లిష్'],
  hindi: ['హిందీ'],
  language: ['लैंग्वेज', 'లాంగ్వేజ్'],
  listening: ['लिसनिंग', 'లిజనింగ్', 'లిసెనింగ్'],
  ask: ['आस्क', 'ఆస్క్'],
  see: ['सी', 'సీ'],
  all: ['ऑल', 'ఆల్'],
  select: ['सेलेक्ट', 'सिलेक्ट', 'సెలెక్ట్'],
  choose: ['चूज़', 'चूज', 'చూజ్'],
  remove: ['रिमूव', 'రిమూవ్'],
  confirm: ['కన్ఫర్మ్'],
  submit: ['सबमिट', 'సబ్మిట్'],
  decline: ['डिक्लाइन', 'డిక్లైన్'],
  send: ['सेंड', 'సెండ్'],
  review: ['रिव्यू', 'రివ్యూ'],
  items: ['आइटम्स', 'ఐటమ్స్'],
  options: ['ऑप्शन्स', 'ఆప్షన్స్'],
  please: ['प्लीज़', 'प्लीज', 'ప్లీజ్'],
  section: ['सेक्शन', 'సెక్షన్'],
  summary: ['समरी', 'సమ్మరీ'],
  my: ['माय', 'మై'],
};

// Quantities 1..20 spoken bare ("ரெண்டு"); findNumbers counts bare words under 10 only next to a count word.
const QTY_WORDS = new Map<string, number>(
  Object.entries({
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
    ஒன்னு: 1, ஒண்ணு: 1, ஒன்று: 1, ரெண்டு: 2, இரண்டு: 2, மூணு: 3, மூன்று: 3, நாலு: 4, நான்கு: 4, அஞ்சு: 5, ஐந்து: 5,
    ஆறு: 6, ஏழு: 7, எட்டு: 8, ஒம்பது: 9, ஒன்பது: 9, பத்து: 10, பதினொன்னு: 11, பதினொன்று: 11, பன்னெண்டு: 12, பன்னிரண்டு: 12,
    பதிமூணு: 13, பதிமூன்று: 13, பதினாலு: 14, பதினான்கு: 14, பதினஞ்சு: 15, பதினைந்து: 15, பதினாறு: 16, பதினேழு: 17, பதினெட்டு: 18,
    பத்தொம்பது: 19, பத்தொன்பது: 19, இருபது: 20,
    rendu: 2, moonu: 3, naalu: 4, anju: 5,
    तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, ग्यारह: 11, बारह: 12, तेरह: 13, चौदह: 14,
    पंद्रह: 15, सोलह: 16, सत्रह: 17, अठारह: 18, उन्नीस: 19, बीस: 20,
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
  undo: N(UNDO), stop: N(STOP_LISTENING), sendTa: N(SEND_TA), sendAnswer: N(SEND_ANSWER), use: N(USE_TRANSCRIPT), apply: N(APPLY_REASON), discard: N(DISCARD),
  translate: N(TRANSLATE), again: N(AGAIN), retranslate: N(RETRANSLATE), check: N(CHECK), accept: N(ACCEPT), acceptAll: N(ACCEPT_ALL), add: N(ADD), another: N(ANOTHER),
  dismiss: N(DISMISS), remove: N(REMOVE), price: N(PRICE), change: N(CHANGE), qty: N(QTY), urgent: N(URGENT), canWait: N(CAN_WAIT), receipt: N(RECEIPT),
  fillers: N(GO_FILLERS), next: N(NEXT), back: N(BACK), confirmLike: N(CONFIRM_LIKE), confirmAny: N(CONFIRM_ANY), decline: N(DECLINE), sendHi: N(SEND_HI),
  submit: N(SUBMIT), budget: N(BUDGET), replay: N(REPLAY), answer: N(ANSWER), ask: N(ASK), stopRec: N(STOP_RECORDING), unchoose: N(UNCHOOSE), options: N(OPTIONS),
  en: N(LOCALE_EN), hi: N(LOCALE_HI), both: N(LOCALE_BOTH), langNext: N(LOCALE_NEXT), localeFillers: N(LOCALE_FILLERS), selection: N(SELECTION), sectionGo: N(SECTION_GO),
};
const SECTION_ANY_N = SECTION_ANY.map((x) => ({ section: x.section, words: N(x.words) }));
const SECTION_GO_N = SECTION_WITH_GO.map((x) => ({ section: x.section, words: N(x.words) }));
const SCRIPT_TO_LATIN = new Map<string, string>(Object.entries(ENGLISH_IN_SCRIPT).flatMap(([en, forms]) => forms.map((f) => [normCommand(f), en] as const)));
const PANEL_WORDS = PANELS.map((p) => ({ panel: p.panel, words: N(p.words) }));
const TAP_WORDS = TAP_PHRASES.map((t) => ({ target: t.target, words: N(t.words) }));
/** A tap-only word in a long sentence is chat (or an injection), not a request: it is ignored, not highlighted. */
const TAP_MAX_WORDS = 6;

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
const wordCount = (norm: string) => (norm ? norm.split(' ').length : 0);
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
  // DEC-397: a negated urgency ("not urgent") states none, as the server's spokenUrgency already reads it.
  if (any(norm, URGENCY_NEGATION)) return undefined;
  if (any(norm, L.urgent)) return 'urgent';
  if (any(norm, L.canWait)) return 'can_wait';
  return undefined;
}

/** A spoken quantity 1..99: digits, a bare number word 1..20, or a number next to a count word. */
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

// ---------------------------------------------------------------- prices (prepare-only, GL-6)

export const MAX_PRICE_RUPEES = 99_999;
/** Colloquial Tamil and Hindi amounts findNumbers does not read ("நூத்தி அம்பது", "ரெண்டாயிரம்", "डेढ़ सौ"). */
const PRICE_WORDS: ReadonlyArray<readonly [string, number]> = [
  ['டேட் சௌ', 150], ['डेढ़ सौ', 150], ['ढाई सौ', 250], ['डेढ़ हज़ार', 1500], ['डेढ़ हजार', 1500], ['ढाई हज़ार', 2500], ['ढाई हजार', 2500],
  ['பத்தாயிரம்', 10000], ['ரெண்டாயிரம்', 2000], ['இரண்டாயிரம்', 2000], ['மூவாயிரம்', 3000], ['மூணாயிரம்', 3000], ['நாலாயிரம்', 4000],
  ['அஞ்சாயிரம்', 5000], ['ஐயாயிரம்', 5000], ['ஆறாயிரம்', 6000], ['ஏழாயிரம்', 7000], ['எட்டாயிரம்', 8000], ['ஒம்பதாயிரம்', 9000],
  ['ஆயிரத்தி', 1000], ['ஆயிரத்து', 1000], ['ஆயிரம்', 1000], ['தொள்ளாயிரம்', 900], ['எண்ணூறு', 800], ['எழுநூறு', 700], ['அறுநூறு', 600],
  ['அஞ்சுநூறு', 500], ['ஐநூறு', 500], ['நானூறு', 400], ['முன்னூறு', 300], ['எறநூறு', 200], ['இருநூறு', 200], ['ரெண்டுநூறு', 200], ['நூத்தி', 100],
  ['நூறு', 100], ['தொண்ணூறு', 90], ['எம்பது', 80], ['எண்பது', 80], ['எழுபது', 70], ['அறுபது', 60], ['அம்பது', 50], ['ஐம்பது', 50],
  ['நாப்பது', 40], ['நாற்பது', 40], ['முப்பது', 30], ['இருபது', 20], ['பத்து', 10],
];
const PRICE_TABLE = PRICE_WORDS.map(([w, v]) => [normCommand(w), v] as const).sort((a, b) => b[0].length - a[0].length);
const FRACTIONS = N(['डेढ़', 'ढाई']);
const UNITS_TA = new Map<string, number>([['ஒன்னு', 1], ['ரெண்டு', 2], ['மூணு', 3], ['நாலு', 4], ['அஞ்சு', 5], ['ஆறு', 6], ['ஏழு', 7], ['எட்டு', 8], ['ஒம்பது', 9]]);

/**
 * The rupee amount said with a price word, deterministically (never by a model): digits ("1,200", "₹450"), then the
 * shared number words (findNumbers: hi/en/ta), then a small colloquial table. 1..99,999, else undefined.
 */
export function priceIn(text: string): number | undefined {
  const ascii = text.replace(/[०-९]/gu, (d) => String('०१२३४५६७८९'.indexOf(d)));
  const digits = [...ascii.matchAll(/[0-9]{1,3}(?:,[0-9]{2,3})+|[0-9]+/gu)].map((m) => Number(m[0].replace(/,/g, '')));
  const ok = (n: number | undefined) => (n !== undefined && Number.isInteger(n) && n >= 1 && n <= MAX_PRICE_RUPEES ? n : undefined);
  // The largest number said is the amount ("2 chain price 400" -> 400); a quantity is never larger than a price here.
  if (digits.length > 0) return ok(Math.max(...digits));
  const norm = normCommand(text);
  // findNumbers reads "डेढ़ सौ" as 100: fractional Hindi amounts go to the table first.
  const words = FRACTIONS.some((f) => hasPhrase(norm, f)) ? [] : findNumbers(norm).filter((f) => f.value >= 1);
  if (words.length > 0) return ok(words.reduce((best, f) => (f.value > best ? f.value : best), 0));
  let total = 0;
  let rest = ` ${norm} `;
  for (const [w, v] of PRICE_TABLE) {
    while (rest.includes(w)) {
      total += v;
      rest = rest.replace(w, ' ');
    }
  }
  for (const tok of rest.split(' ')) total += UNITS_TA.get(tok) ?? 0;
  return total > 0 ? ok(total) : undefined;
}

// ---------------------------------------------------------------- the grammar

export function parseCommand(text: string, ctx: CommandContext): ParseResult {
  // DEC-310: edge fillers off first ("please", "from repair items", "பண்ணிரு", "कर दीजिए"); never an item, a number or
  // an action word, so the raw text stays a valid price source.
  const norm = tidy(prepared(text, ctx), ctx);
  if (!norm) return NONE;
  // More than 9 words and no action word at all: talk, not a command.
  if (wordCount(norm) > LONG_CHATTER && familiesIn(norm, ctx.role).length === 0) return NONE;
  // Two different actions said together without a pause word ("next back", "accept brake pad questions"): nothing.
  if (conflicting(norm, ctx)) return NONE;
  const first = exactParse(norm, ctx, text);
  return 'none' in first ? slotParse(norm, ctx, text) : first;
}

function exactParse(norm: string, ctx: CommandContext, raw: string): ParseResult {
  if (any(norm, L.stop)) return { command: 'stop_listening', args: {} };
  if (exact(norm, L.undo)) return { command: 'undo', args: {} };
  return ctx.role === 'mechanic' ? parseMechanic(norm, ctx, raw) : parseCustomer(norm, ctx);
}

// ---------------------------------------------------------------- DEC-310: tolerance (deterministic, no LLM)

/** A CLOSED list of words that may be dropped at the start or end of an utterance. */
export const EDGE_FILLERS: readonly string[] = [
  'please', 'now', 'okay', 'ok', 'then', 'from repair items', 'from the list', 'from the rate card', 'in repair items', 'to the list',
  'பண்ணு', 'பண்ணுங்க', 'பண்ணிடு', 'பண்ணிரு', 'வா', 'போ', 'कर दो', 'कर दीजिए', 'करो', 'कीजिए', 'दो',
];
const FILLERS = N(EDGE_FILLERS).sort((a, b) => b.length - a.length);
/** DEC-390: customer side only, words around a control's name ("click the listen button", "can you play the audio"). */
export const CUSTOMER_EDGE_FILLERS: readonly string[] = ['click', 'tap on', 'tap', 'press', 'the', 'button', 'the button', 'can you', 'could you', 'i want to', 'let me', 'just', 'hey'];
const CUSTOMER_FILLERS = [...FILLERS, ...N(CUSTOMER_EDGE_FILLERS)].sort((a, b) => b.length - a.length);

/**
 * normCommand, and for the customer (DEC-390) English command words written in Devanagari or Telugu script turned to
 * Latin, token by token, never inside an item name ("बैक टायर" stays an item). The mechanic's text is untouched.
 */
function prepared(text: string, ctx: CommandContext): string {
  const norm = normCommand(text);
  if (ctx.role !== 'customer' || !norm) return norm;
  const tokens = norm.split(' ');
  const inItem = covered(tokens, [aliasesOf(ctx.items).map((a) => a.alias)]);
  return normCommand(tokens.map((t, i) => (inItem.has(i) ? t : SCRIPT_TO_LATIN.get(t) ?? t)).join(' '));
}
const LONG_CHATTER = 9;
/** Words a slot-read command may carry besides its action word and item ("the next section", "go to the items"). */
const NEUTRAL = N(['section', 'screen', 'step', 'the', 'a', 'this', 'it', 'that', 'to', 'of', 'for', 'me', 'my', 'i', 'please', 'from', 'in', 'list', 'பகுதி', 'இந்த', 'அந்த', 'को', 'का', 'की', 'में', 'से', 'वाला', 'वाली']);
const SLOT_MAX_UNKNOWN = 3;

type Family = { readonly id: string; readonly words: readonly string[]; readonly tap?: true };
/** Action-word families per role. Words that read as one action together ("add another", "price change") share a family. */
const FAMILIES: Readonly<Record<Role, readonly Family[]>> = {
  mechanic: [
    { id: 'take', words: [...L.accept, ...L.acceptAll, ...L.add, ...L.another] },
    { id: 'drop', words: [...L.dismiss, ...L.remove, ...L.discard] },
    { id: 'price', words: [...L.price, ...L.change] },
    { id: 'qty', words: L.qty },
    { id: 'translate', words: [...L.translate, ...L.retranslate, ...L.check, ...L.apply, ...L.again] },
    { id: 'use', words: L.use },
    { id: 'next', words: L.next },
    { id: 'back', words: L.back },
    { id: 'panel', words: PANEL_WORDS.flatMap((p) => p.words) },
    { id: 'receipt', words: L.receipt },
    { id: 'undo', words: L.undo },
    { id: 'stop', words: L.stop },
    { id: 'send', words: [...L.sendTa, ...L.sendAnswer], tap: true },
    ...TAP_WORDS.map((t) => ({ id: `tap-${t.target}`, words: t.words, tap: true as const })),
  ],
  customer: [
    { id: 'confirm', words: [...L.confirmAny, ...L.confirmLike], tap: true },
    { id: 'decline', words: L.decline, tap: true },
    { id: 'send', words: L.sendHi, tap: true },
    { id: 'submit', words: L.submit, tap: true },
    { id: 'budget', words: L.budget },
    { id: 'replay', words: [...L.replay, ...L.answer] },
    { id: 'ask', words: L.ask },
    { id: 'stop-rec', words: L.stopRec },
    { id: 'unchoose', words: L.unchoose },
    { id: 'options', words: L.options },
    { id: 'next', words: L.next },
    { id: 'back', words: L.back },
    { id: 'locale', words: [...L.en, ...L.hi, ...L.both, ...L.langNext] },
    { id: 'section', words: SECTION_ANY_N.flatMap((x) => x.words) },
    { id: 'undo', words: L.undo },
    { id: 'stop', words: L.stop },
  ],
};
/** The action-word families present in an utterance. */
export function familiesIn(norm: string, role: Role): string[] {
  return FAMILIES[role].filter((f) => any(norm, f.words)).map((f) => f.id);
}
const tapFamily = (role: Role, id: string) => FAMILIES[role].some((f) => f.id === id && f.tap);

type Span = { readonly from: number; readonly to: number; readonly fams: readonly string[] };
/** Every word-aligned occurrence of each phrase in the lists, as token spans [from, to). */
function spansOf(tokens: readonly string[], lists: ReadonlyArray<{ readonly fam: string; readonly words: readonly string[] }>): Span[] {
  const out: Span[] = [];
  for (const { fam, words } of lists)
    for (const p of words) {
      const pt = p.split(' ');
      for (let i = 0; i + pt.length <= tokens.length; i += 1) if (pt.every((w, j) => tokens[i + j] === w)) out.push({ from: i, to: i + pt.length, fams: [fam] });
    }
  return out;
}
function covered(tokens: readonly string[], lists: readonly (readonly string[])[]): Set<number> {
  const out = new Set<number>();
  for (const sp of spansOf(tokens, lists.map((words) => ({ fam: '', words })))) for (let i = sp.from; i < sp.to; i += 1) out.add(i);
  return out;
}
/** Digits, the quantity words, and the small Hindi numbers findNumbers reads only next to a count word. */
const isNumberToken = (t: string) => /^[0-9०-९₹,]+$/u.test(t) || QTY_WORDS.has(t) || t === 'दो' || t === 'एक' || findNumbers(t).length > 0;

/**
 * Drops CLOSED-list fillers at the start and the end. Never dropped: an item name, a number or quantity, or an action
 * word of the speaker's role ("ok" accepts and "कर दो" confirms, so they stay). A longer filler may drop an action word
 * it wholly contains ("from repair items" is where the item is, not a request to open Repair items).
 */
export function tidy(norm: string, ctx: CommandContext): string {
  if (!norm) return norm;
  const tokens = norm.split(' ');
  const hard = new Set<number>();
  tokens.forEach((t, i) => isNumberToken(t) && hard.add(i));
  const anchors = readings(tokens, ctx);
  const removable = (from: number, f: readonly string[]) => {
    const to = from + f.length;
    if (!f.every((w, j) => tokens[from + j] === w)) return false;
    for (let i = from; i < to; i += 1) if (hard.has(i)) return false;
    // An action word overlapping the filler blocks it, unless the filler is longer and holds it entirely.
    return anchors.every((a) => a.to <= from || a.from >= to || (a.from >= from && a.to <= to && a.to - a.from < f.length));
  };
  let lo = 0;
  let hi = tokens.length;
  const fillers = ctx.role === 'customer' ? CUSTOMER_FILLERS : FILLERS;
  for (let moved = true; moved && lo < hi; ) {
    moved = false;
    for (const f of fillers.map((x) => x.split(' '))) {
      if (lo + f.length <= hi && removable(lo, f)) {
        lo += f.length;
        moved = true;
        break;
      }
      if (hi - f.length >= lo && removable(hi - f.length, f)) {
        hi -= f.length;
        moved = true;
        break;
      }
    }
  }
  return tokens.slice(lo, hi).join(' ');
}

/**
 * The utterance read left to right, longest phrase first: action words (per family), item names ('item') and urgency
 * words ('urgency'). Each group is the families of the longest phrase starting there (a shared word keeps them all).
 */
function readings(tokens: readonly string[], ctx: CommandContext): Span[] {
  const all = spansOf(tokens, [
    ...FAMILIES[ctx.role].map((f) => ({ fam: f.id, words: f.words })),
    { fam: 'item', words: aliasesOf(ctx.items).map((a) => a.alias) },
    { fam: 'urgency', words: [...L.urgent, ...L.canWait] },
  ]);
  const out: Span[] = [];
  for (let i = 0; i < tokens.length; ) {
    const here = all.filter((sp) => sp.from === i);
    if (here.length === 0) {
      i += 1;
      continue;
    }
    const len = Math.max(...here.map((sp) => sp.to - sp.from));
    out.push({ from: i, to: i + len, fams: [...new Set(here.filter((sp) => sp.to - sp.from === len).flatMap((sp) => sp.fams))] });
    i += len;
  }
  return out;
}

/** Families whose action takes an item (the others never name one: "next", "english", "budget"). */
const TAKES_ITEM = new Set(['take', 'drop', 'price', 'qty', 'replay', 'unchoose', 'options']);
/**
 * Conflict, on the longest-first reading (so "back tyre" is an item and "add item" is a panel): two readings of
 * different actions, an item with an action that takes none, both urgent and can-wait, urgency with an action other
 * than accept/add (or with "one more"), or two quantity words outside a price or budget.
 */
export function conflicting(norm: string, ctx: CommandContext): boolean {
  const tokens = norm.split(' ');
  const groups = readings(tokens, ctx).map((r) => r.fams);
  const actions = groups.filter((g) => !g.includes('item') && !g.includes('urgency'));
  // A word shared by two families ("cancel": remove or undo) agrees with either; the readings must share one family.
  const common = actions.reduce<readonly string[] | null>((acc, g) => (acc === null ? g : acc.filter((f) => g.includes(f))), null);
  if (common !== null && common.length === 0) return true;
  if (common !== null && groups.some((g) => g.includes('item')) && !common.some((f) => TAKES_ITEM.has(f) || FAMILIES[ctx.role].some((x) => x.id === f && x.tap))) return true;
  if (any(norm, L.urgent) && any(norm, L.canWait)) return true;
  // Urgency goes with accept / add (or alone, for the open item); with any other action it is a second request.
  if (groups.some((g) => g.includes('urgency')) && common !== null && !common.includes('take')) return true;
  // "one more" carries no urgency: dropping the spoken urgency silently would do something else than was said.
  if (groups.some((g) => g.includes('urgency')) && any(norm, L.another)) return true;
  const qtyWords = tokens.filter((t) => QTY_WORDS.has(t) || /^[0-9०-९]{1,2}$/u.test(t)).length;
  return qtyWords > 1 && !(common ?? []).some((f) => f === 'price' || f === 'budget');
}

/**
 * After the exact table: exactly ONE action family anywhere in the utterance, at most one item, and at most 3 other
 * words; then the same exact rules read just the action words, the item, and the urgency/quantity words, in spoken
 * order ("add another chain set for me from the stock" reads as "add another chain set"). Zero or several
 * families, two items, or a tap-only family: nothing (a tap-only word alone was already highlighted by the table).
 */
function slotParse(norm: string, ctx: CommandContext, raw: string): ParseResult {
  const fams = familiesIn(norm, ctx.role);
  if (fams.length !== 1 || tapFamily(ctx.role, fams[0]!)) return NONE;
  const fam = FAMILIES[ctx.role].find((f) => f.id === fams[0])!;
  const aliases = aliasesOf(ctx.items);
  if (keysIn(norm, aliases).length > 1) return NONE;
  const tokens = norm.split(' ');
  const action = covered(tokens, [fam.words]);
  const meaning = covered(tokens, [fam.words, aliases.map((a) => a.alias), L.urgent, L.canWait]);
  tokens.forEach((t, i) => isNumberToken(t) && meaning.add(i));
  const unknown = tokens.filter((t, i) => !meaning.has(i) && !NEUTRAL.includes(t) && !L.fillers.includes(t)).length;
  if (action.size === 0 || unknown > SLOT_MAX_UNKNOWN) return NONE;
  const reduced = tokens.filter((_t, i) => meaning.has(i)).join(' ');
  if (!reduced || reduced === norm) return NONE;
  return exactParse(reduced, ctx, fam.id === 'price' ? raw : reduced);
}

function tapTarget(norm: string, role: Role): TapTarget | undefined {
  if (wordCount(norm) > TAP_MAX_WORDS) return undefined;
  if (role === 'mechanic') {
    if (any(norm, L.sendAnswer)) return 'send-answer';
    if (any(norm, L.sendTa)) return 'send';
    for (const t of TAP_WORDS) if (any(norm, t.words)) return t.target;
    return undefined;
  }
  if (any(norm, L.confirmAny)) return 'confirm';
  if (any(norm, L.sendHi)) return 'send-question';
  if (exact(norm, L.submit)) return 'review';
  const words = norm.split(' ');
  if (words.length <= 4 && L.confirmLike.some((w) => norm === w || norm.startsWith(`${w} `))) return 'confirm';
  if (words.length <= 3 && L.decline.some((w) => norm === w || norm.startsWith(`${w} `))) return 'decline';
  return undefined;
}

function parseMechanic(norm: string, ctx: CommandContext, raw: string): ParseResult {
  if (ctx.screen === 'list') return navigation(norm);
  const aliases = aliasesOf(ctx.items);
  const keys = keysIn(norm, aliases);
  const findings = new Set(ctx.findings ?? []);
  const caseItems = new Set(ctx.caseItems ?? []);
  const urgency = urgencyIn(norm);

  // 1. Whole-phrase "use this" (including the table's "ok anuppu") and "use this translation" come first.
  if (exact(norm, L.use)) return { command: 'use_transcript', args: {} };
  if (any(norm, L.apply)) return { command: 'apply_reason', args: {} };
  // 2. Tap-only words: highlighted, never pressed (DEC-303).
  const tap = tapTarget(norm, 'mechanic');
  if (tap) return { command: 'tap', args: { target: tap } };
  // 3. Translation control.
  const translateWord = any(norm, L.translate);
  if (any(norm, L.retranslate) || (translateWord && any(norm, L.again))) return { command: 'translate_again', args: {} };
  if (any(norm, L.check) && (translateWord || strip(norm, L.check, ['பண்ணு', 'pannu', 'பண்ணுங்க'].map(normCommand)) === '')) return { command: 'check_translation', args: {} };
  // 4. Price: voice fills the field and highlights Set; the tap commits it (GL-6, DEC-302).
  if (any(norm, L.price)) {
    const key = keys.find((k) => caseItems.has(k)) ?? keys[0];
    const rupees = priceIn(raw); // rate-card names carry no digits or number words
    if (!any(norm, L.change) && keys.length === 0 && rupees === undefined) return NONE;
    return { command: 'edit_price', args: { ...(key ? { key } : {}), ...(rupees !== undefined ? { rupees } : {}) } };
  }
  // 5. Accept every undecided finding.
  if (keys.length === 0 && any(norm, L.acceptAll)) return { command: 'accept_all', args: {} };
  // 6. Named items.
  if (keys.length > 1) return NONE;
  const qty = qtyIn(strip(norm, ...aliases.map((a) => [a.alias])));
  if (keys.length === 1) {
    const key = keys[0]!;
    const rest = strip(norm, aliases.filter((a) => a.key === key).map((a) => a.alias));
    if (any(rest, L.another)) return { command: 'add_more', args: { key } };
    // "எடுத்துடு" (take it out) is never read as "எடுத்துக்கோ" (take it): removal words win.
    if (any(rest, L.remove) || any(rest, L.dismiss)) return findings.has(key) ? { command: 'dismiss', args: { key } } : caseItems.has(key) ? { command: 'remove_item', args: { key } } : NONE;
    if (any(rest, L.qty) && qty !== undefined && caseItems.has(key) && !findings.has(key)) return { command: 'change_qty', args: { key, qty } };
    const acceptCue = any(rest, L.accept);
    const addCue = any(rest, L.add);
    const extra = { ...(urgency ? { urgency } : {}), ...(qty !== undefined ? { qty } : {}) };
    if (findings.has(key) && (acceptCue || addCue || urgency !== undefined || qty !== undefined)) return { command: 'accept', args: { key, ...extra } };
    if (addCue && !caseItems.has(key)) return { command: 'add_item', args: { key, ...extra } };
    if (addCue && caseItems.has(key)) return { command: 'add_more', args: { key } };
    return NONE;
  }
  // 7. No item named.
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

/** Panels, receipt, next and back: pure navigation. */
function navigation(norm: string): ParseResult {
  if (exact(norm, L.next)) return { command: 'next', args: {} };
  if (exact(norm, L.back)) return { command: 'back', args: {} };
  const core = strip(norm, L.fillers);
  if (core && exact(core, L.receipt)) return { command: 'open_receipt', args: {} };
  for (const p of PANEL_WORDS) if (core && exact(core, p.words)) return { command: 'go_panel', args: { panel: p.panel } };
  return NONE;
}

const MAX_BUDGET_RUPEES = 99_999;

function parseCustomer(norm: string, ctx: CommandContext): ParseResult {
  const words = norm.split(' ');
  // Confirm, decline, send question and submit selection are taps (GL-1, GL-2, DEC-303): highlighted only.
  const tap = tapTarget(norm, 'customer');
  if (tap) return { command: 'tap', args: { target: tap } };
  const numbers = findNumbers(norm);
  if (numbers.length > 0 && any(norm, L.budget)) {
    const rupees = numbers[0]!.value;
    if (!Number.isInteger(rupees) || rupees < 1 || rupees > MAX_BUDGET_RUPEES) return NONE;
    return { command: 'budget', args: { amount_paise: rupees * 100 } };
  }
  if (any(norm, L.stopRec)) return { command: 'record_question', args: { on: false } };
  const keys = keysIn(norm, aliasesOf(ctx.items));
  if (any(norm, L.replay)) {
    if (any(norm, L.answer)) return { command: 'replay', args: { what: 'answer' } };
    if (keys.length === 0 && any(norm, L.selection)) return { command: 'replay', args: { what: 'selection' } };
    return { command: 'replay', args: keys.length === 1 ? { key: keys[0]! } : {} };
  }
  if (exact(norm, L.next)) return { command: 'next', args: {} };
  if (exact(norm, L.back)) return { command: 'back', args: {} };
  const lang = strip(norm, L.localeFillers);
  if (exact(norm, L.en) || exact(lang, L.en)) return { command: 'locale', args: { locale: 'en' } };
  if (exact(norm, L.hi) || exact(lang, L.hi)) return { command: 'locale', args: { locale: 'hi' } };
  if (exact(norm, L.both) || exact(lang, L.both)) return { command: 'locale', args: { locale: 'both' } };
  if (exact(norm, L.langNext) || exact(lang, L.langNext)) return { command: 'locale', args: { locale: 'next' } };
  // DEC-390: sections (navigation only).
  if (keys.length === 0) {
    const core = strip(norm, L.sectionGo);
    for (const x of SECTION_ANY_N) if (core && exact(core, x.words)) return { command: 'go_section', args: { section: x.section } };
    if (core && core !== norm) for (const x of SECTION_GO_N) if (exact(core, x.words)) return { command: 'go_section', args: { section: x.section } };
  }
  if (keys.length > 0 && any(norm, L.unchoose)) return { command: 'unchoose', args: { keys } };
  if (any(norm, L.options) || keys.length > 0) return { command: 'choose', args: { keys } };
  if (any(norm, L.ask) && words.length <= 4) return { command: 'record_question', args: { on: true } };
  return NONE;
}

// ---------------------------------------------------------------- whole utterances (DEC-305)

/** Clause boundaries: commas (not inside a number), semicolons, and "and / then / பிறகு / அப்புறம் / और". */
const SPLIT = /(?<![0-9]),|,(?![0-9])|[;،]|\s(?:and|then|பிறகு|அப்புறம்|और|फिर)\s/u;

const keyOf = (c: Command): string | undefined => ('key' in c.args && typeof c.args.key === 'string' ? c.args.key : undefined);

/**
 * A clause that only names an item takes the verb of the clause before it ("accept brake pad and chain"): the same
 * command on the new item, if that command is valid for it. Anything else stays none.
 */
function carryVerb(part: string, prev: Command | undefined, ctx: CommandContext): ParseResult {
  if (!prev) return NONE;
  const norm = tidy(prepared(part, ctx), ctx);
  const aliases = aliasesOf(ctx.items);
  const keys = keysIn(norm, aliases);
  if (keys.length !== 1 || strip(norm, aliases.map((a) => a.alias)) !== '') return NONE;
  const key = keys[0]!;
  const findings = new Set(ctx.findings ?? []);
  const caseItems = new Set(ctx.caseItems ?? []);
  switch (prev.command) {
    case 'accept': return findings.has(key) ? { command: 'accept', args: { key } } : NONE;
    case 'dismiss': return findings.has(key) ? { command: 'dismiss', args: { key } } : NONE;
    case 'remove_item': return caseItems.has(key) ? { command: 'remove_item', args: { key } } : NONE;
    case 'add_item': return caseItems.has(key) || findings.has(key) ? NONE : { command: 'add_item', args: { key } };
    case 'add_more': return { command: 'add_more', args: { key } };
    case 'choose': return { command: 'choose', args: { keys: [key] } };
    case 'unchoose': return { command: 'unchoose', args: { keys: [key] } };
    default: return NONE;
  }
}

/**
 * One utterance to its commands, in spoken order. The whole line is read first when splitting does not give a command
 * for every clause ("horn அப்புறம் பார்க்கலாம்" is one can-wait accept, not two halves). A clause that names no item
 * takes the item of the clause before it ("brake pad accept, urgent"); the same command on the same item merges; and
 * accept_all becomes one accept per undecided finding (each a separate queued action).
 */
export function parseUtterance(text: string, ctx: CommandContext): UtteranceResult {
  const whole = parseCommand(text, ctx);
  // DEC-310: a clause of fillers only ("... horn dismiss, then please") is no clause.
  const parts = text.split(SPLIT).map((p) => p.trim()).filter((p) => tidy(prepared(p, ctx), ctx) !== '');
  let commands: Command[] | null = null;
  if (parts.length > 1) {
    const out: Command[] = [];
    let lastKey: string | undefined;
    for (const part of parts) {
      let c = parseCommand(part, ctx);
      const carried = lastKey ? ctx.items.find((i) => i.key === lastKey)?.names[0] : undefined;
      if (carried && ('none' in c || keyOf(c) === undefined)) {
        const again = parseCommand(`${carried} ${part}`, ctx);
        if (!('none' in again) && keyOf(again) === lastKey) c = again;
      }
      if ('none' in c) c = carryVerb(part, out.at(-1), ctx);
      if ('none' in c) {
        out.length = 0;
        break;
      }
      lastKey = keyOf(c) ?? lastKey;
      const prev = out.at(-1);
      if (prev && prev.command === c.command && keyOf(prev) !== undefined && keyOf(prev) === keyOf(c)) {
        out[out.length - 1] = { ...prev, args: { ...prev.args, ...c.args } } as Command;
      } else if (prev && (c.command === 'choose' || c.command === 'unchoose') && prev.command === c.command) {
        out[out.length - 1] = { command: c.command, args: { keys: [...new Set([...prev.args.keys, ...c.args.keys])] } };
      } else out.push(c);
    }
    if (out.length > 1 || ('none' in whole && out.length === 1)) commands = out;
  }
  if (!commands) commands = 'none' in whole ? [] : [whole];
  const expanded = commands.flatMap((c): Command[] => (c.command === 'accept_all' ? (ctx.findings ?? []).map((key) => ({ command: 'accept', args: { key } }) as Command) : [c]));
  return expanded.length > 0 ? { commands: expanded } : { none: true };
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
