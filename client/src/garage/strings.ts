// B8 (0.2): every fixed label of Selvam's workspace as an exact Tamil/English pair (never machine-translated).
// Tamil is primary; the display choice shows Tamil with English beneath, Tamil only, or English only.
// Tamil strings here were reviewed by a native Tamil speaker (the maintainer) (DEC-135). Slots: {name} is the
// customer's name in English and {nameTa} in Tamil script (falls back to {name}); {n}, {time}, {item}, {days},
// {hours} are numbers or rate-card names.
import type { Pair } from '../ui/tx.tsx';

const S = {
  garage: { ta: 'கேரேஜ்', en: 'Garage' },
  cases: { ta: 'வழக்குகள்', en: 'Cases' },
  caseWord: { ta: 'வழக்கு', en: 'Case' },
  // tabs and header
  tabFindings: { ta: 'கண்டுபிடிப்புகள்', en: 'Findings' },
  tabConversation: { ta: 'உரையாடல்', en: 'Conversation' },
  tabSession: { ta: 'வாடிக்கையாளர்', en: 'Customer & session' },
  workspaceTabs: { ta: 'பணியிடப் பகுதிகள்', en: 'Workspace sections' },
  newCount: { ta: '{n} புதியது', en: '{n} new' },
  customerLang: { ta: 'வாடிக்கையாளர் மொழி', en: 'Customer language' },
  stageRecord: { ta: 'பதிவு செய்யத் தயார்', en: 'Ready to record' },
  stageDecide: { ta: 'கண்டுபிடிப்புகளை முடிவு செய்யுங்கள்', en: 'Decide the findings' },
  stageSend: { ta: 'அனுப்பத் தயார்', en: 'Ready to send' },
  stageWaiting: { ta: '{nameTa} முடிவுக்காகக் காத்திருக்கிறது', en: 'Waiting for {name}' },
  stageReviewing: { ta: '{nameTa} தேர்வைப் பார்க்கிறார்', en: '{name} is reviewing a selection' },
  stageConfirmed: { ta: '{nameTa} உறுதி செய்தார்', en: 'Confirmed by {name}' },
  stageReauth: { ta: 'மீண்டும் உறுதி செய்ய வேண்டும்', en: 'Needs re-confirmation' },
  sumSent: { ta: 'அனுப்பியவை', en: 'Sent' },
  sumSelection: { ta: 'தேர்வு', en: 'Selection' },
  selNone: { ta: 'இன்னும் இல்லை', en: 'None yet' },
  selActive: { ta: 'பார்க்கிறார்', en: 'Reviewing' },
  selConfirmed: { ta: 'உறுதி செய்யப்பட்டது', en: 'Confirmed' },
  selStale: { ta: 'பழையதாகிவிட்டது', en: 'Out of date' },
  sumAuthorised: { ta: 'அனுமதி', en: 'Authorised' },
  receipt: { ta: 'ரசீது', en: 'Receipt' },
  decisionSummary: { ta: 'முடிவுச் சுருக்கம்', en: 'Decision summary' },
  // record / type
  findTitle: { ta: 'மெக்கானிக் கண்டது', en: 'What the mechanic found' },
  findHint: { ta: 'செல்வம் பிரச்சினையைத் தமிழில் சொல்கிறார். வாடிக்கையாளருக்கு எதுவும் போகும் முன் எழுத்து வடிவைச் சரிபாருங்கள்.', en: 'Selvam describes the problem in Tamil. Check the transcript before anything goes to the customer.' },
  recordTa: { ta: 'தமிழில் பேசுங்கள்', en: 'Speak in Tamil' },
  stopTimer: { ta: 'நிறுத்து · {time}', en: 'Stop · {time}' },
  cancel: { ta: 'ரத்து', en: 'Cancel' },
  typeInstead: { ta: 'தட்டச்சு செய்யுங்கள்', en: 'Type instead' },
  listening: { ta: 'பதிவைக் கேட்கிறது…', en: 'Listening to the recording…' },
  readingClip: { ta: 'பதிவு செய்த கிளிப்பைப் படிக்கிறது…', en: 'Reading the recorded clip…' },
  useClip: { ta: 'செல்வத்தின் குரல் குறிப்பை அனுப்பு', en: "Send Selvam's voice note" },
  useAnswerClip: { ta: 'செல்வத்தின் குரல் பதிலை அனுப்பு', en: "Send Selvam's voice reply" },
  recordedSource: { ta: 'செல்வத்தின் குரல் குறிப்பு', en: "Selvam's voice note" },
  playClip: { ta: 'செல்வம் சொல்வதைக் கேளுங்கள்', en: 'Hear Selvam' },
  maintainerVoice: { ta: 'அசல் மெக்கானிக் பதிவு (பராமரிப்பாளரின் சொந்தக் குரல்)', en: "Original mechanic recording (maintainer's own voice)" },
  clipTextOnly: { ta: 'இந்த நகலில் ஒலி இல்லை; பதிவு செய்த எழுத்து வடிவம் பயன்படுத்தப்படும்', en: 'Audio not in this copy: its recorded transcript is used' },
  typeLabel: { ta: 'தமிழில் (அல்லது Tanglish-ல்) தட்டச்சு செய்யுங்கள்', en: 'Type in Tamil (or Tanglish)' },
  checkLabel: { ta: 'தமிழ் எழுத்து வடிவைச் சரிபார்த்துத் திருத்துங்கள்', en: 'Check and correct the Tamil transcript' },
  useTranscript: { ta: 'எழுத்து வடிவை ஏற்று', en: 'Accept the transcript' },
  checkTranslation: { ta: 'மொழிபெயர்ப்பைச் சரிபார்', en: 'Check translation' },
  discard: { ta: 'நீக்கு', en: 'Discard' },
  saving: { ta: 'சேமிக்கிறது…', en: 'Saving…' },
  translatingChecking: { ta: 'மொழிபெயர்த்துச் சரிபார்க்கிறது…', en: 'Translating and checking…' },
  saidTranscript: { ta: 'செல்வம் சொன்னது (எழுத்து வடிவம்)', en: 'Selvam said (transcript)' },
  typedChip: { ta: 'செல்வம் தட்டச்சு செய்தது', en: 'Selvam typed' },
  savedTranscripts: { ta: 'சேமித்த எழுத்து வடிவங்கள்', en: 'Saved transcripts' },
  capped: { ta: '25 விநாடியில் நின்றது (வரம்பு). எழுத்து வடிவின் முடிவைச் சரிபாருங்கள்.', en: 'Stopped at 25 seconds (the limit). Check the end of the transcript.' },
  retry: { ta: 'மீண்டும் முயலுங்கள்', en: 'Retry' },
  tryAgain: { ta: 'மீண்டும் முயலுங்கள்', en: 'Try again' },
  // findings
  decideTitle: { ta: 'ஒவ்வொரு கண்டுபிடிப்பையும் முடிவு செய்யுங்கள்', en: 'Decide each finding' },
  toDecide: { ta: '{n} முடிவு செய்ய வேண்டும்', en: '{n} to decide' },
  needsAttention: { ta: 'கவனம் தேவை: ரேட் கார்டில் இல்லை', en: 'Needs attention: not on the rate card' },
  youSaid: { ta: 'நீங்கள் சொன்னது', en: 'You said' },
  urgencyUrgent: { ta: 'இப்போதே சரி செய்ய', en: 'Fix now' },
  urgencyCanWait: { ta: 'காத்திருக்கலாம்', en: 'Can wait' },
  urgencyUnspecified: { ta: 'சொல்லவில்லை', en: 'Not stated' },
  urgency: { ta: 'அவசரம்', en: 'Urgency' },
  urgencyYouDecide: { ta: 'அவசரம் (நீங்களே முடிவு செய்யுங்கள்)', en: 'Urgency (you decide)' },
  quantity: { ta: 'எண்ணிக்கை', en: 'Quantity' },
  less: { ta: 'குறை', en: 'Less' },
  more: { ta: 'கூட்டு', en: 'More' },
  accept: { ta: 'ஏற்றுக்கொள்', en: 'Accept' },
  edit: { ta: 'திருத்து', en: 'Edit' },
  dismiss: { ta: 'நிராகரி', en: 'Dismiss' },
  map: { ta: 'இணை', en: 'Map' },
  mapTo: { ta: 'ரேட் கார்டு பொருளுடன் இணையுங்கள்…', en: 'Map to a rate-card item…' },
  fromRateCard: { ta: 'ரேட் கார்டிலிருந்து', en: 'From rate card' },
  yourPrice: { ta: 'உங்கள் விலை', en: 'Your price' },
  // DEC-350: price-sanity note (Tamil reviewed by a native Tamil speaker, the maintainer, 11 Dec 2026; DEC-381).
  priceSanity: { ta: 'ரேட் கார்டு: {card}. நீங்கள் வைத்தது: {set}.', en: 'Rate card: {card}. You set {set}.' },
  proposed: { ta: 'முன்மொழிவு', en: 'Proposed' },
  // items
  itemsFor: { ta: '{nameTa}-க்கான பழுது வேலைகள்', en: 'Repair items for {name}' },
  noItems: { ta: 'இன்னும் பொருட்கள் இல்லை', en: 'No items yet' },
  noItemsHint: { ta: 'உங்கள் கண்டுபிடிப்புகளைப் பதிவு செய்யுங்கள், அல்லது தட்டி ஒரு பொருளைச் சேருங்கள்.', en: 'Record your findings, or add an item by tap.' },
  decideFirst: { ta: 'அனுப்பும் முன் {n} கண்டுபிடிப்பை முடிவு செய்யுங்கள்.', en: 'Decide the {n} finding(s) before sending.' },
  sendN: { ta: '{n} பொருளை {nameTa}-க்கு அனுப்பு', en: 'Send {n} to {name}' },
  sendingAll: { ta: 'மொழிபெயர்த்து அனுப்புகிறது…', en: 'Translating and sending…' },
  stPROPOSED: { ta: 'வரைவு, அனுப்பவில்லை', en: 'Draft, not sent' },
  stSENT: { ta: 'அனுப்பியது, காத்திருக்கிறது', en: 'Sent, waiting' },
  stAPPROVED: { ta: 'தட்டி உறுதி செய்தார்', en: 'Confirmed by tap' },
  stDEFERRED: { ta: 'பிறகு', en: 'Later' },
  stDECLINED: { ta: 'வேண்டாம் என்றார்', en: 'Declined' },
  stREAUTH_REQUIRED: { ta: 'மீண்டும் உறுதி தேவை', en: 'Needs re-confirmation' },
  stREMOVED: { ta: 'நீக்கப்பட்டது', en: 'Removed' },
  youMarkedUrgent: { ta: 'நீங்கள் அவசரம் என்றீர்கள்', en: 'You marked urgent' },
  youSaidCanWait: { ta: 'நீங்கள் சொன்னது: காத்திருக்கலாம்', en: 'You said: can wait' },
  unitPrice: { ta: 'ஒரு பொருளின் விலை (₹)', en: 'Unit price (₹)' },
  applyChange: { ta: 'மாற்றத்தைச் சேமி', en: 'Apply change' },
  remove: { ta: 'நீக்கு', en: 'Remove' },
  yesRemove: { ta: 'ஆம், நீக்கு', en: 'Yes, remove' },
  removeVoids: { ta: 'நீக்கு ({nameTa} உறுதி ரத்தாகும்)', en: "Remove (voids {name}'s confirmation)" },
  changeWarn: { ta: 'உறுதி செய்த பொருளை மாற்றினால், {nameTa} மீண்டும் உறுதி செய்ய வேண்டும்.', en: 'Changing a confirmed item asks {name} to confirm again.' },
  changeWarnSel: { ta: '{nameTa} இப்போது பார்க்கும் தேர்வு பழையதாகிவிடும்.', en: "{name}'s current review becomes out of date." },
  enterPrice: { ta: 'ரூபாயில் விலையை உள்ளிடுங்கள்.', en: 'Enter a price in rupees.' },
  addByTap: { ta: 'பழுது வேலையைச் சேருங்கள்', en: 'Add a repair item' },
  searchCard: { ta: 'தேடுங்கள்: brake, chain, பிரேக்…', en: 'Search: brake, chain, பிரேக்…' },
  searchLabel: { ta: 'ரேட் கார்டில் தேடு', en: 'Search the rate card' },
  addItem: { ta: '{item} சேர்', en: 'Add {item}' },
  chooseItem: { ta: 'ஒரு பொருளைத் தேர்ந்தெடுங்கள்', en: 'Choose an item' },
  adding: { ta: 'சேர்க்கிறது…', en: 'Adding…' },
  // reasons
  selvamSaid: { ta: 'செல்வம் சொன்னது', en: 'Selvam said' },
  machineSees: { ta: 'இயந்திர மொழிபெயர்ப்பு · {nameTa} பார்ப்பது', en: 'Machine-translated · {name} sees' },
  tamilCheck: { ta: 'தமிழ்ச் சரிபார்ப்பு', en: 'Tamil check' },
  mayChange: { ta: 'இந்த மொழிபெயர்ப்பு பொருளை மாற்றக்கூடும்', en: 'This translation may change the meaning' },
  checkInTamil: { ta: 'தமிழில் சரிபார்', en: 'Check in Tamil' },
  checking: { ta: 'சரிபார்க்கிறது…', en: 'Checking…' },
  translatedOnSend: { ta: 'அனுப்பும்போது {nameTa}-க்காக மொழிபெயர்க்கப்படும்.', en: 'Translated for {name} when you send.' },
  reasonNotShown: { ta: 'காரணம் {nameTa}-க்குக் காட்டப்படவில்லை.', en: 'Reason not shown to {name}.' },
  seesItemOnly: { ta: '{nameTa} பொருளையும் விலையையும் மட்டும் பார்க்கிறார்.', en: '{name} sees the item and price only.' },
  translateAgain: { ta: 'மீண்டும் மொழிபெயர்', en: 'Translate again' },
  translating: { ta: 'மொழிபெயர்க்கிறது…', en: 'Translating…' },
  newWouldSee: { ta: 'புதிய மொழிபெயர்ப்பு · {nameTa} பார்ப்பது', en: 'New translation · {name} would see' },
  noTamilCheck: { ta: '(தமிழ்ச் சரிபார்ப்பு கிடைக்கவில்லை)', en: '(Tamil check not available)' },
  // Phase 4 D6: the same reviewed words as noTamilCheck, without the brackets; followed by the Retry control
  tamilCheckUnavailable: { ta: 'தமிழ்ச் சரிபார்ப்பு கிடைக்கவில்லை', en: 'Tamil check unavailable' },
  useThisTranslation: { ta: 'இந்த மொழிபெயர்ப்பைப் பயன்படுத்து', en: 'Use this translation' },
  keepCurrent: { ta: 'இப்போதையதையே வை', en: 'Keep the current one' },
  // questions and answers
  questionsFrom: { ta: '{nameTa}-இன் கேள்விகள்', en: "{name}'s questions" },
  noQuestions: { ta: 'இன்னும் கேள்விகள் இல்லை. அவை தமிழில் மொழிபெயர்க்கப்பட்டு இங்கே வரும்.', en: 'No questions yet. They appear here, translated into Tamil.' },
  fromHindi: { ta: 'இந்தியிலிருந்து இயந்திர மொழிபெயர்ப்பு', en: 'Machine-translated from Hindi' },
  qNotTranslated: { ta: 'கேள்வியை மொழிபெயர்க்க முடியவில்லை. வாடிக்கையாளரை மீண்டும் தட்டச்சு செய்யச் சொல்லுங்கள்.', en: 'The question could not be translated. Ask the customer to type it again.' },
  customerSaid: { ta: '{nameTa} சொன்னது', en: '{name} said' },
  youAnswered: { ta: 'நீங்கள் சொன்ன பதில்', en: 'You answered' },
  customerHears: { ta: '{nameTa} கேட்பது (இயந்திர மொழிபெயர்ப்பு)', en: '{name} hears (machine-translated)' },
  yourAnswer: { ta: 'உங்கள் பதில்', en: 'Your answer' },
  tamilCheckBack: { ta: 'தமிழ்ச் சரிபார்ப்பு · பொருளைச் சரிபார்க்க மீண்டும் தமிழில்', en: 'Tamil check · Back into Tamil, so you can check the meaning' },
  willSee: { ta: '{nameTa} பார்ப்பது (இயந்திர மொழிபெயர்ப்பு)', en: '{name} will see (machine-translated)' },
  // Finale Phase 2 (A3): a pass never claims there is no problem (DEC-172).
  gatePass: { ta: 'தானியங்கி சரிபார்ப்பில் தெரிந்த ஆபத்தான முறை எதுவும் இல்லை. அது எல்லாவற்றையும் கண்டுபிடிக்காது. அனுப்பும் முன் தமிழ்ச் சரிபார்ப்பைப் படியுங்கள்.', en: 'Automatic check found no known risky pattern. It cannot catch everything. Read the Tamil read-back before you send.' },
  // Finale Phase 2 (A3): one bilingual line per deterministic screen (src/understand/translation-risk.ts). Drafts.
  riskSensitiveAdded: { ta: 'நீங்கள் சொல்லாத உணர்ச்சிகரமான சொற்கள் இந்த மொழிபெயர்ப்பில் உள்ளன.', en: 'The translation contains sensitive wording that is not in what you said.' },
  riskSensitiveSaid: { ta: 'நீங்கள் சொன்ன உணர்ச்சிகரமான சொற்கள் இதில் உள்ளன. வாடிக்கையாளர் அதை நீங்கள் சொன்னபடியே பார்ப்பார்.', en: 'This contains sensitive wording that you said. The customer will see it as you said it.' },
  // GL_SECOND_TRANSLATOR=1 only: warn-only anchor cross-check (a second translation by the same vendor). Tamil reviewed 11 Dec 2026 (DEC-381).
  crossCheck: { ta: 'குறுக்குச் சரிபார்ப்பு', en: 'Cross-check' },
  crossCheckHint: { ta: 'இரண்டாவது மொழிபெயர்ப்பு சில முக்கிய விவரங்களில் வேறுபடுகிறது. அனுப்பும் முன் தமிழ்ச் சரிபார்ப்பைப் படியுங்கள். இது அனுப்புவதைத் தடுக்காது.', en: 'A second translation differs on a key detail. Read the Tamil read-back before you send. This does not stop sending.' },
  riskSource: { ta: 'மொழிபெயர்க்கப்பட்ட உரை நீங்கள் சரிபார்த்த உரை அல்ல.', en: 'The text that was translated is not the text you checked.' },
  riskAddedHindi: { ta: 'நீங்கள் சொன்னதை விட இந்தி மிக நீளமாக உள்ளது.', en: 'The Hindi is much longer than what you said.' },
  riskAddedBack: { ta: 'தமிழில் திரும்பப் படிக்கும்போது, நீங்கள் சொன்னதை விட மிக நீளமாக உள்ளது.', en: 'Read back into Tamil, it is much longer than what you said.' },
  riskLeakTamil: { ta: 'இந்தியில் தமிழ் எழுத்துகள் உள்ளன.', en: 'The Hindi contains Tamil letters.' },
  riskLeakTanglish: { ta: 'நீங்கள் சொல்லாத, ஆங்கில எழுத்தில் எழுதிய தமிழ்ச் சொற்கள் மொழிபெயர்ப்பில் உள்ளன.', en: 'The translation contains romanised Tamil words you did not say.' },
  simpler: { ta: 'எளிய வார்த்தைகள்', en: 'Use simpler wording' },
  simplerHint: { ta: 'எளிய வார்த்தைகளைப் பயன்படுத்துங்கள்: ஒவ்வொரு பொருளுக்கும் ஒரு சிறிய வாக்கியம், உதாரணமாக "பிரேக் இப்பவே மாத்தணும்."', en: 'Use simpler words: one short sentence per item, for example "பிரேக் இப்பவே மாத்தணும்."' },
  override: { ta: 'நான் சரிபார்த்தேன், இருந்தாலும் அனுப்பு (பதிவாகும்)', en: 'I checked it, send anyway (recorded)' },
  sendAnswer: { ta: '{nameTa}-க்குப் பதிலை அனுப்பு', en: 'Send answer to {name}' },
  sendingShort: { ta: 'அனுப்புகிறது…', en: 'Sending…' },
  changeWords: { ta: 'என் வார்த்தைகளை மாற்று', en: 'Change my words' },
  askedQuestion: { ta: '{nameTa} ஒரு கேள்வி கேட்டார்', en: '{name} asked a question' },
  answerInTamil: { ta: 'தமிழில் பதில் சொல்லுங்கள்', en: 'Answer it in Tamil' },
  // customer & session
  customerLink: { ta: 'வாடிக்கையாளர் இணைப்பு', en: 'Customer link' },
  linkActive: { ta: 'செயலில் உள்ளது', en: 'Active' },
  linkRevoked: { ta: 'ரத்து செய்யப்பட்டது', en: 'Revoked' },
  linkNone: { ta: 'இன்னும் உருவாக்கவில்லை', en: 'Not created yet' },
  linkSample: { ta: 'இந்த மாதிரியில் {nameTa}-இன் போன் ஏற்கனவே இணைக்கப்பட்டுள்ளது (வலதுபுறம்).', en: "In this demo, {name}'s phone is already connected (on the right)." },
  shownOnce: { ta: 'ஒருமுறை மட்டும் காட்டப்படும். {nameTa} QR-ஐ ஸ்கேன் செய்யட்டும், அல்லது இணைப்பை அனுப்புங்கள்.', en: 'Shown once. Let {name} scan the code or send the link.' },
  copyLink: { ta: 'இணைப்பை நகலெடு', en: 'Copy link' },
  linkCopied: { ta: 'இணைப்பு நகலெடுக்கப்பட்டது', en: 'Link copied' },
  copyFailed: { ta: 'நகலெடுக்க முடியவில்லை. இணைப்பைத் தேர்ந்தெடுத்து நகலெடுங்கள்.', en: 'Could not copy. Select the link and copy it.' },
  shareWa: { ta: 'WhatsApp-ல் பகிர்', en: 'Share on WhatsApp' },
  linkShownBefore: { ta: 'உருவாக்கியபோது இணைப்பு காட்டப்பட்டது. {nameTa}-க்கு மீண்டும் தேவைப்பட்டால் புதிய இணைப்பை உருவாக்குங்கள்.', en: 'The link was shown when it was created. Create a new one if {name} needs it again.' },
  newLink: { ta: 'புதிய இணைப்பு (பழையது வேலை செய்யாது)', en: 'New link (old one stops working)' },
  createLink: { ta: 'வாடிக்கையாளர் இணைப்பை உருவாக்கு', en: 'Create customer link' },
  // Phase 2 (B5): the Live link card near the top, and the session card without the link.
  revokeLink: { ta: 'இணைப்பை ரத்து செய்', en: 'Revoke link' },
  working: { ta: 'செயலாக்குகிறது…', en: 'Working…' },
  linkLifetime: { ta: 'ஒவ்வொரு இணைப்பும் {hours} மணி நேரம் செல்லும்.', en: 'Each link works for {hours} hours.' },
  retention: { ta: 'இந்த வழக்கும் அதன் பதிவும் {days} நாட்களுக்குப் பிறகு தானாக நீக்கப்படும்.', en: 'This case and its record are deleted automatically after {days} days.' },
  audioMemory: { ta: 'பதிவுகளின் ஒலி நினைவகத்தில் மட்டுமே இருக்கும்; சேமிக்கப்படாது.', en: 'Recording audio stays in memory only; it is not stored.' },
  retentionTitle: { ta: 'தரவு வைத்திருத்தல்', en: 'Data retention' },
  whatSees: { ta: '{nameTa} பார்ப்பது', en: 'What {name} sees' },
  recordTitle: { ta: 'உரையாடல் பதிவேடு', en: 'Conversation log' },
  recordHint: { ta: 'ஒவ்வொரு பதிவும் இந்த வழக்கின் hash-chain பதிவில் உள்ளது.', en: "Every entry is hash-chained in this case's record." },
  deleteCase: { ta: 'வழக்கை நீக்கு', en: 'Delete case' },
  deleteHint: { ta: 'இது வழக்கையும், அதன் பதிவையும், வாடிக்கையாளர் இணைப்பையும் நீக்கும்.', en: 'This removes the case, its record and its customer link.' },
  deleteAgain: { ta: 'நிரந்தரமாக நீக்க மீண்டும் தட்டுங்கள்', en: 'Tap again to delete for good' },
  // authorised work
  authorised: { ta: 'அனுமதிக்கப்பட்ட வேலை', en: 'Authorised work' },
  nothingConfirmed: { ta: 'இன்னும் எதுவும் உறுதி செய்யப்படவில்லை. {nameTa} உறுதி பொத்தானைத் தட்டினால் மட்டுமே வேலை அனுமதிக்கப்படும்.', en: "Nothing confirmed yet. Only {name}'s tap on Confirm authorises work." },
  totalAuthorised: { ta: 'மொத்த அனுமதி', en: 'Total authorised' },
  waitingReconfirm: { ta: 'மீண்டும் உறுதிக்காகக் காத்திருக்கிறது', en: 'Waiting for re-confirmation' },
  later: { ta: 'பிறகு', en: 'Later' },
  openReceipt: { ta: 'ரசீதைத் திற', en: 'Open the receipt' },
  reconfirmBanner: { ta: '{nameTa} சில பொருட்களை மீண்டும் உறுதி செய்ய வேண்டும்', en: '{name} has items to confirm again' },
  reconfirmBody: { ta: 'ரசீது முந்தைய உறுதியையும் மாற்றத்தையும் காட்டுகிறது.', en: 'The receipt shows the earlier confirmation and the change.' },
  // B10 Phase 5
  waitingNewPrice: { ta: '{nameTa} புதிய விலையை உறுதி செய்யக் காத்திருக்கிறது', en: 'Waiting for {name} to confirm the new price' },
  showOnPhone: { ta: '{nameTa}-இன் போனில் காட்டு', en: "Show on {name}'s phone" },
  // misc
  reconnecting: { ta: 'மீண்டும் இணைக்கிறது…', en: 'Reconnecting…' },
  refreshNow: { ta: 'இப்போது புதுப்பி', en: 'Refresh now' },
  readOnly: { ta: 'இந்த வழக்கை மாற்ற முடியாது: அதன் பதிவு சரிபார்ப்பில் தோல்வியடைந்தது.', en: 'This case cannot be changed: its record failed verification.' },
  speechPaused: { ta: 'இந்த சர்வரில் நேரடிப் பேச்சு இப்போது நிறுத்தப்பட்டுள்ளது.', en: 'Live speech is paused on this server.' },
  loadingCase: { ta: 'வழக்கைத் திறக்கிறது…', en: 'Loading the case' },
  signInAgain: { ta: 'மீண்டும் உள்நுழையுங்கள்', en: 'Please sign in again' },
  sessionEnded: { ta: 'உங்கள் கேரேஜ் அமர்வு முடிந்துவிட்டது.', en: 'Your garage session has ended.' },
  goSignIn: { ta: 'உள்நுழைவுக்குச் செல்', en: 'Go to sign-in' },
  caseGone: { ta: 'இந்த வழக்கு இப்போது இல்லை', en: 'This case no longer exists' },
  backToCases: { ta: 'வழக்குகளுக்குத் திரும்பு', en: 'Back to cases' },
  // mic and speech errors
  micInsecure: { ta: 'மைக்கிற்குப் பாதுகாப்பான (https) முகவரி தேவை. டனல் இணைப்பைப் பயன்படுத்துங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'The microphone needs a secure (https) address. Use the tunnel link, or type instead.' },
  micUnsupported: { ta: 'இந்த உலாவி ஒலியைப் பதிவு செய்ய முடியாது. தட்டச்சு செய்யுங்கள்.', en: 'This browser cannot record audio. Please type instead.' },
  micPermission: { ta: 'மைக் அனுமதி மறுக்கப்பட்டது. உலாவி அமைப்பில் அனுமதியுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'Microphone permission was denied. Allow it in the browser settings, or type instead.' },
  micNone: { ta: 'மைக் கிடைக்கவில்லை. தட்டச்சு செய்யுங்கள்.', en: 'No microphone was found. Please type instead.' },
  micBusy: { ta: 'மைக் வேறு செயலியில் பயன்பாட்டில் உள்ளது. அதை மூடி மீண்டும் முயலுங்கள்.', en: 'The microphone is busy in another app. Close it and try again.' },
  micTooLarge: { ta: 'பதிவு மிகப் பெரியது. சுருக்கமாகப் பேசுங்கள்.', en: 'The recording is too large. Please keep it shorter.' },
  micFailed: { ta: 'பதிவு தோல்வியடைந்தது. மீண்டும் முயலுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'Recording failed. Try again, or type instead.' },
  errLanguage: { ta: 'இந்த மொழி புரியவில்லை. தமிழில் பேசுங்கள்.', en: 'I could not understand this language. Please speak Tamil.' },
  errNothing: { ta: 'எதுவும் கேட்கவில்லை. மீண்டும் முயலுங்கள்.', en: 'I could not hear anything. Please try again.' },
  errPaused: { ta: 'இந்த சர்வரில் நேரடிப் பேச்சு நிறுத்தப்பட்டுள்ளது. தட்டச்சு செய்யுங்கள்.', en: 'Live speech is paused on this server. Please type instead.' },
  errKeyNotSet: { ta: 'பேச்சுச் சேவை key அமைக்கப்படவில்லை. தட்டச்சு செய்யுங்கள்.', en: 'Speech provider key not set. Please type instead.' },
  errNeedsKey: { ta: 'புதிய பதிவை எழுத்தாக்க Sarvam key தேவை. பதிவு செய்த கிளிப்பைப் பயன்படுத்துங்கள், அல்லது key சேர்த்து நேரடியாக இயக்குங்கள்.', en: 'Transcribing a new recording needs a Sarvam key. Use a recorded clip or add a key to run this live.' },
  errRate: { ta: 'அதிகக் கோரிக்கைகள். சிறிது நேரம் கழித்து முயலுங்கள்.', en: 'Too many requests. Wait a moment and try again.' },
  errSpeech: { ta: 'பேச்சுச் சேவை பதில் தரவில்லை. மீண்டும் முயலுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'The speech service did not answer. Retry, or type instead.' },
  errOffline: { ta: 'இணைப்பு இல்லை. மீண்டும் முயலுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'No connection. Retry, or type instead.' },
  // finale Phase 1 (bugs 1, 2, 4): one plain line per speech failure category
  errKeyRejected: { ta: 'பேச்சுச் சேவை API key-ஐ ஏற்கவில்லை. key-ஐச் சரிபாருங்கள், அல்லது டெமோவைப் பயன்படுத்துங்கள். தட்டச்சும் செய்யலாம்.', en: 'The speech service did not accept the API key. Check the key, or use the Guided demo. You can also type instead.' },
  errNoCredits: { ta: 'இந்தக் கணக்கிலிருந்து வரும் கோரிக்கைகளைப் பேச்சுச் சேவையால் இப்போது செயல்படுத்த முடியவில்லை. தட்டச்சு செய்யுங்கள், அல்லது வழிகாட்டும் டெமோவைப் பயன்படுத்துங்கள்.', en: 'The speech service cannot process requests from this account right now. Type instead, or use the Guided demo.' },
  errTooLong: { ta: 'பதிவு மிக நீளமாக உள்ளது (அதிகபட்சம் 25 விநாடி). சிறிய பதிவு செய்யுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'The recording is too long (25 seconds at most). Record a shorter clip, or type instead.' },
  errTooLarge: { ta: 'பதிவுக் கோப்பு மிகப் பெரியது. சிறிய பதிவு செய்யுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'The recording file is too large. Record a shorter clip, or type instead.' },
  errEmpty: { ta: 'எந்த ஒலியும் பதிவாகவில்லை. மைக்கைச் சரிபார்த்து மீண்டும் பதிவு செய்யுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'No sound was recorded. Check the microphone and record again, or type instead.' },
  errFormat: { ta: 'இந்த browser பதிவு செய்யும் வடிவம் ஆதரிக்கப்படவில்லை. Chrome அல்லது Safari-ஐப் பயன்படுத்துங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'This browser records in a format the app cannot use. Use current Chrome or Safari, or type instead.' },
  errAudioRejected: { ta: 'பேச்சுச் சேவையால் இந்தப் பதிவைப் பயன்படுத்த முடியவில்லை. சிறிய, தெளிவான பதிவு செய்யுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'The speech service could not use this recording. Record a shorter, clear clip, or type instead.' },
  errInvalidUpload: { ta: 'பதிவு சரியாக வந்து சேரவில்லை. மீண்டும் பதிவு செய்யுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'The recording did not arrive correctly. Record again, or type instead.' },
  errUnavailable: { ta: 'பேச்சுச் சேவை இப்போது பிஸியாக உள்ளது அல்லது பதில் தரவில்லை. சில விநாடி கழித்து மீண்டும் முயலுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'The speech service is busy or not responding. Wait a few seconds and tap Retry, or type instead.' },
  errTimeout: { ta: '35 விநாடியில் பதில் வரவில்லை, காத்திருப்பது நிறுத்தப்பட்டது. மீண்டும் முயலுங்கள் (அதே பதிவு), அல்லது தட்டச்சு செய்யுங்கள்.', en: 'No answer after 35 seconds, so I stopped waiting. Tap Retry (same recording), or type instead.' },
  errCancelled: { ta: 'காத்திருப்பது நிறுத்தப்பட்டது. இந்த வழக்கில் எந்த எழுத்து வடிவமும் சேர்க்கப்படவில்லை. மீண்டும் பதிவு செய்யுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.', en: 'Stopped waiting. No transcript was added to this case. Record again, or type instead.' },
  cancelListening: { ta: 'கேட்பதை ரத்து செய்', en: 'Cancel' },
  // finale Phase 1 (fix 7): the recorded clip in a Live case
  // Phase 4 D7: the provenance stays visible in five words; the details are in the (i) (liveClipNote, liveClipDraft)
  liveClipTitle: { ta: 'பதிவு செய்த கிளிப் · நேரடிப் பேச்சு அல்ல', en: 'Recorded clip · not live speech' },
  liveClipNote: { ta: 'பராமரிப்பாளர் முன்பே பதிவு செய்த தமிழ் கிளிப் (A1), இப்போது Saaras மூலம் எழுத்தாக்கப்படும். மைக்கும் வேலை செய்யும்.', en: "The maintainer's own Tamil recording (A1), transcribed now by the real Saaras service. The microphone still works." },
  liveClipSend: { ta: 'பதிவு செய்த கிளிப்பை அனுப்பு', en: 'Send the recorded clip' },
  liveClipDraft: { ta: 'உள்ளீடு: பதிவு செய்த கிளிப் (பராமரிப்பாளரின் குரல்), நேரடிப் பேச்சு அல்ல. சரிபார்த்துப் பயன்படுத்துங்கள்.', en: "Input: the recorded clip (the maintainer's voice), not live speech. Check it, then use it." },
  liveClipChip: { ta: 'பதிவு செய்த கிளிப்', en: 'Recorded clip' },
  // finale Phase 1 (fix 8): where Deepak's link points
  linkBaseLoopback: { ta: 'இந்த முகவரி localhost: {nameTa}-இன் போனில் இணைப்பு திறக்காது. https tunnel முகவரி வழியாக /garage-ஐத் திறந்து, பிறகு இணைப்பை உருவாக்குங்கள்.', en: "This address is localhost: {name}'s phone cannot open the link. Open /garage through the https tunnel address, then create the link." },
  linkBasePublicHttp: { ta: 'பொது முகவரியில் http மட்டும் ({host}): போனின் மைக் வேலை செய்யாது. https tunnel முகவரியைப் பயன்படுத்துங்கள்.', en: "Plain http on a public address ({host}): the phone's microphone will not work. Use the https tunnel address." },
  linkBaseIgnored: { ta: 'GL_PUBLIC_URL பயன்படுத்தப்படவில்லை ({reason}); இணைப்புகள் இந்த முகவரியைப் பயன்படுத்தும்.', en: 'GL_PUBLIC_URL was ignored ({reason}); links use this address instead.' },
  // finale Phase 1 (fix 10): Guided demo shortcut from a Live case
  guidedShortcut: { ta: 'வழிகாட்டும் டெமோவைத் திற (புதிய tab)', en: 'Open the Guided demo (new tab)' },
  // Phase 4 D7: short forms from the reviewed sentences; the full sentence is in the (i)
  guidedShortcutNote: { ta: 'நேரடி வழக்கு இந்த tab-இல் திறந்திருக்கும்.', en: 'Live case stays open here.' },
  guidedShortcutNoteFull: { ta: 'இந்த நேரடி வழக்கு இந்த tab-இல் அப்படியே திறந்திருக்கும். திரும்ப வர டெமோ tab-ஐ மூடுங்கள்.', en: 'This Live case stays open in this tab. Close the demo tab to come back.' },
  draftRestored: { ta: 'எழுத்து மீட்கப்பட்டது.', en: 'Draft restored.' },
  aboutThis: { ta: 'இது பற்றி', en: 'About this' },
  // B9
  clipSecs: { ta: '{secs} வி', en: '{secs} sec' },
  voiceNotes: { ta: 'குரல் குறிப்புகள்', en: 'Voice notes' },
  voiceNotesCaption: { ta: 'இந்த வழக்கில் கேட்கக்கூடிய ஒவ்வொரு குரலும், யார் பேசுகிறார்கள் என்பதுடன்.', en: 'Every voice you can hear in this case, and who is speaking.' },
  vnFindings: { ta: 'செல்வம்: அவர் கண்டது', en: 'Selvam: what he found' },
  vnReply: { ta: 'செல்வம்: {nameTa}-இன் கேள்விக்குப் பதில்', en: "Selvam: his reply to {name}'s question" },
  vnSend: { ta: 'இந்தக் குரல் குறிப்பை அனுப்பு', en: 'Send this voice note' },
  vnAfterQuestion: { ta: '{nameTa} கேள்வி கேட்ட பிறகு', en: 'After {name} asks' },
  vnCustomer: { ta: '{nameTa}: போனில் சொல்வது (எழுத்து மட்டும்)', en: '{name}: what he says on the phone (text only)' },
  vnCustomerQuestion: { ta: '{nameTa}-இன் கேள்வி', en: "{name}'s question" },
  vnCustomerBudget: { ta: '{nameTa}-இன் பட்ஜெட்', en: "{name}'s budget" },
  vnCustomerSelection: { ta: '{nameTa}-இன் தேர்வு', en: "{name}'s choice" },
  addCaption: { ta: 'ரேட் கார்டிலிருந்து தட்டிச் சேருங்கள்; விலை ரேட் கார்டிலிருந்து வரும்.', en: 'Tap an item from the rate card; the price comes from the rate card.' },
  convCaption: { ta: '{nameTa} இந்தியில் கேட்கிறார் → நீங்கள் தமிழில் படிக்கிறீர்கள். நீங்கள் தமிழில் பதில் சொல்கிறீர்கள் → {nameTa} இந்தியில் படிக்கிறார்.', en: '{name} asks in Hindi → you read it in Tamil. You answer in Tamil → {name} reads it in Hindi.' },
  sessionCaption: { ta: 'இணைப்பு, அதன் காலம் மற்றும் தரவு வைத்திருத்தல்.', en: 'The link, how long it works, and how long data is kept.' },
  decisionCaption: { ta: '{nameTa} தட்டி உறுதி செய்த வேலை மட்டும்.', en: "Only the work {name} confirmed with his own tap." },
  logCaption: { ta: 'ஒவ்வொரு நிகழ்வும் hash-chain பதிவில், நேர வரிசையில்.', en: 'Every event, in order, as it is kept in the hash-chained record.' },
  collapse: { ta: 'சுருக்கு', en: 'Collapse' },
  allItems: { ta: 'எல்லாப் பொருட்களும் ({n})', en: 'All items ({n})' },
  expand: { ta: 'விரி', en: 'Expand' },
  provInfo: { ta: 'இது எங்கிருந்து வந்தது', en: 'Where this comes from' },
  questionDir: { ta: '{nameTa} இந்தியில் கேட்டது → உங்களுக்குத் தமிழில்', en: '{name} asked in Hindi → shown to you in Tamil' },
  answerDir: { ta: 'நீங்கள் தமிழில் சொன்னது → {nameTa}-க்கு இந்தியில்', en: 'You answered in Tamil → {name} reads it in Hindi' },
  liveNeedsKeyTitle: { ta: 'நேரடிப் பணியிடத்திற்குப் பேச்சுச் சேவை key தேவை', en: 'The live workspace needs a speech key' },
  liveNeedsKeyBody: { ta: 'டெமோ முழு ஓட்டத்தையும் key இல்லாமல் காட்டுகிறது.', en: 'The demo shows the full flow with no key.' },
} as const satisfies Record<string, Pair>;

export type GKey = keyof typeof S;
export const G: Record<GKey, Pair> = S;

// Upgrade (DEC-236): per-domain words for the RO / water-purifier service ("ro-" cases). Garage cases use S exactly
// as above. For RO the technician is Murugan (முருகன்) and the default customer Priya (ப்ரியா): synthetic names, like
// Selvam and Deepak. The Tamil of the swap words below needs native review (lane notes).
// Domain labels, shown only with GL_DOMAIN_RO=1 (Tamil reviewed by a native Tamil speaker, the maintainer, 11 Dec 2026; DEC-381).
export type GarageDomain = 'garage' | 'ro';
export const DOMAIN_LABEL: Readonly<Record<GarageDomain, Pair>> = {
  garage: { ta: 'டூ-வீலர் கேரேஜ்', en: 'Two-wheeler garage' },
  ro: { ta: 'ஆர்ஓ / வாட்டர் ப்யூரிஃபையர் சர்வீஸ்', en: 'RO / water purifier service' },
};
/** New-case form: what is being serviced, and the default (synthetic) customer names. */
export const DOMAIN_FORM: Readonly<Record<GarageDomain, { readonly subject: Pair; readonly subjectDefault: string; readonly customer: string; readonly customerTa: string }>> = {
  garage: { subject: { ta: 'வண்டி', en: 'Vehicle' }, subjectDefault: 'Demo bike', customer: 'Deepak', customerTa: 'தீபக்' },
  ro: { subject: { ta: 'வாட்டர் ப்யூரிஃபையர்', en: 'Water purifier' }, subjectDefault: 'Kitchen RO purifier', customer: 'Priya', customerTa: 'ப்ரியா' },
};
export const TECHNICIAN: Readonly<Record<GarageDomain, Pair>> = { garage: { ta: 'செல்வம்', en: 'Selvam' }, ro: { ta: 'முருகன்', en: 'Murugan' } };
const RO_SWAPS: ReadonlyArray<readonly [RegExp, string]> = [
  [/brake, chain, பிரேக்/g, 'membrane, filter, மெம்பரேன்'],
  [/செல்வத்தின்/g, 'முருகனின்'],
  [/செல்வம்/g, 'முருகன்'],
  [/Selvam/g, 'Murugan'],
  [/மெக்கானிக்/g, 'டெக்னீஷியன்'],
  [/\bmechanic\b/g, 'technician'],
  [/கேரேஜ்/g, 'சர்வீஸ்'],
  [/\bgarage\b/g, 'service'],
  [/\bGarage\b/g, 'Service'],
];
const swap = (s: string | undefined) => (s === undefined ? undefined : RO_SWAPS.reduce((x, [re, to]) => x.replace(re, to), s));
/** A label for a case's domain: unchanged for the garage; technician and "garage" words swapped for RO. */
/** DEC-374: the customer language's name in Tamil, one form per grammatical case (no substring swap). */
export type TaCase = 'nom' | 'acc' | 'loc' | 'abl' | 'dat';
export const TA_LANGUAGE_FORMS: Readonly<Record<'hi' | 'te', Readonly<Record<TaCase, string>>>> = {
  hi: { nom: 'இந்தி', acc: 'இந்தியை', loc: 'இந்தியில்', abl: 'இந்தியிலிருந்து', dat: 'இந்திக்கு' },
  te: { nom: 'தெலுங்கு', acc: 'தெலுங்கை', loc: 'தெலுங்கில்', abl: 'தெலுங்கிலிருந்து', dat: 'தெலுங்குக்கு' },
};
/** The Tamil strings that name the customer language, and the case form of each mention, in order of appearance. */
export const TA_LANGUAGE_SLOTS: Readonly<Partial<Record<GKey, readonly TaCase[]>>> = {
  fromHindi: ['abl'],
  riskAddedHindi: ['nom'],
  riskLeakTamil: ['loc'],
  convCaption: ['loc', 'loc'],
  questionDir: ['loc'],
  answerDir: ['loc'],
};
/** Rewrites each Hindi mention (exactly the Hindi form of its slot, in order) with the target language's form. */
export function taWithLanguage(k: GKey, ta: string, lang: 'hi' | 'te'): string {
  const slots = TA_LANGUAGE_SLOTS[k];
  if (!slots || lang === 'hi') return ta;
  let out = '';
  let rest = ta;
  for (const c of slots) {
    const at = rest.indexOf(TA_LANGUAGE_FORMS.hi[c]);
    if (at < 0) throw new Error(`Tamil string ${k}: no ${c} form of the language name`);
    out += rest.slice(0, at) + TA_LANGUAGE_FORMS[lang][c];
    rest = rest.slice(at + TA_LANGUAGE_FORMS.hi[c].length);
  }
  return out + rest;
}
/** Lane T: a Telugu case names Telugu where the strings say Hindi; Tamil uses the per-case table above (DEC-374). */
export function forTelugu(k: GKey, p: Pair, te: boolean): Pair {
  if (!te) return p;
  return { en: p.en.replace(/\bHindi\b/g, 'Telugu'), ...(p.hi !== undefined ? { hi: p.hi } : {}), ...(p.ta !== undefined ? { ta: taWithLanguage(k, p.ta, 'te') } : {}) };
}
/** DEC-379: a case-history chip (server/views.ts writes the garage's English, e.g. "Selvam said") in the case's
 * domain, through the same swap table: "Murugan said" on an RO case; every garage chip unchanged. */
export const feedChip = (chip: string, domain: GarageDomain): string => (domain === 'garage' ? chip : swap(chip)!);
export function forDomain(p: Pair, domain: GarageDomain): Pair {
  if (domain === 'garage') return p;
  return { en: swap(p.en)!, ...(p.hi !== undefined ? { hi: swap(p.hi)! } : {}), ...(p.ta !== undefined ? { ta: swap(p.ta)! } : {}) };
}
