# Hindi garage workspace strings (DEC-387)

**Status: reviewed by a native Hindi speaker (12 Dec 2026).** Corrections from that review are applied in the source and listed in docs/DECISIONS.md (DEC-388); every other row was read as correct.

These are the fixed screen strings of the garage workspace in a Hindi-speaking mechanic's case (DEC-386): the display choice reads हिंदी + English, हिंदी, or English. Source: `client/src/garage/hindi-garage-strings.ts` (typed `Record<GKey, string>`, so a missing key fails typecheck). Tamil cases are unchanged and use `client/src/garage/strings.ts`.

Slots: `{nameHi}` is the customer's name for Hindi lines (the default name "Deepak" shows as दीपक; any other name as typed). `{c}` is the customer language: अंग्रेज़ी (English customer) or तेलुगु (Telugu customer); the English column shows the English-customer form. `{n}`, `{time}`, `{item}`, `{card}`, `{set}`, `{hours}`, `{days}`, `{host}`, `{reason}`, `{secs}` are numbers, rate-card names or configuration values and are never translated. `liveClipNote` describes the committed Tamil clip, which a Hindi case never offers.

Reviewer: mark a row by editing the Hindi in the source file; keep the slots exactly.

| Key | English | Hindi |
|---|---|---|
| `garage` | Garage | गैराज |
| `cases` | Cases | केस |
| `caseWord` | Case | केस |
| `tabFindings` | Findings | खराबियाँ |
| `tabConversation` | Conversation | बातचीत |
| `tabSession` | Customer & session | ग्राहक और सेशन |
| `workspaceTabs` | Workspace sections | वर्कस्पेस के हिस्से |
| `newCount` | {n} new | {n} नए |
| `customerLang` | Customer language | ग्राहक की भाषा |
| `stageRecord` | Ready to record | रिकॉर्ड करने को तैयार |
| `stageDecide` | Decide the findings | खराबियों पर फ़ैसला करें |
| `stageSend` | Ready to send | भेजने को तैयार |
| `stageWaiting` | Waiting for {name} | {nameHi} के फ़ैसले का इंतज़ार |
| `stageReviewing` | {name} is reviewing a selection | {nameHi} चुनाव देख रहे हैं |
| `stageConfirmed` | Confirmed by {name} | {nameHi} ने पक्का किया |
| `stageReauth` | Needs re-confirmation | फिर से पक्का करना है |
| `sumSent` | Sent | भेजा गया |
| `sumSelection` | Selection | चुनाव |
| `selNone` | None yet | अभी कोई नहीं |
| `selActive` | Reviewing | देख रहे हैं |
| `selConfirmed` | Confirmed | पक्का हुआ |
| `selStale` | Out of date | पुराना हो गया |
| `sumAuthorised` | Authorised | मंज़ूरी |
| `receipt` | Receipt | रसीद |
| `decisionSummary` | Decision summary | फ़ैसले का सार |
| `findTitle` | What the mechanic found | मैकेनिक को क्या मिला |
| `findHint` | Selvam describes the problem in Hindi. Check the transcript before anything goes to the customer. | सेल्वम खराबी हिंदी में बताते हैं। ग्राहक को कुछ भी भेजने से पहले लिखा हुआ टेक्स्ट जाँच लें। |
| `recordTa` | Speak in Hindi | हिंदी में बोलें |
| `stopTimer` | Stop · {time} | रोकें · {time} |
| `cancel` | Cancel | रद्द करें |
| `typeInstead` | Type instead | टाइप करें |
| `listening` | Listening to the recording… | रिकॉर्डिंग सुन रहा है… |
| `readingClip` | Reading the recorded clip… | रिकॉर्ड की गई क्लिप पढ़ रहा है… |
| `useClip` | Send Selvam's voice note | सेल्वम का वॉइस नोट भेजें |
| `useAnswerClip` | Send Selvam's voice reply | सेल्वम का वॉइस जवाब भेजें |
| `recordedSource` | Selvam's voice note | सेल्वम का वॉइस नोट |
| `playClip` | Hear Selvam | सेल्वम को सुनें |
| `maintainerVoice` | Original mechanic recording (maintainer's own voice) | असली मैकेनिक रिकॉर्डिंग (मेंटेनर की अपनी आवाज़) |
| `clipTextOnly` | Audio not in this copy: its recorded transcript is used | इस कॉपी में आवाज़ नहीं है: रिकॉर्ड किया गया टेक्स्ट इस्तेमाल होगा |
| `typeLabel` | Type in Hindi (or Hinglish) | हिंदी में (या Hinglish में) टाइप करें |
| `checkLabel` | Check and correct the Hindi transcript | हिंदी टेक्स्ट जाँचें और ठीक करें |
| `useTranscript` | Accept the transcript | टेक्स्ट मंज़ूर करें |
| `checkTranslation` | Check translation | अनुवाद जाँचें |
| `discard` | Discard | हटाएँ |
| `saving` | Saving… | सेव हो रहा है… |
| `translatingChecking` | Translating and checking… | अनुवाद और जाँच हो रही है… |
| `saidTranscript` | Selvam said (transcript) | सेल्वम ने कहा (टेक्स्ट) |
| `typedChip` | Selvam typed | सेल्वम ने टाइप किया |
| `savedTranscripts` | Saved transcripts | सेव किए गए टेक्स्ट |
| `capped` | Stopped at 25 seconds (the limit). Check the end of the transcript. | 25 सेकंड पर रुक गया (सीमा)। टेक्स्ट का आखिरी हिस्सा जाँच लें। |
| `retry` | Retry | फिर कोशिश करें |
| `tryAgain` | Try again | फिर कोशिश करें |
| `decideTitle` | Decide each finding | हर खराबी पर फ़ैसला करें |
| `toDecide` | {n} to decide | {n} पर फ़ैसला बाकी |
| `needsAttention` | Needs attention: not on the rate card | ध्यान दें: रेट कार्ड में नहीं है |
| `youSaid` | You said | आपने कहा |
| `urgencyUrgent` | Fix now | अभी ठीक करें |
| `urgencyCanWait` | Can wait | रुक सकता है |
| `urgencyUnspecified` | Not stated | नहीं बताया |
| `urgency` | Urgency | कितना अर्जेंट |
| `urgencyYouDecide` | Urgency (you decide) | कितना अर्जेंट (आप तय करें) |
| `quantity` | Quantity | संख्या |
| `less` | Less | कम |
| `more` | More | ज़्यादा |
| `accept` | Accept | मंज़ूर करें |
| `edit` | Edit | बदलें |
| `dismiss` | Dismiss | खारिज करें |
| `map` | Map | जोड़ें |
| `mapTo` | Map to a rate-card item… | रेट कार्ड की चीज़ से जोड़ें… |
| `fromRateCard` | From rate card | रेट कार्ड से |
| `yourPrice` | Your price | आपकी कीमत |
| `priceSanity` | Rate card: {card}. You set {set}. | रेट कार्ड: {card}। आपने रखा: {set}। |
| `proposed` | Proposed | प्रस्तावित |
| `itemsFor` | Repair items for {name} | {nameHi} के लिए रिपेयर काम |
| `noItems` | No items yet | अभी कोई चीज़ नहीं |
| `noItemsHint` | Record your findings, or add an item by tap. | अपनी खराबियाँ रिकॉर्ड करें, या टैप करके कोई चीज़ जोड़ें। |
| `decideFirst` | Decide the {n} finding(s) before sending. | भेजने से पहले {n} खराबी पर फ़ैसला करें। |
| `sendN` | Send {n} to {name} | {nameHi} को {n} काम भेजें |
| `sendingAll` | Translating and sending… | अनुवाद करके भेज रहा है… |
| `stPROPOSED` | Draft, not sent | ड्राफ़्ट, भेजा नहीं |
| `stSENT` | Sent, waiting | भेजा, इंतज़ार है |
| `stAPPROVED` | Confirmed by tap | टैप से पक्का किया |
| `stDEFERRED` | Later | बाद में |
| `stDECLINED` | Declined | मना किया |
| `stREAUTH_REQUIRED` | Needs re-confirmation | फिर से पक्का करना है |
| `stREMOVED` | Removed | हटाया गया |
| `youMarkedUrgent` | You marked urgent | आपने अर्जेंट बताया |
| `youSaidCanWait` | You said: can wait | आपने कहा: रुक सकता है |
| `unitPrice` | Unit price (₹) | एक की कीमत (₹) |
| `applyChange` | Apply change | बदलाव सेव करें |
| `remove` | Remove | हटाएँ |
| `yesRemove` | Yes, remove | हाँ, हटाएँ |
| `removeVoids` | Remove (voids {name}'s confirmation) | हटाएँ ({nameHi} की मंज़ूरी रद्द होगी) |
| `changeWarn` | Changing a confirmed item asks {name} to confirm again. | पक्का किया हुआ काम बदलने पर {nameHi} को फिर से पक्का करना होगा। |
| `changeWarnSel` | {name}'s current review becomes out of date. | {nameHi} अभी जो चुनाव देख रहे हैं, वह पुराना हो जाएगा। |
| `enterPrice` | Enter a price in rupees. | कीमत रुपये में डालें। |
| `addByTap` | Add a repair item | रिपेयर काम जोड़ें |
| `searchCard` | Search: brake, chain, ब्रेक… | खोजें: brake, chain, ब्रेक… |
| `searchLabel` | Search the rate card | रेट कार्ड में खोजें |
| `addItem` | Add {item} | {item} जोड़ें |
| `chooseItem` | Choose an item | एक चीज़ चुनें |
| `adding` | Adding… | जोड़ रहा है… |
| `selvamSaid` | Selvam said | सेल्वम ने कहा |
| `machineSees` | Machine-translated · {name} sees | मशीन अनुवाद · {nameHi} को दिखेगा |
| `tamilCheck` | Hindi check | हिंदी जाँच |
| `mayChange` | This translation may change the meaning | यह अनुवाद मतलब बदल सकता है |
| `checkInTamil` | Check in Hindi | हिंदी में जाँचें |
| `checking` | Checking… | जाँच हो रही है… |
| `translatedOnSend` | Translated for {name} when you send. | भेजते समय {nameHi} के लिए अनुवाद होगा। |
| `reasonNotShown` | Reason not shown to {name}. | वजह {nameHi} को नहीं दिखाई गई। |
| `seesItemOnly` | {name} sees the item and price only. | {nameHi} को सिर्फ़ चीज़ और कीमत दिखती है। |
| `translateAgain` | Translate again | फिर से अनुवाद करें |
| `translating` | Translating… | अनुवाद हो रहा है… |
| `newWouldSee` | New translation · {name} would see | नया अनुवाद · {nameHi} को दिखेगा |
| `noTamilCheck` | (Hindi check not available) | (हिंदी जाँच उपलब्ध नहीं) |
| `tamilCheckUnavailable` | Hindi check unavailable | हिंदी जाँच उपलब्ध नहीं |
| `useThisTranslation` | Use this translation | यह अनुवाद इस्तेमाल करें |
| `keepCurrent` | Keep the current one | अभी वाला ही रखें |
| `questionsFrom` | {name}'s questions | {nameHi} के सवाल |
| `noQuestions` | No questions yet. They appear here, translated into Hindi. | अभी कोई सवाल नहीं। सवाल हिंदी में अनुवाद होकर यहाँ आएँगे। |
| `fromHindi` | Machine-translated from English | {c} से मशीन अनुवाद |
| `qNotTranslated` | The question could not be translated. Ask the customer to type it again. | सवाल का अनुवाद नहीं हो सका। ग्राहक से फिर से टाइप करने को कहें। |
| `customerSaid` | {name} said | {nameHi} ने कहा |
| `youAnswered` | You answered | आपने जवाब दिया |
| `customerHears` | {name} hears (machine-translated) | {nameHi} को सुनाई देगा (मशीन अनुवाद) |
| `yourAnswer` | Your answer | आपका जवाब |
| `tamilCheckBack` | Hindi check · Back into Hindi, so you can check the meaning | हिंदी जाँच · मतलब जाँचने के लिए वापस हिंदी में |
| `willSee` | {name} will see (machine-translated) | {nameHi} को दिखेगा (मशीन अनुवाद) |
| `gatePass` | Automatic check found no known risky pattern. It cannot catch everything. Read the Hindi read-back before you send. | ऑटोमैटिक जाँच में कोई जाना-पहचाना खतरे वाला पैटर्न नहीं मिला। यह सब कुछ नहीं पकड़ सकती। भेजने से पहले हिंदी जाँच पढ़ लें। |
| `riskSensitiveAdded` | The translation contains sensitive wording that is not in what you said. | अनुवाद में ऐसे संवेदनशील शब्द हैं जो आपने नहीं कहे। |
| `riskSensitiveSaid` | This contains sensitive wording that you said. The customer will see it as you said it. | इसमें आपके कहे संवेदनशील शब्द हैं। ग्राहक इन्हें वैसे ही देखेंगे जैसे आपने कहा। |
| `crossCheck` | Cross-check | दूसरी जाँच |
| `crossCheckHint` | A second translation differs on a key detail. Read the Hindi read-back before you send. This does not stop sending. | दूसरा अनुवाद एक ज़रूरी बात में अलग है। भेजने से पहले हिंदी जाँच पढ़ लें। इससे भेजना नहीं रुकता। |
| `riskSource` | The text that was translated is not the text you checked. | जिस टेक्स्ट का अनुवाद हुआ, वह आपका जाँचा हुआ टेक्स्ट नहीं है। |
| `riskAddedHindi` | The English is much longer than what you said. | {c} अनुवाद आपकी कही बात से बहुत लंबा है। |
| `riskAddedBack` | Read back into Hindi, it is much longer than what you said. | वापस हिंदी में पढ़ने पर यह आपकी कही बात से बहुत लंबा है। |
| `riskLeakTamil` | The English contains Hindi letters. | {c} अनुवाद में हिंदी के अक्षर हैं। |
| `riskLeakTanglish` | The translation contains romanised Hindi words you did not say. | अनुवाद में रोमन लिपि में लिखे हिंदी शब्द हैं जो आपने नहीं कहे। |
| `simpler` | Use simpler wording | आसान शब्द |
| `simplerHint` | Use simpler words: one short sentence per item, for example "ब्रेक अभी बदलना है।" | आसान शब्द इस्तेमाल करें: हर चीज़ के लिए एक छोटा वाक्य, जैसे "ब्रेक अभी बदलना है।" |
| `override` | I checked it, send anyway (recorded) | मैंने जाँच लिया, फिर भी भेजें (रिकॉर्ड होगा) |
| `sendAnswer` | Send answer to {name} | {nameHi} को जवाब भेजें |
| `sendingShort` | Sending… | भेज रहा है… |
| `changeWords` | Change my words | मेरे शब्द बदलें |
| `askedQuestion` | {name} asked a question | {nameHi} ने एक सवाल पूछा |
| `answerInTamil` | Answer it in Hindi | हिंदी में जवाब दें |
| `customerLink` | Customer link | ग्राहक लिंक |
| `linkActive` | Active | चालू है |
| `linkRevoked` | Revoked | रद्द किया गया |
| `linkNone` | Not created yet | अभी नहीं बना |
| `linkSample` | In this demo, {name}'s phone is already connected (on the right). | इस डेमो में {nameHi} का फ़ोन पहले से जुड़ा है (दाईं ओर)। |
| `shownOnce` | Shown once. Let {name} scan the code or send the link. | सिर्फ़ एक बार दिखेगा। {nameHi} को QR स्कैन करने दें, या लिंक भेजें। |
| `copyLink` | Copy link | लिंक कॉपी करें |
| `linkCopied` | Link copied | लिंक कॉपी हो गया |
| `copyFailed` | Could not copy. Select the link and copy it. | कॉपी नहीं हुआ। लिंक चुनकर कॉपी करें। |
| `shareWa` | Share on WhatsApp | WhatsApp पर भेजें |
| `linkShownBefore` | The link was shown when it was created. Create a new one if {name} needs it again. | लिंक बनाते समय दिखाया गया था। {nameHi} को फिर चाहिए तो नया लिंक बनाएँ। |
| `newLink` | New link (old one stops working) | नया लिंक (पुराना काम नहीं करेगा) |
| `createLink` | Create customer link | ग्राहक लिंक बनाएँ |
| `revokeLink` | Revoke link | लिंक रद्द करें |
| `working` | Working… | हो रहा है… |
| `linkLifetime` | Each link works for {hours} hours. | हर लिंक {hours} घंटे चलता है। |
| `retention` | This case and its record are deleted automatically after {days} days. | यह केस और इसका रिकॉर्ड {days} दिन बाद अपने-आप मिट जाएगा। |
| `audioMemory` | Recording audio stays in memory only; it is not stored. | रिकॉर्डिंग की आवाज़ सिर्फ़ मेमोरी में रहती है; सेव नहीं होती। |
| `retentionTitle` | Data retention | डेटा कितने दिन रहेगा |
| `whatSees` | What {name} sees | {nameHi} को क्या दिखता है |
| `recordTitle` | Conversation log | बातचीत का रिकॉर्ड |
| `recordHint` | Every entry is hash-chained in this case's record. | हर एंट्री इस केस के hash-chain रिकॉर्ड में है। |
| `deleteCase` | Delete case | केस मिटाएँ |
| `deleteHint` | This removes the case, its record and its customer link. | इससे केस, उसका रिकॉर्ड और ग्राहक लिंक मिट जाएँगे। |
| `deleteAgain` | Tap again to delete for good | हमेशा के लिए मिटाने को फिर टैप करें |
| `authorised` | Authorised work | मंज़ूर काम |
| `nothingConfirmed` | Nothing confirmed yet. Only {name}'s tap on Confirm authorises work. | अभी कुछ पक्का नहीं हुआ। सिर्फ़ {nameHi} के पक्का करें बटन दबाने से काम मंज़ूर होता है। |
| `totalAuthorised` | Total authorised | कुल मंज़ूरी |
| `waitingReconfirm` | Waiting for re-confirmation | फिर से पक्का होने का इंतज़ार |
| `later` | Later | बाद में |
| `openReceipt` | Open the receipt | रसीद खोलें |
| `reconfirmBanner` | {name} has items to confirm again | {nameHi} को कुछ चीज़ें फिर से पक्की करनी हैं |
| `reconfirmBody` | The receipt shows the earlier confirmation and the change. | रसीद में पहले की मंज़ूरी और बदलाव दोनों दिखते हैं। |
| `waitingNewPrice` | Waiting for {name} to confirm the new price | {nameHi} के नई कीमत पक्की करने का इंतज़ार |
| `showOnPhone` | Show on {name}'s phone | {nameHi} के फ़ोन पर दिखाएँ |
| `reconnecting` | Reconnecting… | फिर से जुड़ रहा है… |
| `refreshNow` | Refresh now | अभी रिफ़्रेश करें |
| `readOnly` | This case cannot be changed: its record failed verification. | यह केस बदला नहीं जा सकता: इसका रिकॉर्ड जाँच में फ़ेल हुआ। |
| `speechPaused` | Live speech is paused on this server. | इस सर्वर पर लाइव बोली अभी रुकी हुई है। |
| `loadingCase` | Loading the case | केस खुल रहा है… |
| `signInAgain` | Please sign in again | फिर से साइन इन करें |
| `sessionEnded` | Your garage session has ended. | आपका गैराज सेशन खत्म हो गया है। |
| `goSignIn` | Go to sign-in | साइन इन पर जाएँ |
| `caseGone` | This case no longer exists | यह केस अब नहीं है |
| `backToCases` | Back to cases | केस की सूची पर वापस |
| `micInsecure` | The microphone needs a secure (https) address. Use the tunnel link, or type instead. | माइक के लिए सुरक्षित (https) पता चाहिए। टनल लिंक इस्तेमाल करें, या टाइप करें। |
| `micUnsupported` | This browser cannot record audio. Please type instead. | यह ब्राउज़र आवाज़ रिकॉर्ड नहीं कर सकता। टाइप करें। |
| `micPermission` | Microphone permission was denied. Allow it in the browser settings, or type instead. | माइक की इजाज़त नहीं मिली। ब्राउज़र सेटिंग में इजाज़त दें, या टाइप करें। |
| `micNone` | No microphone was found. Please type instead. | माइक नहीं मिला। टाइप करें। |
| `micBusy` | The microphone is busy in another app. Close it and try again. | माइक किसी दूसरे ऐप में चल रहा है। उसे बंद करके फिर कोशिश करें। |
| `micTooLarge` | The recording is too large. Please keep it shorter. | रिकॉर्डिंग बहुत बड़ी है। छोटा बोलें। |
| `micFailed` | Recording failed. Try again, or type instead. | रिकॉर्डिंग नहीं हुई। फिर कोशिश करें, या टाइप करें। |
| `errLanguage` | I could not understand this language. Please speak Hindi. | यह भाषा समझ नहीं आई। हिंदी में बोलें। |
| `errNothing` | I could not hear anything. Please try again. | कुछ सुनाई नहीं दिया। फिर कोशिश करें। |
| `errPaused` | Live speech is paused on this server. Please type instead. | इस सर्वर पर लाइव बोली रुकी हुई है। टाइप करें। |
| `errKeyNotSet` | Speech provider key not set. Please type instead. | स्पीच सर्विस की key सेट नहीं है। टाइप करें। |
| `errNeedsKey` | Transcribing a new recording needs a Sarvam key. Use a recorded clip or add a key to run this live. | नई रिकॉर्डिंग को टेक्स्ट में बदलने के लिए Sarvam key चाहिए। रिकॉर्ड की गई क्लिप इस्तेमाल करें, या key जोड़कर लाइव चलाएँ। |
| `errRate` | Too many requests. Wait a moment and try again. | बहुत ज़्यादा रिक्वेस्ट। थोड़ी देर बाद कोशिश करें। |
| `errSpeech` | The speech service did not answer. Retry, or type instead. | स्पीच सर्विस ने जवाब नहीं दिया। फिर कोशिश करें, या टाइप करें। |
| `errOffline` | No connection. Retry, or type instead. | कनेक्शन नहीं है। फिर कोशिश करें, या टाइप करें। |
| `errKeyRejected` | The speech service did not accept the API key. Check the key, or use the Guided demo. You can also type instead. | स्पीच सर्विस ने API key नहीं मानी। key जाँचें, या Guided demo इस्तेमाल करें। टाइप भी कर सकते हैं। |
| `errNoCredits` | The speech service cannot process requests from this account right now. Type instead, or use the Guided demo. | स्पीच सर्विस अभी इस अकाउंट की रिक्वेस्ट नहीं चला पा रही। टाइप करें, या Guided demo इस्तेमाल करें। |
| `errTooLong` | The recording is too long (25 seconds at most). Record a shorter clip, or type instead. | रिकॉर्डिंग बहुत लंबी है (ज़्यादा से ज़्यादा 25 सेकंड)। छोटी रिकॉर्डिंग करें, या टाइप करें। |
| `errTooLarge` | The recording file is too large. Record a shorter clip, or type instead. | रिकॉर्डिंग फ़ाइल बहुत बड़ी है। छोटी रिकॉर्डिंग करें, या टाइप करें। |
| `errEmpty` | No sound was recorded. Check the microphone and record again, or type instead. | कोई आवाज़ रिकॉर्ड नहीं हुई। माइक जाँचकर फिर रिकॉर्ड करें, या टाइप करें। |
| `errFormat` | This browser records in a format the app cannot use. Use current Chrome or Safari, or type instead. | यह ब्राउज़र ऐसे फ़ॉर्मैट में रिकॉर्ड करता है जो ऐप नहीं ले सकता। नया Chrome या Safari इस्तेमाल करें, या टाइप करें। |
| `errAudioRejected` | The speech service could not use this recording. Record a shorter, clear clip, or type instead. | स्पीच सर्विस इस रिकॉर्डिंग को इस्तेमाल नहीं कर पाई। छोटी, साफ़ रिकॉर्डिंग करें, या टाइप करें। |
| `errInvalidUpload` | The recording did not arrive correctly. Record again, or type instead. | रिकॉर्डिंग ठीक से नहीं पहुँची। फिर रिकॉर्ड करें, या टाइप करें। |
| `errUnavailable` | The speech service is busy or not responding. Wait a few seconds and tap Retry, or type instead. | स्पीच सर्विस अभी व्यस्त है या जवाब नहीं दे रही। कुछ सेकंड रुककर फिर कोशिश करें, या टाइप करें। |
| `errTimeout` | No answer after 35 seconds, so I stopped waiting. Tap Retry (same recording), or type instead. | 35 सेकंड तक जवाब नहीं आया, इसलिए इंतज़ार रोक दिया। फिर कोशिश करें (वही रिकॉर्डिंग), या टाइप करें। |
| `errCancelled` | Stopped waiting. No transcript was added to this case. Record again, or type instead. | इंतज़ार रोक दिया। इस केस में कोई टेक्स्ट नहीं जुड़ा। फिर रिकॉर्ड करें, या टाइप करें। |
| `cancelListening` | Cancel | रद्द करें |
| `liveClipTitle` | Recorded clip · not live speech | रिकॉर्ड की गई क्लिप · लाइव बोली नहीं |
| `liveClipNote` | The maintainer's own Tamil recording (A1), transcribed now by the real Saaras service. The microphone still works. | मेंटेनर की पहले से रिकॉर्ड की गई तमिल क्लिप (A1), अभी असली Saaras सर्विस से टेक्स्ट में बदली जाएगी। माइक भी काम करता है। |
| `liveClipSend` | Send the recorded clip | रिकॉर्ड की गई क्लिप भेजें |
| `liveClipDraft` | Input: the recorded clip (the maintainer's voice), not live speech. Check it, then use it. | इनपुट: रिकॉर्ड की गई क्लिप (मेंटेनर की आवाज़), लाइव बोली नहीं। जाँचकर इस्तेमाल करें। |
| `liveClipChip` | Recorded clip | रिकॉर्ड की गई क्लिप |
| `linkBaseLoopback` | This address is localhost: {name}'s phone cannot open the link. Open /garage through the https tunnel address, then create the link. | यह पता localhost है: {nameHi} के फ़ोन पर लिंक नहीं खुलेगा। https टनल पते से /garage खोलें, फिर लिंक बनाएँ। |
| `linkBasePublicHttp` | Plain http on a public address ({host}): the phone's microphone will not work. Use the https tunnel address. | पब्लिक पते पर सिर्फ़ http ({host}): फ़ोन का माइक काम नहीं करेगा। https टनल पता इस्तेमाल करें। |
| `linkBaseIgnored` | GL_PUBLIC_URL was ignored ({reason}); links use this address instead. | GL_PUBLIC_URL इस्तेमाल नहीं हुआ ({reason}); लिंक इस पते से बनेंगे। |
| `guidedShortcut` | Open the Guided demo (new tab) | Guided demo खोलें (नया tab) |
| `guidedShortcutNote` | Live case stays open here. | लाइव केस यहीं खुला रहेगा। |
| `guidedShortcutNoteFull` | This Live case stays open in this tab. Close the demo tab to come back. | यह लाइव केस इसी tab में खुला रहेगा। वापस आने के लिए demo वाला tab बंद करें। |
| `draftRestored` | Draft restored. | ड्राफ़्ट वापस आ गया। |
| `aboutThis` | About this | इसके बारे में |
| `clipSecs` | {secs} sec | {secs} सेकंड |
| `voiceNotes` | Voice notes | वॉइस नोट |
| `voiceNotesCaption` | Every voice you can hear in this case, and who is speaking. | इस केस की हर आवाज़ जो आप सुन सकते हैं, और कौन बोल रहा है। |
| `vnFindings` | Selvam: what he found | सेल्वम: उन्हें क्या मिला |
| `vnReply` | Selvam: his reply to {name}'s question | सेल्वम: {nameHi} के सवाल का जवाब |
| `vnSend` | Send this voice note | यह वॉइस नोट भेजें |
| `vnAfterQuestion` | After {name} asks | {nameHi} के सवाल के बाद |
| `vnCustomer` | {name}: what he says on the phone (text only) | {nameHi}: फ़ोन पर क्या कहते हैं (सिर्फ़ टेक्स्ट) |
| `vnCustomerQuestion` | {name}'s question | {nameHi} का सवाल |
| `vnCustomerBudget` | {name}'s budget | {nameHi} का बजट |
| `vnCustomerSelection` | {name}'s choice | {nameHi} का चुनाव |
| `addCaption` | Tap an item from the rate card; the price comes from the rate card. | रेट कार्ड से कोई चीज़ टैप करें; कीमत रेट कार्ड से आती है। |
| `convCaption` | {name} asks in English → you read it in Hindi. You answer in Hindi → {name} reads it in English. | {nameHi} {c} में पूछते हैं → आप हिंदी में पढ़ते हैं। आप हिंदी में जवाब देते हैं → {nameHi} {c} में पढ़ते हैं। |
| `sessionCaption` | The link, how long it works, and how long data is kept. | लिंक, वह कितने समय चलता है, और डेटा कितने दिन रहता है। |
| `decisionCaption` | Only the work {name} confirmed with his own tap. | सिर्फ़ वह काम जो {nameHi} ने खुद टैप करके पक्का किया। |
| `logCaption` | Every event, in order, as it is kept in the hash-chained record. | हर घटना, क्रम से, जैसे hash-chain रिकॉर्ड में रखी है। |
| `collapse` | Collapse | छोटा करें |
| `allItems` | All items ({n}) | सारी चीज़ें ({n}) |
| `expand` | Expand | बड़ा करें |
| `provInfo` | Where this comes from | यह कहाँ से आया |
| `questionDir` | {name} asked in English → shown to you in Hindi | {nameHi} ने {c} में पूछा → आपको हिंदी में |
| `answerDir` | You answered in Hindi → {name} reads it in English | आपने हिंदी में जवाब दिया → {nameHi} {c} में पढ़ते हैं |
| `liveNeedsKeyTitle` | The live workspace needs a speech key | लाइव वर्कस्पेस के लिए स्पीच key चाहिए |
| `liveNeedsKeyBody` | The demo shows the full flow with no key. | डेमो पूरा तरीका बिना key के दिखाता है। |

## Other new Hindi text (outside the table)

| Where | English | Hindi |
|---|---|---|
| Display switch (client/src/ui/bilingual.tsx) | Hindi | हिंदी |
| New case, under "Mechanic speaks" when Hindi is chosen (GarageApp.tsx) | The workspace for this case reads Hindi | इस केस का वर्कस्पेस हिंदी में होगा। |
| New case, Telugu customer option in a Hindi case (GarageApp.tsx) | Telugu | तेलुगु |
| Default customer name in Hindi lines (server/views.ts) | Deepak | दीपक |
| Fallback customer name in Hindi lines (server/views.ts) | Customer | ग्राहक |
