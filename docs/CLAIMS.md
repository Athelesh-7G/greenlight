# Claims and their evidence

Every public statement Greenlight makes (home page, README, guided demo, receipt, /verify, /diag), mapped to the test, script, file or primary source that supports it. A statement with no evidence is not made: see "What Greenlight does not claim" at the end.

Re-check commands are in the README (Tests and verification). "Tests" means `npm run check` (702 unit and property tests in 72 files at the finale-polish batch E commit; the same count as README and docs/TESTING.md).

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
| Both workspaces start in English; Tamil and Hindi are one tap away | `client/src/ui/bilingual.test.tsx`; `scripts/b10-audit.ts` |
| The theme follows the operating system until a choice is made | `client/src/lib/theme.test.ts`; `scripts/b9-audit.ts` and `scripts/b10-audit.ts` (theme matrix) |
| The demo's spotlight points at the real next control (including after playing and pausing Selvam's voice note) | `client/src/sample/walkthrough.test.ts`; `scripts/b10-audit.ts` (walk with real clicks) |
| Every Verify entry point in the demo opens the same Verify module with the case's record | `scripts/b10-audit.ts` (receipt buttons on the phone, the fingerprint link, the Verify tab, a new tab); `/verify` stays unframeable (`server/security.test.ts`) |
| After a price change the phone moves to the re-confirm screen by itself; the old tap never approves the new price | `scripts/b10-audit.ts` (two-pane and single-pane); GL-3/GL-4 tests unchanged |
| The printed receipt is black on white in every display choice | `scripts/b9-print.ts`, `results/b9-print.json`, `docs/screens/b9-print-*.png` |

## Recordings and voices

| Claim | Evidence |
|---|---|
| Selvam's voice notes are the maintainer's own voice (How the demo works, voice-note info tips, README) | Maintainer's statement; `docs/ASSETS.md` and `docs/AUDIO-INVENTORY.md` list each committed `samples/*.m4a` file |
| Deepak's lines are synthetic customer speech (Sarvam Bulbul), never a real customer recording; the audio is not in the repository | `docs/ASSETS.md`, `docs/AUDIO-INVENTORY.md`; `.gitignore` excludes `samples/recorded-audio/`; `scripts/fresh-clone-check.sh` asserts no recorded audio in the clone |
| Recorded Sarvam outputs are replayed by exact match; kept translations were selected from 6 recorded candidates, all kept | `samples/recorded/manifest.json`, `samples/recorded/takes.json`, `samples/recorded/take-selections.json`; `src/speech/recorded.test.ts`; `scripts/retake-customer-lines.ts --rebuild` reproduces the stored selection fields with no provider calls |
| The device voice is offered only when the device reports a local Hindi voice | `client/src/ui/provenance.test.tsx`; DEC-142 |

## Numbers on the home page (A1)

| Figure (exact wording on the page) | Source (primary) | Scope stated on the page |
|---|---|---|
| **28,24,79,760** two-wheelers registered in India (about 28.25 crore, electric and ICE combined), Vahan data as of 4 Dec 2024 | Lok Sabha Unstarred Question No. 2303, Ministry of Heavy Industries, answered 10 Dec 2024 (annexure: https://sansad.in/getFile/loksabhaquestions/annex/183/AU2303_7aU34D.pdf?source=pqals). Annexure totals: 28,55,015 electric + 27,96,24,745 ICE = 28,24,79,760 (sum re-checked in B9) | "A registration count, not active vehicles, riders, garages or a market size." |
| **121** languages with 10,000 or more speakers in Census 2011: 22 scheduled and 99 non-scheduled | Census of India 2011, Language, India, States and Union Territories (Table C-16), Paper 1 of 2018, general note ("The total number of languages arrived at is 121"; Part A 22 scheduled, Part B 99 non-scheduled), censusindia.gov.in catalogue 42458 | "A Census classification, not the languages Greenlight supports." |

The headline "India runs on two wheels" rests on the first figure and its stated scope. No market size, garage count or user count is claimed.

## Language scope (A4)

| Claim | Evidence |
|---|---|
| "Tested today: Tamil/Tanglish mechanic and Hindi customer, with English as a companion." | `results/b3-eval.json`, `results/answers-eval.json` (real Sarvam runs), the recorded library, `scripts/browser-check-b3.ts`. Tested by the maintainer. Tamil strings reviewed by a native Tamil speaker (the maintainer); Hindi strings reviewed by a native Hindi speaker |
| "Designed to extend to more Indian languages, one pair at a time, as each is tested and reviewed by native speakers." (marked **Roadmap**) | A design intent only. No other pair is tested |

The word "validated" is not used for any language pair.

## Credits (A5)

| Line | Status |
|---|---|
| "Voice-directed development with Wispr Flow." and "Greenlight was engineered by voice: the maintainer directed the build (product decisions, specifications, build instructions, reviews and fixes) by dictating with Wispr Flow, and verified the output with tests and checks." (home footer and `config/branding.ts`, "How the demo works", README, `docs/BUILT-WITH-VOICE.md`) | **The maintainer's own statement about his working process (DEC-157).** The product has no Wispr integration or API call (no Wispr code in the repository). No usage volume, percentage, partnership or endorsement is claimed |
| Sarvam AI (Saaras v4, Mayura v1, Bulbul v4 Flash) powers Live speech, translation and voice | Functional credit only: How the demo works > Technical details, provenance info tips, README, NOTICE/ASSETS and /diag. Adapters are in `src/speech`; parameters in `docs/PLATFORM_FACTS.md` |

## Hypotheses and targets (stated as such, not results)

| Statement | Status |
|---|---|
| "The garage owner pays, the mechanic operates it, and the rider uses it free." | A business-model hypothesis; not tested |
| "Pilot target: about 8 garages and about 100 riders." | A target for a pilot; no pilot has run; not traction |

## Comparisons

The only comparison wording allowed is: "The published workflows we found describe mechanic-side voice and written or tap-based customer approval; we did not find a two-sided spoken-language exchange described." The competitor rows behind it (MechFlow, Grease, GarageGuru) were reported by a reviewer and are not independently verified. The app and README make no competitor claim.

## What Greenlight does not claim

- It is not "the first" anything, and it does not claim no one else does voice for garages.
- It does not prevent overcharging, catch dishonest mechanics, or judge whether a repair is needed or safe. There is no AI diagnosis.
- The receipt is not legally binding, not a bill, not an invoice, not a contract and not proof of payment.
- The meaning check does not catch every translation error, and no accuracy figure is claimed for any model.
- Tamil strings reviewed by a native Tamil speaker (the maintainer); Hindi strings reviewed by a native Hindi speaker. No accent support is claimed.
- No market size, garage count, user count, testimonial or adoption figure is claimed.
- No hosted deployment is claimed: none exists.
- No WCAG conformance is claimed (axe results only).
- No Wispr product integration is claimed.
