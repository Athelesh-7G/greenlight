# English command words in Devanagari and Telugu script (DEC-390)

Customer voice commands only. Saaras `transcribe` mode writes spoken English in the customer's script; since DEC-390 a
customer's command clip uses `codemix` (English stays in Latin script), and this table is the fallback the grammar
reads, token by token, never inside an item name. Source: `ENGLISH_IN_SCRIPT` in `src/understand/commands.ts`.

These are spellings of **English** words, not Hindi or Telugu command words. They were written by the developer and
have **not** been reviewed by a native speaker. Reviewer: mark a spelling that is wrong or unlikely, and add a common
spelling that is missing.

| English word | Devanagari spellings | Telugu spellings | Review note |
|---|---|---|---|
| listen | लिसन, लिसेन, लिस्न | లిసెన్, లిజన్, లిసన్ |  |
| play | प्ले | ప్లే |  |
| audio | ऑडियो, आडियो, ओडियो | ఆడియో |  |
| again | अगेन, अगैन | అగైన్, అగేన్ |  |
| replay | रिप्ले | రీప్లే |  |
| go | गो | గో |  |
| to | टू, टु | టు, టూ |  |
| question | क्वेश्चन, क्वेस्चन, क्वेशन | క్వశ్చన్, క్వెశ్చన్ |  |
| questions | क्वेश्चन्स, क्वेश्चंस, क्वेस्चन्स | క్వశ్చన్స్, క్వెశ్చన్స్ |  |
| back | - | బ్యాక్ |  |
| next | नेक्स्ट | నెక్స్ట్ |  |
| budget | - | బడ్జెట్ |  |
| receipt | रिसीट, रिसिप्ट, रिसीप्ट | రిసీట్, రిసిప్ట్ |  |
| work | वर्क | వర్క్ |  |
| open | ओपन | ఓపెన్ |  |
| show | शो | షో |  |
| click | क्लिक | క్లిక్ |  |
| tap | टैप | ట్యాప్ |  |
| press | प्रेस | ప్రెస్ |  |
| button | बटन | బటన్ |  |
| the | द, दि | ద, ది |  |
| stop | स्टॉप, स्टाप | స్టాప్ |  |
| recording | रिकॉर्डिंग, रिकार्डिंग | రికార్డింగ్ |  |
| record | रिकॉर्ड, रिकार्ड | రికార్డ్ |  |
| answer | आंसर, आन्सर | ఆన్సర్ |  |
| selection | सिलेक्शन, सेलेक्शन | సెలక్షన్, సెలెక్షన్ |  |
| change | चेंज | చేంజ్ |  |
| undo | - | అన్డూ |  |
| english | - | ఇంగ్లీష్, ఇంగ్లిష్ |  |
| hindi | - | హిందీ |  |
| language | लैंग्वेज | లాంగ్వేజ్ |  |
| listening | लिसनिंग | లిజనింగ్, లిసెనింగ్ |  |
| ask | आस्क | ఆస్క్ |  |
| see | सी | సీ |  |
| all | ऑल | ఆల్ |  |
| select | सेलेक्ट, सिलेक्ट | సెలెక్ట్ |  |
| choose | चूज़, चूज | చూజ్ |  |
| remove | रिमूव | రిమూవ్ |  |
| confirm | - | కన్ఫర్మ్ |  |
| submit | सबमिट | సబ్మిట్ |  |
| decline | डिक्लाइन | డిక్లైన్ |  |
| send | सेंड | సెండ్ |  |
| review | रिव्यू | రివ్యూ |  |
| items | आइटम्स | ఐటమ్స్ |  |
| options | ऑप्शन्स | ఆప్షన్స్ |  |
| please | प्लीज़, प्लीज | ప్లీజ్ |  |
| section | सेक्शन | సెక్షన్ |  |
| summary | समरी | సమ్మరీ |  |
| my | माय | మై |  |

Also added for the customer (Latin or the customer's own words already in use): `telugu` / `తెలుగు` selects the
customer's own-language display. No Telugu-language command words were added.
