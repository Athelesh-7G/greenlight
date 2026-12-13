# Claims and their evidence

Every public statement Greenlight makes (home page, README, guided demo, receipt, /verify, /diag), mapped to the test, script, file or primary source that supports it. A statement with no evidence is not made: see "What Greenlight does not claim" at the end.

Re-check commands are in the README (Tests and verification). "Tests" means `npm run check` (1,284 unit and property tests in 118 files on branch hindi-mechanic, 12 Dec 2026; the same count as README).

## Product behaviour

| Claim (where it appears) | Evidence |
|---|---|
| Only the customer's own confirm tap approves work; no voice reply, AI output, walkthrough button or mechanic action can (home, README, coach, receipt "Approved by the customer's own confirm tap") | GL-1/GL-2 in `src/engine/invariants.test.ts`, `src/engine/property.test.ts` (fast-check), `server/consent.test.ts`, `client/src/customer/customer.test.tsx`. The walkthrough whitelist (A1): `server/do-for-me.test.ts`, `client/src/sample/coach.test.tsx`, `NEVER_PRESSED` in `client/src/sample/walkthrough.ts`. `scripts/sample-check.ts` makes the confirm taps as real trusted clicks |
| Any change to an item's price, quantity, key or reason voids its approval, and the customer must confirm again (README, S1 tour) | GL-3/GL-4 in `src/engine/invariants.test.ts`, `src/engine/property.test.ts`, `src/ledger/case-store.test.ts`, `server/receipt.test.ts`; S1 price change in `scripts/sample-check.ts` |
| Money is integer paise from the rate card or an explicit mechanic override, never from speech or translation (README, How the demo works) | GL-6/GL-9 in `src/engine/money.test.ts`, `src/render/templates.test.ts`, `src/render/numbers.test.ts`, `src/understand/understand.test.ts` |
| A provider failure never moves anything towards approval (README) | GL-8 in `src/engine/invariants.test.ts`, `server/bridge.test.ts` |
| With your own Sarvam key, a rejected key fails once with a plain message, is not retried, is never echoed and costs nothing; a busy provider is retried at most twice with backoff; the Guided demo keeps working (README "Using your own Sarvam key") | `server/own-key.test.ts` (the real Sarvam adapters on a stub fetch, network blocked); `src/speech/http.test.ts` |
| Every extracted item keeps the phrase it came from; unmatched phrases go to the mechanic (README) | GL-17 in `src/understand/understand.test.ts`, `server/bridge.test.ts` |
| Each answer is read back into Tamil and screened by a meaning check before it can be sent; overrides are recorded (home step 3, README) | `src/understand/answer-meaning.test.ts`, `src/understand/b7-meaning.test.ts`, `server/translation.test.ts`; GATE scenario in `scripts/sample-check.ts`. Scope: it catches only the patterns it knows (docs/KNOWN-LIMITS.md) |
| Tamper-evident record: a changed, moved, added or removed middle entry fails /verify (receipt, /verify, README) | `src/ledger/chain.test.ts`, `src/ledger/verify-core.test.ts`, `client/src/verify/verify.test.tsx`, `npm run trace` (tamper demo). The tail-truncation limit is stated on /verify and in docs/KNOWN-LIMITS.md |
| The receipt fingerprint can be compared at `/verify?code=` (receipt) | `client/src/verify/verify.test.tsx` (match, mismatch, malformed code ignored), `client/src/receipt/receipt.test.tsx` |
| "A tamper-evident record of what was approved. Not a bill or a contract." (receipt) | Wording test `src/render/receipt.test.ts` (forbidden-wording scan); DEC-76, DEC-145 |
| The app starts with no `.env`, key or passcode; Live says "Speech provider key not set" (README quickstart) | AT-3 in `server/app.test.ts`, `server/config.test.ts` (placeholder values are treated as unset); `scripts/keyless-check.sh`; `scripts/fresh-clone-check.sh` (clones the pushed commit) |
| The keyless demo makes no outbound network request (README, How the demo works, /diag) | `server/net-guard.test.ts`; `scripts/offline-scan.ts`; `scripts/sample-check.ts` and `scripts/b9-audit.ts` count off-origin browser requests (0) and the server's blocked count (0) |
| /diag shows "key set" and "passcode set" as yes/no only, never a value or spend (/diag) | `server/app.test.ts` (with and without a key), `client/src/diag.test.tsx` |
| Bilingual display: in हिंदी + English every visible Devanagari text has English in the same component (and the same for Tamil in the garage) | `scripts/b9-audit.ts` bilingual part (S1–S4, GATE, error states), `results/b9-audit.json` |
| Light theme on first visit; an explicit Dark choice is respected across routes, panes, reload and back/forward | `client/src/lib/theme.test.ts`; `scripts/b9-audit.ts` theme part |
| Accessibility: axe reports 0 serious or critical issues on every route, both themes | `scripts/b9-audit.ts` (`docs/screens/b9-audit-axe.json`), `scripts/b7-check.ts`, `scripts/b8-check.ts`. axe finds only some issues; no WCAG conformance claim is made |
| The workspace renders at the density the maintainer chose (0.8) on desktop, with text and targets above stated floors (English >= 12 px, Tamil/Hindi >= 13.5 px, targets >= 36 px garage / >= 40 px phone, rendered) | `client/src/lib/workspace-scale.ts`; `scripts/b10-audit.ts` (scale parity with the previous build at 1838x912, rendered floors) |
| A Hindi-speaking mechanic's case (Live mode, garage, chosen per case at New case; customer English or Telugu): Hindi speech-to-text, findings, voice commands and the Hindi-source meaning check (README Languages) | DEC-386; `server/hindi-mechanic.test.ts`, `src/understand/hindi-mechanic.test.ts`, `src/engine/mechanic-language.test.ts` (stub providers) |
| In a Hindi-speaking mechanic's case the workspace offers हिंदी + English, हिंदी or English: Hindi for every workspace string, the rate card's Hindi names, the default customer name in Hindi (दीपक), and no Tamil script anywhere, including errors and the voice panel; Tamil cases render as before (README Languages, picture) | DEC-387; `client/src/garage/hindi-workspace.test.tsx` (real server views on stub providers rendered by the real GarageApp, both Hindi settings, a Tamil case, switching); the Hindi table is typed `Record<GKey, string>`. The Hindi strings were reviewed by a native Hindi speaker, 12 Dec 2026 (`docs/HINDI-GARAGE-REVIEW.md`, DEC-388) |
| An English-speaking mechanic's case (Live mode, garage or RO, chosen per case at New case; customer Hindi or Telugu): en-IN speech-to-text, English findings on both cards, English voice-command words, the English read-back and the English-source meaning check; English-only workspace. The server enforces the pair matrix: Tamil -> Hindi, English, Telugu; Hindi -> English, Telugu; English -> Hindi, Telugu | DEC-397..399; `server/english-mechanic.test.ts`, `src/understand/english-mechanic.test.ts`, `client/src/garage/english-mechanic-strings.test.ts` (stub providers). No real English recording has been run through it yet; the English word lists are rules, not measured. Two Hindi direction lines for the customer are drafts awaiting native review (`docs/HINDI-REVIEW-ENGLISH-MECHANIC.md`) |
| Security (README Stack): tokens stored as hashes; customer links exchanged for HttpOnly cookies; a rate-limited garage passcode; a Content Security Policy; keys from the environment only; server-side spend caps | `server/tokens.ts`, `server/sessions.ts`, `server/sessions.test.ts`; `server/security.ts`, `server/security.test.ts`; login limiter in `server/routes.ts`; `server/config.ts`; `server/no-spend.test.ts` and the `GL_SPEND_*` caps |
| Confirm is appended and `fsync`ed before success is reported; one per-case single-writer queue (README Stack) | `src/ledger/io.ts`, `src/ledger/case-store.ts`; PLAN 9.7 |
| Both workspaces start in English; Tamil and Hindi are one tap away | `client/src/ui/bilingual.test.tsx`; `scripts/b10-audit.ts` |
| The theme follows the operating system until a choice is made | `client/src/lib/theme.test.ts`; `scripts/b9-audit.ts` and `scripts/b10-audit.ts` (theme matrix) |
| The demo's spotlight points at the real next control (including after playing and pausing Selvam's voice note) | `client/src/sample/walkthrough.test.ts`; `scripts/b10-audit.ts` (walk with real clicks) |
| Every Verify entry point in the demo opens the same Verify module with the case's record | `scripts/b10-audit.ts` (receipt buttons on the phone, the fingerprint link, the Verify tab, a new tab); `/verify` stays unframeable (`server/security.test.ts`) |
| After a price change the phone moves to the re-confirm screen by itself; the old tap never approves the new price | `scripts/b10-audit.ts` (two-pane and single-pane); GL-3/GL-4 tests unchanged |
| The printed receipt is black on white in every display choice | `scripts/b9-print.ts`, `results/b9-print.json`, `docs/screens/b9-print-*.png` |
| Two domains on one engine: the two-wheeler garage and RO / water-purifier service (README, home, Guided demo scene R1; new Live RO cases need `GL_DOMAIN_RO=1`) | DEC-201, DEC-230, DEC-375; `server/domain.test.ts`, `server/sample-ro.test.ts`, `src/understand/alias-collision.test.ts`; R1 end to end in `scripts/sample-check.ts` (checks 44-67). Electrician and Plumber appear as "Next" (planned), on the home page (DEC-385) and in README "Where it works" |
| The engine is frozen except three additive changes: the voice-provenance sources (DEC-300/301), the 'te' customer locale (DEC-202, DEC-360) and record_turn's optional mechanic language 'ta' or 'hi', default 'ta' (DEC-386); the golden ledger heads are unchanged | `src/engine/replay-golden.test.ts` (receipt-seed head `bdde429c…`, golden flow head `7a0acf92…`); `src/engine/mechanic-language.test.ts`; `git diff stage-final-2 -- src/engine` touches only `commands.ts` and `decide.ts` (additive) plus the new test |
| Voice never sends, approves or sets a price: login, send items, send answer, create/revoke link, delete case and logout (mechanic) and Confirm, Send question and Submit selection (customer) are tap-only; Decline has no route and stays tap-only; a spoken price only fills the field for the mechanic's tap (GL-6 unchanged) | DEC-302, DEC-303 (server answers 400 `VOICE_TAP_ONLY` / `VOICE_QTY_ONLY` with `GL_VOICE=1`); `client/src/lib/voice/registry.test.ts`, `server/voice-commands.test.ts` |
| Voice writes the ledger only through the real action routes; the command-audio routes return a transcript and a commandId and never write the ledger; no audio is stored | DEC-304, DEC-305; `server/voice-routes.test.ts`, `server/voice-commands.test.ts` |
| Voice share of the S1 walkthrough: 4 of 9 steps run by voice, 0 voice-prepared, 5 tap-only (voice highlights 4 of them) | `node scripts/voice-share.ts` (counts each S1 walkthrough step by the voice registry entry of its own control; re-run 13 Dec 2026 after the one-tap Confirm, DEC-392: unchanged) |
| The confirmation code (8 hex) is a human-comparison convenience only; the QR carries the full 64-hex hash; `/verify` checks an uploaded record in the browser and sends nothing to any server | DEC-322, DEC-323, DEC-327; `client/src/verify/fingerprint.test.tsx`, `scripts/verify-showcase-check.ts` |
| Signed heads (Ed25519, `GL_SIGNING_KEY_FILE`, off when unset) prove origin only; `signed_at` is the signing server's own clock | DEC-320, DEC-321; `server/signing.test.ts` |
| The cross-check (`GL_SECOND_TRANSLATOR=1`, off by default) is a same-vendor second pass (Sarvam-Translate), warn-only, never blocks Send and is not recorded in the ledger. On 16 recorded samples: all anchors agree on 9; 7 warnings (3 false, 4 real catches); 2 Mayura anchor errors not flagged. Amount mini-eval: 12/12 sentences with the numbers correct in both translators | DEC-334..DEC-340; `scripts/cross-check-eval.ts`; amount mini-eval in the maintainer's lane notes (`xcheck-amounts-eval.json`, 10 Dec 2026; 12 sentences, 24 calls) |
| Telugu is gated in code: offered only with `GL_TELUGU=1`, in Live mode, and only when every label and core string is reviewed; item names come only from the reviewed label table | DEC-360, DEC-363, DEC-367, DEC-372; `server/telugu-*.test.ts`, `src/render/telugu.ts` |
| Noise: on one clip with synthetic noise at 15, 8 and 3 dB SNR the transcript kept every anchor; RNNoise did not help and is not used | DEC-355, DEC-356 (spend 24 paise; one clip, one speaker) |
| The price-sanity note is shown to the mechanic only, at 3 times or a third of the card price, is not stored and never blocks | DEC-350..DEC-353; `client/src/garage/price-sanity.test.ts`, `server/price-sanity.test.ts` |
| A clause naming a part that is not on the card goes to Needs attention instead of being folded into the previous finding | DEC-377; `src/understand/alias-collision.test.ts` (rows (a) and (b)) |

## Recordings and voices

| Claim | Evidence |
|---|---|
| Selvam's voice notes are the maintainer's own voice (How the demo works, voice-note info tips, README) | Maintainer's statement; `docs/ASSETS.md` and `docs/AUDIO-INVENTORY.md` list each committed `samples/*.m4a` file |
| Deepak's lines are synthetic customer speech (Sarvam Bulbul), never a real customer recording; the audio is not in the repository | `docs/ASSETS.md`, `docs/AUDIO-INVENTORY.md`; `.gitignore` excludes `samples/recorded-audio/`; `scripts/fresh-clone-check.sh` asserts no recorded audio in the clone |
| Recorded Sarvam outputs are replayed by exact match; kept translations were selected from 6 recorded candidates, all kept | `samples/recorded/manifest.json`, `samples/recorded/takes.json`, `samples/recorded/take-selections.json`; `src/speech/recorded.test.ts`; `scripts/retake-customer-lines.ts --rebuild` reproduces the stored selection fields with no provider calls |
| The device voice is offered only when the device reports a local Hindi voice | `client/src/ui/provenance.test.tsx`; DEC-142 |

## Sourced figures (README, "The problem")

| Figure | Source (primary) | Scope stated with the figure |
|---|---|---|
| **28,24,79,760** two-wheelers registered in India (about 28.25 crore, electric and ICE combined), Vahan data as of 4 Dec 2024 | Lok Sabha Unstarred Question No. 2303, Ministry of Heavy Industries, answered 10 Dec 2024 (annexure: https://sansad.in/getFile/loksabhaquestions/annex/183/AU2303_7aU34D.pdf?source=pqals). Annexure totals: 28,55,015 electric + 27,96,24,745 ICE = 28,24,79,760 (sum re-checked in B9) | "A registration count, not active vehicles, riders, garages or a market size." |
| **121** languages with 10,000 or more speakers in Census 2011: 22 scheduled and 99 non-scheduled | Census of India 2011, Language, India, States and Union Territories (Table C-16), Paper 1 of 2018, general note ("The total number of languages arrived at is 121"; Part A 22 scheduled, Part B 99 non-scheduled), censusindia.gov.in catalogue 42458 | "A Census classification, not the languages Greenlight supports." |

The headline "The voice-first consent layer for Bharat's service jobs" (home, README) is positioning wording; no figure rests on it.

## Language scope (A4)

| Claim | Evidence |
|---|---|
| The tested pair is a Tamil/Tanglish mechanic or technician and a Hindi customer, with English as a companion (README Languages: "recorded Sarvam evaluations, the Guided demo and one full Live run") | `results/b3-eval.json`, `results/answers-eval.json` (real Sarvam runs), the recorded library, `scripts/browser-check-b3.ts`. Tested by the maintainer. Tamil strings reviewed by a native Tamil speaker (the maintainer); Hindi strings reviewed by a native Hindi speaker; Telugu strings reviewed by a native Telugu speaker. The Hindi review included two corrections, now applied (DEC-373); the RO scene's Hindi customer lines were checked by a native Hindi speaker (DEC-375) |
| "Telugu is a third customer language behind GL_TELUGU." | DEC-360, DEC-367, DEC-371, DEC-372; `docs/reviews/telugu-labels-reviewed.csv`, `docs/reviews/telugu-strings-reviewed.csv`; `results/telugu-smoke.json` (n = 3, no quality claim) |
| "Hindi" as a mechanic language, chosen per case (README Languages) | DEC-386, DEC-387 (tests above). Its Hindi word lists (`src/understand/mechanic-language.ts`) were reviewed by a native Hindi speaker and the Tamil-side strings of `client/src/garage/hindi-mechanic-strings.ts` by the maintainer (12 Dec 2026); the Hindi workspace strings by a native Hindi speaker (12 Dec 2026, DEC-388) |
| "English" as a mechanic language, chosen per case | DEC-397..399 (tests above). Not yet run with real speech |
| "Next: more Indian languages, one at a time, each reviewed by native speakers." (README) | A design intent |

The word "validated" is not used for any language pair.

## Credits (A5)

| Line | Status |
|---|---|
| "Voice-directed development with Wispr Flow." and "Greenlight was engineered by voice: the maintainer directed the build (product decisions, specifications, build instructions, reviews and fixes) by dictating with Wispr Flow, and verified the output with tests and checks." (home footer and `config/branding.ts`, "How the demo works", README, `docs/BUILT-WITH-VOICE.md`) | **The maintainer's own statement about the maintainer's working process (DEC-157).** The product has no Wispr integration or API call (no Wispr code in the repository) |
| Wispr Flow figures: 54,999 words dictated; 159 words per minute (shown as top 0.1%); 10,164 fixes made by Flow (7,709 words corrected, 2,455 dictionary fixes); 103 AI prompts, 94% of desktop usage; voice profile "Implementation Navigator" (README, `docs/BUILT-WITH-VOICE.md`) | Read from the maintainer's own Wispr Flow Insights screenshots `docs/screens/wispr-flow-insights.png` and `docs/screens/wispr-flow-voice-profile.png`, captured 12 Dec 2026. Account-wide desktop totals, stated as such next to the figures. No partnership or endorsement |
| Sarvam AI (Saaras v4, Mayura v1, Bulbul v4 Flash) powers Live speech, translation and voice | Functional credit only: How the demo works > Technical details, provenance info tips, README, NOTICE/ASSETS and /diag. Adapters are in `src/speech`; parameters in `docs/PLATFORM_FACTS.md` |

## Hypotheses and targets (stated as such, not results)

| Statement | Status |
|---|---|
| "The garage owner pays, the mechanic operates it, and the rider uses it free." | The business model, stated as a plan |
| "Launch plan: start with about 8 garages and about 100 riders." | The launch plan, stated as a plan |

## Comparisons

The only comparison wording allowed is: "The published workflows we found describe mechanic-side voice and written or tap-based customer approval; we did not find a two-sided spoken-language exchange described." The competitor rows behind it (MechFlow, Grease, GarageGuru) were reported by a reviewer and are not independently verified. README uses this sentence once ("Why it is different"); the app makes no competitor claim.

## Boundaries of the claims

- Not "the first" anything. No AI diagnosis, no judgement of whether a repair is needed or safe, and no claim to prevent overcharging or catch dishonest mechanics.
- The receipt is a tamper-evident record of what was approved: not legally binding, not a bill, invoice or contract, not proof of payment.
- No accuracy figure for any model; the meaning check catches the patterns it knows. No accent support, and nothing about how the Telugu voice sounds beyond one listening check.
- The cross-check is a second pass from the same vendor, never called independent. A signed head proves origin; its `signed_at` is the signing server's own clock.
- No market size, user count, testimonial or adoption figure; no hosted deployment; no WCAG conformance (axe results only); no Wispr product integration.
