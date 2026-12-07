# Rate card

The rate card is `config/rate-card.json`. Its prices are **illustrative and synthetic** (not market prices) and are stored in integer paise (DEC-32). Tamil labels and aliases were reviewed by a native Tamil speaker (the maintainer); Hindi labels and aliases by a native Hindi speaker. The file schema has no category field, so the categories below are given here only (DEC-176).

| Key | English | Tamil | Hindi | Price (illustrative) | Category |
|---|---|---|---|---|---|
| `brake_pad_set` | Brake pad set (front) | பிரேக் பேட் செட் | ब्रेक पैड सेट | ₹450 | Brakes |
| `chain_set` | Chain set | செயின் செட் | चेन सेट | ₹120 | Drive |
| `horn` | Horn | ஹாரன் | हॉर्न | ₹250 | Electrical |
| `clutch_cable` | Clutch cable | கிளட்ச் கேபிள் | क्लच केबल | ₹180 | Cables |
| `spark_plug` | Spark plug | ஸ்பார்க் பிளக் | स्पार्क प्लग | ₹150 | Engine |
| `headlight_bulb` | Headlight bulb | ஹெட்லைட் பல்ப் | हेडलाइट बल्ब | ₹200 | Electrical |
| `front_tyre` | Front tyre | முன் டயர் | आगे का टायर | ₹1,800 | Tyres |
| `battery` | Battery | பேட்டரி | बैटरी | ₹1,600 | Electrical |
| `engine_oil` | Engine oil | இன்ஜின் ஆயில் | इंजन ऑयल | ₹400 | Engine |
| `air_filter` | Air filter | ஏர் ஃபில்டர் | एयर फ़िल्टर | ₹250 | Engine |
| `water_wash` | Water wash | வாட்டர் வாஷ் | वॉटर वॉश | ₹150 | Service |
| `general_service` | General service | ஜெனரல் சர்வீஸ் | जनरल सर्विस | ₹800 | Service |
| `puncture_repair` | Puncture repair (tube) | டியூப் பஞ்சர் ஒட்டுதல் | ट्यूब पंचर रिपेयर | ₹100 | Tyres |
| `accelerator_cable` | Accelerator cable | ஆக்சிலரேட்டர் கேபிள் | एक्सीलेटर केबल | ₹150 | Cables |
| `carburettor_cleaning` | Carburettor cleaning | கார்பரேட்டர் கிளீனிங் | कार्बोरेटर सफ़ाई | ₹300 | Engine |

The last five items were added in the finale Phase 3 (DEC-177). Each item's English, Tamil, Tanglish and Hindi forms are in the JSON file (`aliases` for the mechanic, `aliases_hi` for the customer).

## How a spoken part becomes an item
- **Mechanic** (`src/understand/findings.ts`): the reviewed transcript is split into clauses, and every alias is matched, longest first, so "chain set" wins over "chain". A clause that names no item goes to **Needs attention**, where the mechanic maps it to a card item or dismisses it (DEC-58). Within one clause, a puncture named together with the tyre is a puncture repair, not a second front-tyre item.
- **Customer** (`src/understand/intent.ts`): the same longest-first matching over the Hindi forms.
- **Translation** (`src/understand/translation.ts`): English plurals of item names are normalised back to the card form after machine translation.

## Speech hints
Saaras v4 accepts up to 50 hint terms of up to 64 characters each (Sarvam docs, checked 2026-11-28, `docs/PLATFORM_FACTS.md`). The card has more forms than that. `src/understand/keyterms.ts` chooses them by a fixed rule:
1. List each item's forms with the native-script ones (Tamil for the mechanic, Devanagari for the customer) first, then the Latin ones.
2. Take one form from each item in card order, then a second from each, and so on, until 50 (DEC-178).

Every item gets at least three hint slots, or all of its forms if it has fewer. The forms used in the rehearsed S1 transcripts keep their slots.

## Candidates not added
| Candidate | Why not |
|---|---|
| Rear tyre | "பின்னாடி டயர்" and "back tyre" already read as the front tyre, so the two items would be confused |
| Indicator bulb | A mixed-script "இண்டிகேட்டர் bulb" leaves "bulb", which is the headlight bulb |
| Brake cable | "பிரேக் கம்பி" and "brake-ஓட wire" read as the brake pad set, the core item of the rehearsed S1 scenario |
| Chain lubrication | Too close to "chain set" |

The collisions are pinned by tests in `src/understand/rate-card-items.test.ts`.
