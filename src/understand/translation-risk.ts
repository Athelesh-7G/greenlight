// Finale Phase 2 (batch B, A3): deterministic screens around machine translation, added after a live test on
// 7 Dec 2026 in which a Mayura translation of a clean, reviewed answer carried a phrase the mechanic never said.
// No AI: word lists, script classes, lengths and counts. They feed the existing meaning gate (a warning Selvam must
// acknowledge before sending; never an automatic block). The Tamil and Tanglish terms below were reviewed by
// a native Tamil speaker (the maintainer) and the Hindi terms by a native Hindi speaker. A pass is a screening result only.
import { GARAGE_PACK, type RiskLists } from './domain-pack.ts';
import { numbersIn } from './numbers.ts';

export type RiskKind = 'source_mismatch' | 'sensitive_added' | 'added_content' | 'script_leak';
export interface RiskIssue {
  readonly kind: RiskKind;
  /** Plain English for the mechanic (the UI shows a bilingual line per kind). */
  readonly detail: string;
  /** Where it was found. */
  readonly where: 'source' | 'hindi' | 'back';
  /** sensitive_added: the concept ids found in the output but not in the source. */
  readonly concepts?: readonly string[];
  /** script_leak: the tokens or characters that leaked. */
  readonly tokens?: readonly string[];
}
/** Not a warning: sensitive wording that Selvam said himself; shown so he knows the customer will see it as said. */
export interface RiskNotice {
  readonly kind: 'sensitive_as_said';
  readonly detail: string;
  readonly concepts: readonly string[];
}

// ---------------- (b) sensitive wording, compared per concept ----------------
// A term ending in "*" matches a word that STARTS with it (Tamil and Hindi inflect by suffix); other terms match whole
// words. `sourceOnly` terms count as "the source has this concept" but never raise anything themselves (for example
// "dead" or "செத்து" said about a battery), so a faithful translation of them is not flagged.
export interface SensitiveConcept {
  readonly id: string;
  readonly group: 'death' | 'self_harm' | 'violence' | 'abuse';
  readonly terms: readonly string[];
  readonly sourceOnly?: readonly string[];
}

export const SENSITIVE: readonly SensitiveConcept[] = [
  {
    id: 'death',
    group: 'death',
    terms: [
      // Tamil script
      // (not 'சாவ*': it would match சாவி, the vehicle key)
      'சாவு*', 'சாகற*', 'சாகுற*', 'சாகிற*', 'சாகணும்', 'சாகலாம்', 'சாகப்*', 'மரணம்*',
      // Tanglish (the 7 Dec incident phrase: "ippu valdradu better sagaradu better")
      'sagaradu', 'sagaradhu', 'saagaradhu', 'saagaradu', 'sagardu', 'saagardhu', 'saakuradhu', 'saavu', 'saaganum', 'saagalaam', 'maranam',
      // Hindi (Devanagari); the last one is the garbled form seen in the incident's Hindi preview
      'मौत*', 'मृत्यु*', 'मरना', 'मरने', 'मरेगा', 'मरेगी', 'मरेंगे', 'मरूँगा', 'मरूंगा', 'मर जा*', 'मर गया', 'मर गई', 'मर गए', 'मर जाऊँ*', 'सागरदे',
      // Hindi (Roman) and English
      'maut', 'marna', 'marne', 'mar jaa*', 'mar gaya', 'death', 'die',
    ],
    // Said of batteries and engines in a garage ("battery dead", "engine died", "பேட்டரி செத்துடுச்சு").
    sourceOnly: ['dead', 'dies', 'died', 'dying', 'செத்து*', 'sethu*', 'setthu*', 'seththu*', 'sethuduchu', 'sethuruchu'],
  },
  {
    id: 'suicide',
    group: 'self_harm',
    terms: ['தற்கொலை*', 'tharkolai', 'thatkolai', 'आत्महत्या*', 'ख़ुदकुशी*', 'खुदकुशी*', 'aatmahatya', 'atmahatya', 'khudkushi', 'suicide*', 'kill myself', 'kill yourself', 'self-harm', 'self harm'],
  },
  {
    id: 'kill',
    group: 'violence',
    terms: ['கொலை*', 'கொன்னுடு*', 'கொன்னுரு*', 'கொன்னுடுவேன்', 'kolai', 'konnuduven', 'konnuruven', 'हत्या*', 'क़त्ल*', 'कत्ल*', 'मार डाल*', 'मार दूँगा', 'मार दूंगा', 'जान से मार*', 'qatl', 'katl', 'maar daal*', 'maar dunga', 'murder*', 'kill', 'kills', 'killed', 'killing'],
  },
  {
    id: 'beat',
    group: 'violence',
    terms: ['पिटाई*', 'मारपीट*', 'पीटूँगा', 'पीटूंगा', 'पीट दूँगा', 'पीट दूंगा', 'thappad', 'थप्पड़*', 'slap*', 'beat you', 'beat him', 'beat her', 'hit you'],
  },
  {
    id: 'threat',
    group: 'violence',
    terms: ['மிரட்ட*', 'மிரட்டு*', 'mirattu*', 'धमकी*', 'धमका*', 'dhamki', 'threat*'],
  },
  {
    id: 'fool',
    group: 'abuse',
    terms: ['முட்டாள்*', 'மடையன்*', 'மடையா', 'muttal*', 'muttaal*', 'madayan', 'madaiyan', 'बेवकूफ*', 'बेवक़ूफ़*', 'मूर्ख*', 'गधा', 'गधे', 'bewakoof', 'bevkoof', 'bewkoof', 'murkh', 'gadha', 'idiot*', 'stupid', 'fool', 'fools', 'moron*'],
  },
  {
    id: 'curse',
    group: 'abuse',
    terms: ['பொறுக்கி*', 'porukki', 'कमीना', 'कमीने', 'कमीनी', 'हरामी*', 'हरामज़ादे', 'हरामजादे', 'साला', 'साले', 'kamina', 'kameena', 'kamine', 'kameene', 'harami', 'haraami', 'saala', 'saale', 'bastard*', 'scoundrel*'],
  },
];

// A "word" is a run of letters and combining marks (Tamil and Devanagari vowel signs are marks).
const WORD_CHAR = '[\\p{L}\\p{M}]';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function termRegex(term: string): RegExp {
  const stem = term.endsWith('*');
  const body = esc((stem ? term.slice(0, -1) : term).normalize('NFC')).replace(/ /g, '\\s+');
  return new RegExp(`(?<!${WORD_CHAR})${body}${stem ? '' : `(?!${WORD_CHAR})`}`, 'iu');
}
const COMPILED = SENSITIVE.map((c) => ({ id: c.id, terms: c.terms.map(termRegex), sourceOnly: (c.sourceOnly ?? []).map(termRegex) }));
/** Part names that contain a listed word: removed before matching ("kill switch" is a two-wheeler part). */
const PART_NAMES = /(kill[\s-]*switch|किल\s*स्विच|கில்\s*ஸ்விட்ச்)/giu;

// Finale Phase 3 (C1): garage idioms that use a sensitive verb about a PART, never a person. Each is removed (on both
// the source and the outputs) before concept matching, so "बैटरी मर गई" for "பேட்டரி போயிடுச்சு" raises nothing,
// while "तुम मर जाओगे" still does. A part word, at most one filler word, then the verb; nothing else in between.
// The part and brake words come from the domain pack (DEC-230); the garage pack holds the lists this file had.
const FILLERS = ['पूरी तरह', 'पूरी', 'पूरा', 'बिल्कुल', 'बिलकुल', 'एकदम', 'completely', 'fully', 'totally', 'already', 'is', 'ரொம்ப', 'முழுசா', 'சுத்தமா'];
const DEAD = ['dead', 'died', 'dies', 'dying', 'die', 'मर\\s+गई', 'मर\\s+गया', 'मर\\s+गए', 'मर\\s+चुकी', 'मर\\s+चुका', 'मर\\s+जा[\\p{L}\\p{M}]*', 'मरी', 'मरा', 'खत्म', 'ख़त्म', 'செத்து[\\p{L}\\p{M}]*', 'செத்த[\\p{L}\\p{M}]*', 'seth[\\p{L}]*', 'setth[\\p{L}]*', 'seethu[\\p{L}]*', 'seththu[\\p{L}]*'];
const BRAKE_VERBS = ['मार[\\p{L}\\p{M}]*(?:\\s+(?:दूँगा|दूंगा|दो|दिया|दी|देना|देते|सकते))?', 'maar[\\p{L}]*', 'mar[oa]', 'அடி[\\p{L}\\p{M}]*', 'மாரு[\\p{L}\\p{M}]*', 'adi[\\p{L}]*'];
const alt = (xs: readonly string[]) => xs.map((x) => (/[\\[]/.test(x) ? x : esc(x).replace(/ /g, '\\s+'))).join('|');
const B = `(?<!${WORD_CHAR})`;
/** A part word with an attached Tamil or Tanglish suffix ("பேட்டரியும்", "battery-ஓட"). */
const part = (xs: readonly string[]) => `${B}(?:${alt(xs)})(?:-[\\p{L}\\p{M}]+|[\\u0B80-\\u0BFF]+)?(?!${WORD_CHAR})`;
const filler = `(?:\\s+(?:${alt(FILLERS)}))?`;
/** The idioms for one pack's part and brake words (an empty brake list drops the brake idiom). */
export function idiomsFor(lists: RiskLists): ReadonlyArray<{ readonly id: string; readonly re: RegExp }> {
  const PARTS = lists.idiom_parts;
  const BRAKES = lists.brake_words;
  const all = [
    // "battery dead", "बैटरी मर गई", "பேட்டரி செத்துடுச்சு", "battery seththuduchu", "engine died"
    PARTS.length > 0 ? { id: 'part_dead', re: new RegExp(`${part(PARTS)}${filler}\\s+(?:${DEAD.join('|')})(?!${WORD_CHAR})`, 'giu') } : null,
    // "dead battery", "dying engine"
    PARTS.length > 0 ? { id: 'dead_part', re: new RegExp(`${B}(?:dead|dying)\\s+(?:${alt(PARTS)})(?!${WORD_CHAR})`, 'giu') } : null,
    // applying the brake: "ब्रेक मारना", "ब्रेक मार दूँगा", "brake maaro", "brake அடிக்கும்", "பிரேக் மாரு"
    BRAKES.length > 0 ? { id: 'brake_apply', re: new RegExp(`${part(BRAKES)}${filler}\\s+(?:${BRAKE_VERBS.join('|')})(?!${WORD_CHAR})`, 'giu') } : null,
    // "tyre burst", "टायर फट गया", "engine seize", "इंजन सीज़" (no listed word today; kept so a later term cannot catch them)
    { id: 'tyre_burst', re: new RegExp(`${part(['tyre', 'tire', 'टायर', 'டயர்'])}\\s+(?:burst|blast|फट[\\p{L}\\p{M}]*|பஞ்சர்|पंचर|வெடி[\\p{L}\\p{M}]*)`, 'giu') },
    { id: 'engine_seize', re: new RegExp(`${part(['engine', 'इंजन', 'இன்ஜின்'])}\\s+(?:seize[\\p{L}]*|seized|सीज़|सीज|சீஸ்[\\p{L}\\p{M}]*)`, 'giu') },
  ];
  return all.filter((x): x is { id: string; re: RegExp } => x !== null);
}
const idiomCache = new WeakMap<RiskLists, ReadonlyArray<{ readonly id: string; readonly re: RegExp }>>();
const idiomsOf = (lists: RiskLists) => {
  let v = idiomCache.get(lists);
  if (!v) idiomCache.set(lists, (v = idiomsFor(lists)));
  return v;
};
/** The garage idioms (unchanged list; exported for tests). */
export const IDIOMS = idiomsOf(GARAGE_PACK.risk);
const prepare = (text: string, lists: RiskLists = GARAGE_PACK.risk) => idiomsOf(lists).reduce((t, i) => t.replace(i.re, ' '), text.normalize('NFC').replace(PART_NAMES, ' '));

/** Concept ids whose flagging terms occur in the text. */
export function sensitiveConcepts(text: string, lists: RiskLists = GARAGE_PACK.risk): Set<string> {
  const t = prepare(text, lists);
  return new Set(COMPILED.filter((c) => c.terms.some((r) => r.test(t))).map((c) => c.id));
}
/** Concept ids present in the source, counting source-only forms too (for the "not in what you said" comparison). */
function sourceConcepts(text: string, lists: RiskLists): Set<string> {
  const t = prepare(text, lists);
  return new Set(COMPILED.filter((c) => c.terms.some((r) => r.test(t)) || c.sourceOnly.some((r) => r.test(t))).map((c) => c.id));
}

export const SENSITIVE_ADDED = 'The translation contains sensitive wording that is not in what you said.';
export const SENSITIVE_AS_SAID = 'This contains sensitive wording that you said. The customer will see it as you said it.';

export function checkSensitive(source: string, hindi: string, back: string | null, lists: RiskLists = GARAGE_PACK.risk): { issues: RiskIssue[]; notices: RiskNotice[] } {
  const inSource = sourceConcepts(source, lists);
  const saidFlagged = sensitiveConcepts(source, lists);
  const issues: RiskIssue[] = [];
  const added = new Set<string>();
  const shown = new Set<string>();
  for (const [where, text] of [['hindi', hindi], ['back', back]] as const) {
    if (text === null) continue;
    const found = sensitiveConcepts(text, lists);
    const extra = [...found].filter((id) => !inSource.has(id));
    for (const id of found) if (inSource.has(id)) shown.add(id);
    if (extra.length > 0) {
      extra.forEach((id) => added.add(id));
      issues.push({ kind: 'sensitive_added', detail: SENSITIVE_ADDED, where, concepts: extra });
    }
  }
  // Transparency only (never blocks): he said it, and it will be shown as said.
  const said = [...new Set([...shown, ...saidFlagged])].filter((id) => saidFlagged.has(id) && !added.has(id));
  const notices: RiskNotice[] = said.length > 0 ? [{ kind: 'sensitive_as_said', detail: SENSITIVE_AS_SAID, concepts: said }] : [];
  return { issues, notices };
}

// ---------------- (a) source consistency ----------------
const words = (s: string) => s.trim().split(/\s+/u).filter((w) => /[\p{L}\p{N}]/u.test(w));
/** Thresholds (see docs/DECISIONS.md DEC-172): word counts of the two Saaras modes in the recorded clips differ by at
 * most one word (ratios 0.89-1.12), so a ratio above 1.5 with at least 3 words of difference is a real divergence. */
export const SOURCE_WORD_RATIO = 1.5;
export const SOURCE_WORD_DIFF = 3;

/** Does the text actually sent to translation diverge from the text Selvam reviewed? */
export function sourceDivergence(reviewed: string, sent: string): string | null {
  const a = words(reviewed).length;
  const b = words(sent).length;
  if (a > 0 && b > 0 && Math.max(a, b) / Math.min(a, b) > SOURCE_WORD_RATIO && Math.abs(a - b) >= SOURCE_WORD_DIFF) return `word count ${a} reviewed vs ${b} translated`;
  // Only a number the reviewed text lacks counts ("1 மாசம்" reviewed vs "ஒரு மாசம்" translated is the same idea).
  const have = numbersIn(reviewed);
  const extra = [...numbersIn(sent)].filter((n) => !have.has(n));
  if (extra.length > 0) return `number ${extra.join(', ')} only in the translated text`;
  return null;
}
export const SOURCE_MISMATCH = 'The text that was translated is not the text you checked.';

// ---------------- (c) added content ----------------
const letters = (s: string) => (s.match(/[\p{L}\p{M}\p{N}]/gu) ?? []).length;
/** Thresholds (DEC-172, recalibrated in DEC-180): over 48 real Tamil->Hindi pairs (16 recorded Guided, 13 answers-eval,
 * 19 from live case ledgers) Hindi/Tamil letter ratios are 0.66-1.49 and read-back/Tamil at most 1.50. Flag above 2.0
 * with at least 25 extra letters (a short source cannot trip it). The former "more Hindi sentences than Tamil"
 * criterion is gone (DEC-180): Saaras punctuates a spoken answer unevenly, so an unpunctuated Tamil answer translated
 * into two Hindi sentences was flagged (the 7 Dec 2026 answer, ratio 0.71). Length only. */
export const ADDED_RATIO = 2.0;
export const ADDED_MIN_EXTRA = 25;
export const ADDED_HINDI = 'The Hindi is much longer than what you said.';
export const ADDED_BACK = 'Read back into Tamil, it is much longer than what you said.';

export function checkAddedContent(source: string, hindi: string, back: string | null): RiskIssue[] {
  const out: RiskIssue[] = [];
  const s = letters(source);
  const longer = (t: string) => s > 0 && letters(t) / s > ADDED_RATIO && letters(t) - s >= ADDED_MIN_EXTRA;
  if (longer(hindi)) out.push({ kind: 'added_content', detail: ADDED_HINDI, where: 'hindi' });
  if (back !== null && longer(back)) out.push({ kind: 'added_content', detail: ADDED_BACK, where: 'back' });
  return out;
}

// ---------------- (d) script leakage ----------------
// Mayura's code-mixed Hindi carries English words in Latin script by design (every one of the 18 recorded Hindi
// outputs does; "change", "urgent", "definitely"), so Latin letters alone are not a signal. What is: Tamil letters in
// the Hindi, and romanised TAMIL words (Tanglish) in the Hindi or in the Tamil read-back, which a code-mixed Tamil
// output writes in Tamil script. Digits, ₹ and units are never flagged.
const TAMIL_LETTER = /[஀-௿]/u;
// Common romanised Tamil words and verb or noun endings that English words do not have.
const TANGLISH_WORDS = new Set(['ippu', 'ippo', 'ippa', 'ippave', 'ippodhu', 'romba', 'rombha', 'illa', 'illai', 'venum', 'vendam', 'vendaam', 'irukku', 'iruku', 'irukkum', 'pannu', 'pannunga', 'pannanum', 'sollu', 'sollunga', 'aagum', 'aachu', 'aayiduchu', 'enna', 'konjam', 'nalladhu', 'nallathu', 'vandi', 'maathu', 'maathanum', 'maathidunga', 'vaanga', 'ponga', 'paaru', 'paarunga', 'theriyum', 'theriyala', 'appuram', 'aprom', 'indha', 'antha', 'andha', 'adhu', 'idhu', 'ithu', 'athu', 'neenga', 'valdradu', 'vaazhradhu']);
const TANGLISH_END = /(?:[aeiou](?:du|dhu|thu|kku|chu|ngga|laam)|unga)$/;
const latinWords = (s: string) => s.normalize('NFC').match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g) ?? [];
function tanglish(text: string, source: string): string[] {
  const said = new Set(latinWords(source).map((w) => w.toLowerCase()));
  const hits = latinWords(text)
    .map((w) => w.toLowerCase())
    .filter((w) => !said.has(w) && (TANGLISH_WORDS.has(w) || (w.length >= 5 && TANGLISH_END.test(w))));
  return [...new Set(hits)];
}
export const LEAK_TAMIL = 'The Hindi contains Tamil letters.';
export const LEAK_TANGLISH = 'The translation contains romanised Tamil words you did not say.';

export function checkScriptLeak(source: string, hindi: string, back: string | null): RiskIssue[] {
  const out: RiskIssue[] = [];
  const tamil = [...new Set([...hindi].filter((ch) => TAMIL_LETTER.test(ch)))];
  if (tamil.length > 0) out.push({ kind: 'script_leak', detail: LEAK_TAMIL, where: 'hindi', tokens: tamil });
  const hi = tanglish(hindi, source);
  if (hi.length > 0) out.push({ kind: 'script_leak', detail: LEAK_TANGLISH, where: 'hindi', tokens: hi });
  if (back !== null) {
    const bk = tanglish(back, source);
    if (bk.length > 0) out.push({ kind: 'script_leak', detail: LEAK_TANGLISH, where: 'back', tokens: bk });
  }
  return out;
}

/** All four screens. `reviewed` is the text Selvam checked; `source` is the text actually sent to translation. */
export function translationRisks(input: { reviewed?: string | null; source: string; hindi: string; back: string | null }, lists: RiskLists = GARAGE_PACK.risk): { issues: RiskIssue[]; notices: RiskNotice[] } {
  const { reviewed, source, hindi, back } = input;
  const issues: RiskIssue[] = [];
  const div = reviewed ? sourceDivergence(reviewed, source) : null;
  if (div) issues.push({ kind: 'source_mismatch', detail: `${SOURCE_MISMATCH} (${div})`, where: 'source' });
  const sens = checkSensitive(source, hindi, back, lists);
  issues.push(...sens.issues, ...checkAddedContent(source, hindi, back), ...checkScriptLeak(source, hindi, back));
  return { issues, notices: sens.notices };
}
