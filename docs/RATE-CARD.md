# Rate cards

Greenlight has one rate card per service domain (DEC-201, DEC-230). A case's domain is fixed when it is created and is visible in its ID: `ro-...` cases use the RO / water-purifier card, every other case the two-wheeler garage card. A card that fails to load stops only its own domain's cases (`RATE_CARD_UNAVAILABLE`); nothing falls back to the other card.

| Domain | Card | Domain pack (word lists) | Review metadata |
|---|---|---|---|
| Two-wheeler garage | `config/rate-card.json` | `config/domains/garage/pack.json` | `config/domains/garage/rate-card.meta.json` |
| RO / water purifier | `config/domains/ro/rate-card.json` | `config/domains/ro/pack.json` | `config/domains/ro/rate-card.meta.json` |

All prices are **illustrative and synthetic** (not market prices), stored in integer paise (DEC-32). The card schema is strict and belongs to the engine, so the source, price type (part, labour or service estimate), the market range and the review status of each item are kept in the metadata sidecar (DEC-234), which the engine never reads. The first 15 garage items were reviewed by native Tamil and Hindi speakers (the maintainer and a Hindi reviewer). **The 20 newer garage items and all 15 RO items are drafts: their Tamil and Hindi names, aliases and prices still need native and price review** (see the alias review table in the lane notes).

Sources (fetched by the upgrade audit on 10 Dec 2026; some were search results only): R1-R4 Ride N Repair blog posts (a doorstep vendor's marketing, so ranges may run high); Z ZigWheels OEM spare-parts list; IM IndiaMART category pages; N NoBroker water-purifier repair prices (Chennai); U Urban Company RO repair (Hyderabad); [EST] audit estimate without a source. Full URLs are in the metadata files.

## Two-wheeler garage (35 items)

| Key | English | Tamil | Hindi | Price (illustrative) | Type | Market range | Source | Category |
|---|---|---|---|---|---|---|---|---|
| `brake_pad_set` | Brake pad set (front) | பிரேக் பேட் செட் | ब्रेक पैड सेट | ₹450 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Brakes |
| `chain_set` | Chain set | செயின் செட் | चेन सेट | ₹120 | part | ₹900-2,200 | existing synthetic price, kept exactly (Guided demo totals depend on it); market 900-2,200 (audit C) | Drive |
| `horn` | Horn | ஹாரன் | हॉर्न | ₹250 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Electrical |
| `clutch_cable` | Clutch cable | கிளட்ச் கேபிள் | क्लच केबल | ₹180 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Cables |
| `spark_plug` | Spark plug | ஸ்பார்க் பிளக் | स्पार्क प्लग | ₹150 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Engine |
| `headlight_bulb` | Headlight bulb | ஹெட்லைட் பல்ப் | हेडलाइट बल्ब | ₹200 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Electrical |
| `front_tyre` | Front tyre | முன் டயர் | आगे का टायर | ₹1,800 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Tyres |
| `battery` | Battery | பேட்டரி | बैटरी | ₹1,600 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Electrical |
| `engine_oil` | Engine oil | இன்ஜின் ஆயில் | इंजन ऑयल | ₹400 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Engine |
| `air_filter` | Air filter | ஏர் ஃபில்டர் | एयर फ़िल्टर | ₹250 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Engine |
| `water_wash` | Water wash | வாட்டர் வாஷ் | वॉटर वॉश | ₹150 | service_estimate | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Service |
| `general_service` | General service | ஜெனரல் சர்வீஸ் | जनरल सर्विस | ₹800 | service_estimate | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Service |
| `puncture_repair` | Puncture repair (tube) | டியூப் பஞ்சர் ஒட்டுதல் | ट्यूब पंचर रिपेयर | ₹100 | labour | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Tyres |
| `accelerator_cable` | Accelerator cable | ஆக்சிலரேட்டர் கேபிள் | एक्सीलेटर केबल | ₹150 | part | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Cables |
| `carburettor_cleaning` | Carburettor cleaning | கார்பரேட்டர் கிளீனிங் | कार्बोरेटर सफ़ाई | ₹300 | labour | - | existing synthetic price, kept exactly (Guided demo totals depend on it) | Engine |
| `rear_tyre` | Rear tyre | பின் டயர் | पीछे का टायर | ₹1,900 | part | ₹1,700-2,300 | R1 | Tyres |
| `front_tube` | Front tube | முன் டியூப் | आगे की ट्यूब | ₹300 | part | ₹200-500 | IM, R5 (fitted) | Tyres |
| `rear_tube` | Rear tube | பின் டியூப் | पीछे की ट्यूब | ₹320 | part | ₹200-500 | IM, R5 | Tyres |
| `rear_brake_shoe` | Brake shoe (rear) | பிரேக் ஷூ | ब्रेक शू | ₹280 | part | ₹180-450 | Z, R1 | Brakes |
| `brake_cable` | Brake cable | பிரேக் கேபிள் | ब्रेक केबल | ₹180 | part | ₹100-250 | [EST] | Cables |
| `speedometer_cable` | Speedometer cable | மீட்டர் கேபிள் | मीटर केबल | ₹260 | part | ₹230-400 | Z, R1 | Cables |
| `oil_filter` | Oil filter | ஆயில் ஃபில்டர் | ऑयल फ़िल्टर | ₹120 | part | ₹53-200 | Z, R1 | Engine |
| `clutch_plates` | Clutch plates | கிளட்ச் பிளேட் | क्लच प्लेट | ₹1,100 | part | ₹600-1,800 | R1, R2 | Drive |
| `indicator_bulb` | Indicator bulb | இண்டிகேட்டர் பல்பு | इंडिकेटर बल्ब | ₹60 | part | ₹3-40 | IM2 (part 3-40; price incl. fitting) | Electrical |
| `tail_lamp_bulb` | Tail lamp bulb | டெயில் லைட் பல்பு | टेल लाइट बल्ब | ₹60 | part | ₹3-40 | IM2 (part 3-40; price incl. fitting) | Electrical |
| `mirror` | Mirror | மிரர் | शीशा | ₹150 | part | ₹128 | Z (OEM 128) | Body |
| `side_stand_spring` | Side stand spring | சைடு ஸ்டாண்ட் ஸ்ப்ரிங் | साइड स्टैंड स्प्रिंग | ₹80 | part | ₹30-80 | [EST]; stand 153 (Z) | Body |
| `self_motor_repair` | Self-starter repair | செல்ஃப் மோட்டார் ரிப்பேர் | सेल्फ़ मोटर रिपेयर | ₹550 | labour | ₹300-800 | [EST] labour; motor 1,715 (Z) | Electrical |
| `fork_oil_seal` | Front fork oil seal | ஃபோர்க் சீல் | फ़ोर्क सील | ₹900 | service_estimate | ₹700-1,400 | R3 | Suspension |
| `rear_shock_absorber` | Rear shock absorber | பின் ஷாக் அப்சார்பர் | पीछे का शॉकर | ₹1,750 | part | ₹1,748 | Z (set 1,748) | Suspension |
| `wheel_bearing` | Wheel bearing | வீல் பேரிங் | व्हील बेयरिंग | ₹250 | part | ₹150-300 | [EST] | Wheels |
| `chain_adjust` | Chain lube and adjust | செயின் டைட் மற்றும் லூப் | चेन टाइट और लुब | ₹100 | labour | ₹50-150 | [EST] | Drive |
| `drive_belt` | Drive belt (scooter) | பெல்ட் | बेल्ट | ₹800 | part | ₹500-1,200 | E, R4 | Drive (scooter) |
| `roller_weights` | Roller weights (scooter) | ரோலர் | रोलर | ₹450 | part | ₹300-800 | R4 | Drive (scooter) |
| `wiring_repair` | Wiring repair | வயரிங் ரிப்பேர் | वायरिंग रिपेयर | ₹300 | labour | ₹150-500 | [EST] | Electrical |

The first ten items are the original card; the next five were added in the finale Phase 3 (DEC-177); the last twenty in the upgrade (DEC-234). **The first 15 prices are unchanged**: the Guided demo's recorded totals depend on them (chain set ₹120, for example, is far below its ₹900-2,200 market range; it stays, labelled illustrative).

## RO / water purifier service (15 items)

| Key | English | Tamil | Hindi | Price (illustrative) | Type | Market range | Source |
|---|---|---|---|---|---|---|---|
| `ro_visit` | Service visit / inspection | சர்வீஸ் விசிட் | सर्विस विज़िट | ₹299 | service_estimate | ₹299 | U, N |
| `ro_sediment_filter` | Sediment (spun) filter | செடிமென்ட் ஃபில்டர் | सेडिमेंट फ़िल्टर | ₹300 | part | ₹180-475 | N |
| `ro_pre_carbon` | Pre-carbon filter | ப்ரீ கார்பன் ஃபில்டர் | प्री कार्बन फ़िल्टर | ₹290 | part | ₹250-325 | N |
| `ro_post_carbon` | Post-carbon filter | போஸ்ட் கார்பன் ஃபில்டர் | पोस्ट कार्बन फ़िल्टर | ₹350 | part | ₹325-375 | N |
| `ro_membrane` | RO membrane | ஆர்ஓ மெம்பரேன் | आरओ मेम्ब्रेन | ₹1,800 | part | ₹875-2,700 | N, IM4 |
| `ro_uv_lamp` | UV lamp | யூவி லேம்ப் | यूवी लैंप | ₹400 | part | ₹275-525 | N |
| `ro_uf_membrane` | UF membrane | யூஎஃப் மெம்பரேன் | यूएफ़ मेम्ब्रेन | ₹650 | part | ₹250-1,000 | N |
| `ro_booster_pump` | Booster pump | பூஸ்டர் பம்ப் | बूस्टर पंप | ₹2,100 | part | ₹1,500-2,750 | N |
| `ro_smps` | SMPS / adaptor | அடாப்டர் (SMPS) | अडैप्टर (एसएमपीएस) | ₹900 | part | ₹650-1,500 | N |
| `ro_solenoid_valve` | Solenoid valve | சோலனாய்டு வால்வு | सोलेनॉइड वाल्व | ₹280 | part | ₹199-350 | N |
| `ro_float_valve` | Float valve | ஃப்ளோட் வால்வு | फ़्लोट वाल्व | ₹180 | part | ₹125-225 | N |
| `ro_tank_cleaning` | Tank cleaning | டேங்க் கிளீனிங் | टंकी सफ़ाई | ₹200 | labour | ₹150-300 | [EST] |
| `ro_mineral_cartridge` | Mineral / TDS cartridge | மினரல் கார்ட்ரிட்ஜ் | मिनरल कार्ट्रिज | ₹350 | part | ₹250-450 | N |
| `ro_pipe_fitting` | Pipe / tap / fitting | பைப் / டேப் / ஃபிட்டிங் | पाइप / नल / फ़िटिंग | ₹80 | part | ₹25-100 | N |
| `ro_installation` | Installation / reinstallation | இன்ஸ்டலேஷன் | इंस्टॉलेशन | ₹500 | labour | ₹419-649 | U, N |

An annual maintenance contract (AMC) is deliberately not on the card: it is a contract, not a repair item.

## How a spoken part becomes an item
- **Mechanic or technician** (`src/understand/findings.ts`): the reviewed transcript is split into clauses, and every alias of the case's card is matched, longest first, so "chain set" wins over "chain" and "back tyre" over "tyre". A clause that names no item goes to **Needs attention**, where the mechanic maps it to a card item or dismisses it (DEC-58). Within one clause, a puncture named together with a tyre or tube is a puncture repair, not a tyre item. The part, repair and topic word lists come from the domain pack. A clause that names a part not on the card is never folded into the previous finding's reason, even when the next clause refers back to it; it goes to Needs attention (DEC-377). The RO card also lists a few known mishearings as `misheard_aliases` (e.g. "sponge filter" for the spun filter, DEC-376): they match in the extractor but are never offered as speech hints.
- **Customer** (`src/understand/intent.ts`): the same longest-first matching over the Hindi forms. A Devanagari alias matches only at the end of a word or before a Hindi inflection ending, so "वायर" is not found inside "वायरिंग" (DEC-232).
- **Translation** (`src/understand/translation.ts`): English plurals of item names are normalised back to the card form after machine translation.

### No bare generic names on the new items
Words that name several items ("filter", "wire", "bulb", "tube", "tyre", "carbon", "valve", "oil", in any script) are never an alias of a new item: "ஃபில்டர் மாத்தணும்" in an RO case goes to Needs attention and the technician chooses the filter. The original 15 garage items keep their aliases exactly (including the bare "tyre", "bulb", "filter" and "oil"), because the Guided demo is replayed by exact match; the new items are reached through their longer names, which win. Collisions and near misses are pinned in `src/understand/alias-collision.test.ts`.

## Speech hints
Saaras v4 accepts up to 50 hint terms of up to 64 characters each (Sarvam docs, checked 2026-11-28, `docs/PLATFORM_FACTS.md`). `src/understand/keyterms.ts` chooses them by a fixed rule:
1. Only the card's first 15 items are hinted (DEC-235). With 35 garage items, 50 slots cannot give every item three forms; the first 15 keep exactly the hints they had, so the rehearsed Guided-demo forms keep their slots. Later items are still recognised by their aliases. The RO card has 15 items, all hinted.
2. List each item's forms with the native-script ones (Tamil for the mechanic, Devanagari for the customer) first, then the Latin ones.
3. Take one form from each item in card order, then a second from each, and so on, until 50 (DEC-178).

## Candidates not added
| Candidate | Why not |
|---|---|
| Chain lubrication as a bare "chain lube" item | Added as `chain_adjust` with only the longer names ("chain tight", "chain lube"); "chain" alone stays the chain set |
| Fuel filter, fuse, kick starter, disc brake oil | Rare or tiny (audit C.1) |
| Bare "self" / "செல்ஃப்" / "सेल्फ़" for the self-starter | S2's "self start ஆகலை" would become a new item; only "self motor" and "self starter" forms are aliases |
| "ஸ்டாண்ட் ஸ்ப்ரிங்" | Marked uncertain in the audit; skipped until native review |
