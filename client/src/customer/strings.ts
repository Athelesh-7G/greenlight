// Customer screen labels (UI locale only; content text comes from the server templates).
import type { UiLocale } from '../lib/locale.ts';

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
  speechPaused: { hi: 'लाइव आवाज़ अभी रुकी हुई है। आप पढ़कर पक्का कर सकते हैं।', en: 'Live speech paused. You can still read and confirm.' },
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
  waiting: { hi: 'सेल्वम अभी काम भेज रहे हैं।', en: 'Selvam has not sent any work yet.' },
  back: { hi: '← पीछे', en: '← Back' },
  error: { hi: 'कुछ गड़बड़ हुई। फिर से कोशिश कीजिए।', en: 'Something went wrong. Please try again.' },
  broken: { hi: 'इस मामले को बदला नहीं जा सकता; इसका रिकॉर्ड जाँच में विफल रहा।', en: 'This case cannot be changed; its record failed verification.' },
} as const;

export type StringKey = keyof typeof S;
export const t = (key: StringKey, l: UiLocale): string => S[key][l];
/** Hindi primary, English under it when the UI locale is English. */
export const both = (key: StringKey): { hi: string; en: string } => S[key];
