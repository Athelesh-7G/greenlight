// Customer screen labels (UI locale only; content text comes from the server templates).
// The same union as lib/locale.ts UiLocale, declared here so node scripts (scripts/lib/telugu-sources.ts) can import
// this module without the browser-only locale module.
type UiLocale = 'hi' | 'en';
import { teString } from '../../../src/render/telugu.ts';

const S = {
  title: { hi: 'आपकी गाड़ी की मरम्मत', en: 'Your vehicle repair' },
  fromSelvam: { hi: 'सेल्वम के बताए काम', en: 'Work Selvam found' },
  chipSelvam: { hi: 'सेल्वम ने बताया', en: 'Selvam said' },
  chipRateCard: { hi: 'रेट कार्ड से', en: 'From rate card' },
  chipConfirmed: { hi: 'आपने पक्का किया', en: 'You confirmed' },
  setBudget: { hi: 'बजट बताइए', en: 'Set a budget' },
  chooseWork: { hi: 'काम चुनिए', en: 'Choose the work' },
  budgetTitle: { hi: 'आपका बजट', en: 'Your budget' },
  budgetHelp: { hi: 'रुपये में रकम लिखिए', en: 'Enter an amount in rupees' },
  saveBudget: { hi: 'बजट रखें', en: 'Save budget' },
  options: { hi: 'आपके बजट में विकल्प', en: 'Options within your budget' },
  noOptions: { hi: 'इस बजट में कोई पूरा विकल्प नहीं है। आप फिर भी काम चुन सकते हैं।', en: 'No combination fits this budget. You can still choose any work.' },
  narrow: { hi: 'काम ज़्यादा हैं। पहले चुनिए कि कौन से ज़रूरी हैं।', en: 'There are many items. First choose which ones matter most.' },
  chooseTitle: { hi: 'कौन से काम करवाने हैं?', en: 'Which work should be done?' },
  later: { hi: 'बाद में', en: 'Later' },
  runningTotal: { hi: 'चुने गए काम का कुल', en: 'Total of selected work' },
  overBudget: { hi: 'यह आपके बजट से ज़्यादा है। आप फिर भी चुन सकते हैं।', en: 'This is more than your budget. You can still choose it.' },
  review: { hi: 'देखिए और पक्का कीजिए', en: 'Review' },
  reviewTitle: { hi: 'आपका चुनाव', en: 'Your selection' },
  play: { hi: '▶ सुनिए', en: '▶ Listen' },
  audioUnavailable: { hi: 'आवाज़ अभी उपलब्ध नहीं है। आप पढ़कर पक्का कर सकते हैं।', en: 'Audio unavailable, you can still read and confirm.' },
  speechPaused: { hi: 'इस सर्वर पर लाइव आवाज़ अभी रुकी हुई है। आप पढ़कर पक्का कर सकते हैं।', en: 'Live speech is paused on this server. You can still read and confirm.' },
  change: { hi: 'बदलिए', en: 'Change' },
  confirmWord: { hi: 'पक्का करें', en: 'Confirm' },
  doneTitle: { hi: 'आपने ये काम पक्के किए', en: 'You confirmed this work' },
  laterTitle: { hi: 'बाद में तय करेंगे', en: 'Decide later' },
  total: { hi: 'कुल', en: 'Total' },
  priceChanged: { hi: 'सेल्वम ने कीमत या विवरण बदला है। कृपया फिर से देखकर पक्का कीजिए।', en: 'Selvam changed a price or details. Please review and confirm again.' },
  wasPrice: { hi: 'पहले', en: 'was' },
  needsReconfirm: { hi: 'फिर से पक्का करना है', en: 'Needs your confirmation again' },
  approved: { hi: 'पक्का', en: 'Confirmed' },
  deferred: { hi: 'बाद में', en: 'Later' },
  declined: { hi: 'नहीं', en: 'Declined' },
  reconnecting: { hi: 'दोबारा जुड़ रहे हैं…', en: 'Reconnecting…' },
  invalidLink: { hi: 'यह लिंक अब मान्य नहीं है। कृपया गैराज से नया लिंक माँगिए।', en: 'This link is no longer valid. Please ask the garage for a new link.' },
  waiting: { hi: 'सेल्वम ने अभी तक कोई काम नहीं भेजा है।', en: 'Selvam has not sent any work yet.' },
  // Phase 2 (B5): the link can now come before the items; one line so the waiting screen is not a dead end.
  waitingNote: { hi: 'काम भेजते ही यहाँ अपने आप दिखेगा। यह पेज खुला रखिए।', en: 'The work appears here by itself as soon as he sends it. Keep this page open.' },
  back: { hi: 'पीछे', en: 'Back' },
  error: { hi: 'कुछ गड़बड़ हुई। फिर से कोशिश कीजिए।', en: 'Something went wrong. Please try again.' },
  listenHindi: { hi: 'हिंदी में सुनिए', en: 'Listen in Hindi' },
  listen: { hi: 'सुनिए', en: 'Listen' },
  loadingAudio: { hi: 'आवाज़ तैयार हो रही है…', en: 'Preparing audio…' },
  pause: { hi: 'रोकिए', en: 'Pause' },
  resume: { hi: 'जारी रखिए', en: 'Continue' },
  again: { hi: 'फिर से सुनिए', en: 'Listen again' },
  retryAudio: { hi: 'फिर कोशिश कीजिए', en: 'Retry' },
  audioFailed: { hi: 'आवाज़ लोड नहीं हो सकी।', en: 'Audio could not be loaded.' },
  seeAllWork: { hi: 'सारे काम देखिए', en: 'See all work' },
  selvamSees: { hi: 'सेल्वम आपकी पुष्टि देख सकते हैं।', en: 'Selvam can see your confirmation.' },
  preparingReview: { hi: 'चयन तैयार हो रहा है…', en: 'Preparing review…' },
  preparing: { hi: 'तैयार हो रहा है…', en: 'Preparing…' },
  saving: { hi: 'सेव हो रहा है…', en: 'Saving…' },
  speakTitle: { hi: 'बोलकर पूछिए या बताइए', en: 'Ask or tell by voice' },
  speakHelp: { hi: 'सवाल पूछिए, बजट बताइए, या कौन से काम करवाने हैं।', en: 'Ask a question, say your budget, or say which work to do.' },
  mic: { hi: 'बोलिए', en: 'Speak' },
  stop: { hi: 'रोकिए', en: 'Stop' },
  typeInstead: { hi: 'लिखकर बताइए', en: 'Type instead' },
  whatIHeard: { hi: 'मैंने यह सुना', en: 'What I heard' },
  sendQuestion: { hi: 'सवाल भेजिए', en: 'Send question' },
  sendAsQuestion: { hi: 'सवाल की तरह भेजिए', en: 'Send it as a question' },
  recordAgain: { hi: 'फिर से बोलिए', en: 'Record again' },
  setBudgetTo: { hi: 'बजट रखिए', en: 'Set budget' },
  reviewThese: { hi: 'ये देखिए', en: 'Review these' },
  tapToConfirm: { hi: 'पक्का करने के लिए हरा बटन दबाइए। बोलने से कुछ पक्का नहीं होता।', en: 'To confirm, tap the green button. Speaking does not confirm anything.' },
  unclear: { hi: 'समझ नहीं आया। फिर से बोलिए या बटन इस्तेमाल कीजिए।', en: 'I did not understand. Please try again or use the buttons.' },
  unsupported: { hi: 'मैं यह भाषा नहीं समझ पाया। कृपया हिंदी में बोलिए।', en: 'I could not understand this language, please speak Hindi.' },
  nothingHeard: { hi: 'कुछ सुनाई नहीं दिया। फिर से बोलिए।', en: 'I could not hear anything. Please try again.' },
  // Phase 4 D7: short form from the reviewed sentence
  draftRestored: { hi: 'लिखा हुआ वापस आ गया है।', en: 'Draft restored.' },
  reasonNotYet: { hi: 'सेल्वम का कारण अभी उपलब्ध नहीं है। आप काम और दाम देखकर चुन सकते हैं।', en: "Selvam's reason is not available yet. You can still see the work and price and choose." },
  speechError: { hi: 'आवाज़ सेवा में दिक्कत है। फिर कोशिश कीजिए या लिखकर बताइए।', en: 'Speech service problem. Retry, or type instead.' },
  // finale Phase 1 (bugs 1, 2): specific lines for Deepak's speech uploads
  speechBusy: { hi: 'आवाज़ सेवा अभी व्यस्त है। कुछ सेकंड बाद फिर कोशिश कीजिए या लिखकर बताइए।', en: 'The speech service is busy. Try again in a few seconds, or type instead.' },
  speechTimeout: { hi: 'जवाब में बहुत देर हुई, इसलिए इंतज़ार रोक दिया। फिर कोशिश कीजिए या लिखकर बताइए।', en: 'This took too long, so I stopped waiting. Retry, or type instead.' },
  speechCancelled: { hi: 'रद्द किया गया। कुछ नहीं भेजा गया।', en: 'Cancelled. Nothing was sent.' },
  speechOffline: { hi: 'इंटरनेट कनेक्शन नहीं है। फिर कोशिश कीजिए या लिखकर बताइए।', en: 'No connection. Retry, or type instead.' },
  tooLong: { hi: 'रिकॉर्डिंग 25 सेकंड से लंबी है। छोटा बोलिए या लिखकर बताइए।', en: 'The recording is longer than 25 seconds. Keep it shorter, or type instead.' },
  formatUnsupported: { hi: 'इस ब्राउज़र की रिकॉर्डिंग यहाँ नहीं चलती। कृपया लिखकर बताइए।', en: "This browser's recording format is not supported. Please type instead." },
  noSound: { hi: 'कोई आवाज़ रिकॉर्ड नहीं हुई। माइक देखकर फिर बोलिए या लिखकर बताइए।', en: 'No sound was recorded. Check the microphone and speak again, or type instead.' },
  speechUnavailable: { hi: 'आवाज़ सेवा अभी उपलब्ध नहीं है। कृपया लिखकर बताइए।', en: 'The speech service is not available right now. Please type instead.' },
  needsKey: { hi: 'नई रिकॉर्डिंग समझने के लिए Sarvam key चाहिए। रिकॉर्ड की हुई लाइन चुनिए, या लिखकर बताइए।', en: 'A new recording needs a Sarvam key. Use a recorded line, or type instead.' },
  micPermission: { hi: 'माइक की अनुमति नहीं मिली। सेटिंग में माइक चालू कीजिए, या लिखकर बताइए।', en: 'Microphone permission was denied. Allow it in settings, or type instead.' },
  micUnsupported: { hi: 'यह ब्राउज़र रिकॉर्ड नहीं कर सकता। लिखकर बताइए।', en: 'This browser cannot record. Please type instead.' },
  micInsecure: { hi: 'माइक के लिए सुरक्षित (https) लिंक चाहिए।', en: 'The microphone needs a secure (https) link.' },
  capped: { hi: '25 सेकंड पूरे हुए, रिकॉर्डिंग रुक गई।', en: 'Stopped at 25 seconds.' },
  tooLarge: { hi: 'रिकॉर्डिंग बहुत बड़ी है। छोटा बोलिए।', en: 'The recording is too large. Please keep it shorter.' },
  questionsTitle: { hi: 'आपके सवाल', en: 'Your questions' },
  waitingSelvam: { hi: 'सेल्वम के जवाब का इंतज़ार…', en: 'Waiting for Selvam…' },
  understanding: { hi: 'समझ रहे हैं…', en: 'Understanding…' },
  sending: { hi: 'भेज रहे हैं…', en: 'Sending…' },
  yourText: { hi: 'आपका सवाल या बात', en: 'Your question or message' },
  next: { hi: 'आगे', en: 'Next' },
  broken: { hi: 'इस मामले को बदला नहीं जा सकता; इसका रिकॉर्ड जाँच में विफल रहा।', en: 'This case cannot be changed; its record failed verification.' },
  // B5
  stepFindings: { hi: 'काम', en: 'Findings' },
  stepAsk: { hi: 'पूछिए', en: 'Ask' },
  stepChoose: { hi: 'चुनिए', en: 'Choose' },
  stepReview: { hi: 'देखिए', en: 'Review' },
  stepDone: { hi: 'पक्का', en: 'Confirmed' },
  progress: { hi: 'आप कहाँ हैं', en: 'Where you are' },
  role: { hi: 'ग्राहक', en: 'Customer' },
  openLinkAgain: { hi: 'कृपया गैराज का भेजा लिंक फिर से खोलिए', en: 'Please open the link from the garage again' },
  loading: { hi: 'खुल रहा है…', en: 'Loading…' },
  retry: { hi: 'फिर से कोशिश करें', en: 'Try again' },
  reasonFrom: { hi: 'सेल्वम की बात, मशीन अनुवाद', en: "Selvam's words, machine-translated" },
  noSpeechApproves: { hi: 'बोलने से कुछ पक्का नहीं होता। सिर्फ़ हरा बटन दबाने से होता है।', en: 'Speaking never confirms anything. Only the green button does.' },
  // B9
  dirAsked: { hi: 'आपने हिंदी में पूछा → सेल्वम इसे तमिल में पढ़ते हैं', en: 'You asked in Hindi → Selvam reads it in Tamil' },
  dirAnswered: { hi: 'सेल्वम ने तमिल में जवाब दिया → आप हिंदी में पढ़ते हैं', en: 'Selvam answered in Tamil → you read it in Hindi' },
  lineYourQuestion: { hi: 'आपका सवाल', en: 'Your question' },
  lineYourBudget: { hi: 'आपका बजट', en: 'Your budget' },
  lineYourChoice: { hi: 'आपकी पसंद', en: 'Your choice' },
  lineSay: { hi: 'यह कहिए', en: 'Say this' },
  lineHearing: { hi: 'सुन रहे हैं…', en: 'Listening…' },
  // B11 1.3: each recorded line card reads as an action
  lineAskCta: { hi: 'सेल्वम से यह सवाल पूछें', en: 'Ask Selvam this question' },
  lineBudgetCta: { hi: 'इसे मेरा बजट रखें', en: 'Set this as my budget' },
  lineChoiceCta: { hi: 'ये काम चुनें', en: 'Choose these repairs' },
  provInfo: { hi: 'यह कहाँ से आया', en: 'Where this comes from' },
  // B8 (DEC-134)
  cancel: { hi: 'रद्द कीजिए', en: 'Cancel' },
  stopTimer: { hi: 'रोकिए · {time}', en: 'Stop · {time}' },
  setBudgetAmount: { hi: 'बजट रखिए {amount}', en: 'Set budget {amount}' },
  reviewTheseList: { hi: 'ये देखिए: {list}', en: 'Review these: {list}' },
  laterList: { hi: '{list} बाद में', en: '{list} later' },
  sampleLinesAsk: { hi: 'रिकॉर्ड किया हुआ सवाल इस्तेमाल कीजिए', en: 'Use the recorded question' },
  sampleLinesBudget: { hi: 'रिकॉर्ड की हुई बजट लाइन इस्तेमाल कीजिए', en: 'Use the recorded budget line' },
  sampleLinesChoose: { hi: 'रिकॉर्ड की हुई चुनाव लाइन इस्तेमाल कीजिए', en: 'Use the recorded selection line' },
  syntheticVoice: { hi: 'सिंथेटिक ग्राहक आवाज़ (ऑडियो साथ में नहीं)', en: 'Synthetic customer voice (audio not bundled)' },
  syntheticVoiceLocal: { hi: 'सिंथेटिक ग्राहक आवाज़ (Sarvam से रिकॉर्ड की हुई, सिर्फ़ इस कॉपी में)', en: 'Synthetic customer voice (recorded from Sarvam, this copy only)' },
  sampleVoiceNote: { hi: 'Sarvam की हिंदी आवाज़ लाइव मोड और डेमो वीडियो में सुनाई देती है।', en: 'Hindi voice from Sarvam plays in Live mode and in the demo video.' },
  browserVoice: { hi: 'इस डिवाइस की आवाज़ में सुनिए (Sarvam नहीं)', en: "Hear it in this device's voice (not Sarvam)" },
  askHint: { hi: 'कोई सवाल हो तो सेल्वम से पूछिए। जवाब हिंदी में आएगा।', en: 'Ask Selvam anything. His answer comes back in Hindi.' },
  budgetSpeakHint: { hi: 'बजट बोलकर भी बता सकते हैं।', en: 'You can also say your budget.' },
  chooseSpeakHint: { hi: 'कौन से काम करवाने हैं, बोलकर भी बता सकते हैं।', en: 'You can also say which work to do.' },
  budgetSaved: { hi: 'बजट', en: 'Budget' },
  selectedCount: { hi: '{n} काम चुने', en: '{n} selected' },
  nextStepChoose: { hi: 'आगे: काम चुनिए', en: 'Next: choose the work' },
  // DEC-322: the confirmation fingerprint (Hindi reviewed by a native Hindi speaker, 11 Dec 2026; DEC-381).
  fpTitle: { hi: 'पुष्टि कोड', en: 'Confirmation code' },
  fpCaption: { hi: 'इस पुष्टि का छोटा कोड। रसीद पर इससे मिलाइए।', en: 'A short code for this confirmation. Compare it on the receipt.' },
  fpQr: { hi: 'इस QR में पूरा कोड है। इसे स्कैन करके जाँच पेज पर अपनी रिकॉर्ड फ़ाइल जाँचिए।', en: 'This QR holds the full code. Scan it to check your record file on the verify page.' },
  fpQrAlt: { hi: 'जाँच पेज का QR कोड', en: 'QR code for the verify page' },
} as const;

export type StringKey = keyof typeof S;

// ---------------- Lane T (DEC-366): Telugu customer screen ----------------
// For a Telugu case the native half of every pair comes from the Telugu strings table ("c.<key>", src/render/telugu.ts),
// reviewed by a native Telugu speaker (DEC-372, docs/reviews/); a key outside the core flow (or without usable text) shows English.
// The English that names the customer's language says Telugu instead of Hindi.
export type CustomerNative = 'hi' | 'te';
let native: CustomerNative = 'hi';
/** Set once per customer page from the case's language (never sent anywhere). */
export const setCustomerNative = (n: CustomerNative): void => {
  native = n;
};
export const customerNative = (): CustomerNative => native;
/** The core flow (findings, questions, choose the work, budget, confirm, receipt): the only keys drafted in Telugu. */
export const TE_CORE_KEYS: readonly StringKey[] = [
  'title', 'fromSelvam', 'chipSelvam', 'chipRateCard', 'chipConfirmed', 'setBudget', 'chooseWork', 'budgetTitle', 'budgetHelp', 'saveBudget',
  'options', 'noOptions', 'narrow', 'chooseTitle', 'later', 'runningTotal', 'overBudget', 'review', 'reviewTitle', 'change', 'confirmWord',
  'doneTitle', 'laterTitle', 'total', 'priceChanged', 'wasPrice', 'needsReconfirm', 'approved', 'deferred', 'declined', 'waiting',
  'waitingNote', 'back', 'error', 'seeAllWork', 'selvamSees', 'preparingReview', 'saving', 'tapToConfirm', 'reasonNotYet', 'stepFindings',
  'stepAsk', 'stepChoose', 'stepReview', 'stepDone', 'progress', 'role', 'reasonFrom', 'noSpeechApproves', 'budgetSaved', 'selectedCount',
  'nextStepChoose', 'questionsTitle', 'waitingSelvam', 'sendQuestion', 'yourText', 'askHint', 'dirAsked', 'dirAnswered', 'invalidLink',
  'openLinkAgain', 'loading', 'retry', 'next', 'sending', 'audioUnavailable',
];
/** The English a Telugu case shows (and the source of its Telugu draft): "Hindi" becomes "Telugu". */
export const englishForTe = (key: StringKey): string => S[key].en.replace(/\bHindi\b/g, 'Telugu');
const tePair = (key: StringKey): { te?: string; en: string } => {
  const en = englishForTe(key);
  const te = teString(`c.${key}`, en);
  return te === en ? { en } : { te, en };
};
type NativePair = { hi?: string; te?: string; en: string };

/** B8: the exact native/English pair of a key (for the bilingual Tx component). */
export const pair = (key: StringKey): NativePair => (native === 'te' ? tePair(key) : S[key]);
export const t = (key: StringKey, l: UiLocale): string => {
  if (native !== 'te') return S[key][l];
  const p = tePair(key);
  return l === 'en' ? p.en : (p.te ?? p.en);
};
/** Native primary, English under it when the UI locale is English. */
export const both = (key: StringKey): NativePair => pair(key);

// Upgrade (DEC-236): the RO / water-purifier service domain ("ro-" cases). Garage cases use S exactly as above.
// For an RO case the technician is Murugan (मुरुगन), the title names the purifier service, and "the garage" becomes
// "the service centre". Synthetic names, like Selvam and Deepak. Hindi needs native review (lane notes).
export type CustomerDomain = 'garage' | 'ro';
const RO_TITLE = { hi: 'आपके वॉटर प्यूरीफ़ायर की सर्विस', en: 'Your water purifier service' };
const RO_SWAPS: ReadonlyArray<readonly [RegExp, string]> = [
  [/सेल्वम/g, 'मुरुगन'],
  [/Selvam/g, 'Murugan'],
  [/गैराज/g, 'सर्विस सेंटर'],
  [/the garage/g, 'the service centre'],
  [/आपकी गाड़ी/g, 'आपके प्यूरीफ़ायर'],
  [/your vehicle/g, 'your purifier'],
];
const swap = (s: string) => RO_SWAPS.reduce((x, [re, to]) => x.replace(re, to), s);
/** DEC-397: a fixed pair (not a key) in a case's domain: the RO wording swaps the garage names. */
export const pairInDomain = (p: NativePair, domain: CustomerDomain): NativePair => (domain === 'garage' ? p : { ...(p.hi !== undefined ? { hi: swap(p.hi) } : {}), en: swap(p.en) });
/** The pair of a key for a case's domain. */
export const pairFor = (key: StringKey, domain: CustomerDomain): NativePair => {
  // A Telugu RO case: the RO wording has no Telugu drafts (DEC-366), so its swapped keys show English.
  if (native === 'te') return domain === 'garage' ? tePair(key) : { en: swap(englishForTe(key)) };
  if (domain === 'garage') return S[key];
  if (key === 'title') return RO_TITLE;
  return { hi: swap(S[key].hi), en: swap(S[key].en) };
};
