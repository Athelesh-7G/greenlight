# Progress (Claude Code updates this after every task; keep it short)

Plan version in force: v1.3 (+ v1.3.1 amendments). Active decisions: see docs/DECISIONS.md (DEC-01..DEC-153).

| Step | Status | Notes |
|---|---|---|
| B0 Skeleton, smoke test, phone mic | done (iPhone check pending) | keyless check passes from a fresh clone; real Sarvam smoke ran (17/17 stages ok); tunnel verified; the user still has to open /diag/mic on the iPhone and choose a Hindi voice |
| B1 Consent engine | done | 161 tests green incl. GL-1..GL-18 and a fast-check property (seed 20261128, 400 runs); `npm run trace` runs the seed scenario through the real CaseStore |
| B2 First vertical slice (two devices) | done | the user's iPhone run produced the 9 B2 fixes, applied in B3 (DEC-70) |
| B3 Language bridge | done | 277 tests; `npm run eval:b3` with the real APIs (251 paise est.); `scripts/browser-check-b3.ts` passes locally and over the HTTPS tunnel with real STT/translation/TTS and injected fake microphones. AT-1 verified once on real devices (Mac + iPhone over the tunnel); one speaker, one session; no accuracy claim |
| B4 Decision Receipt, /verify, sharing | done | 336 tests in 31 files; receipt recomputed from the ledger on both sides; public client-side /verify with sample record and tamper demo; `npm run eval:answers` (282 paise est., `results/answers-eval.json`); browser check passes locally and over the tunnel |
| B5 Polish, mandatory preview, hardening | done (live tunnel check partial, see DEC-105) | 381 tests in 35 files; design system and every screen restyled (docs/screens, 2 review rounds, axe 0 violations); mandatory answer preview with meaning gate and recorded override; reason Translate again and Tamil check; B4 typed-run fix (root cause DEC-91); restart and session-expiry tests; Docker restart check passes |
| B6 Keyless Sample mode (Interactive Replay), spend UI removal, GitHub push, fresh-clone test | done (the push and the GitHub fresh-clone check were completed in B6b) | 416 tests in 43 files; recorded library (S1-S4, GATE) from real Sarvam calls; /sample split screen; provenance chips; keyless check and a fresh-clone rehearsal (local clone, no audio) pass with 32/32 browser checks, 0 axe violations, 0 outbound requests; live regression passes; `git push origin main` failed: GitHub rejected the stored credentials |
| B6b Push, own-voice S1, best-of-6 takes, honest override step, build hardening | done (pushed 5a4161c; GitHub fresh-clone check passed 41/41) | 417 tests in 43 files; sample check 41/41, 0 axe violations, 0 outbound requests; 16 no-cache builds pass (failure not reproduced) |
| B7 Design foundation (tokens, dark mode, bilingual glosses, identity, home, sample shell) | done (push and fresh-clone check: see the B7 report) | 436 tests in 48 files; contrast 68 pairs AA (0 failures); `scripts/b7-check.ts` 30/30 with 74 axe audits (37 light, 37 dark) and 0 violations, no zoom-out or horizontal scroll at 320/390/1280/1920 px, 0 off-origin requests (534 recorded, 4 same-origin font files), no theme flash; `scripts/offline-scan.ts` passes; sample check 41/41; screens.ts 40 captures axe 0; browser-check (stub providers) 20/20; e2e-local 26/26 |
| B8 Guided demo walkthrough, garage workspace, home positioning, bilingual completeness, audio | done (push and fresh-clone check: see the B8 report) | 458 tests in 54 files; `scripts/b8-check.ts` 186/186 (walkthrough per step, A1 whitelist, bilingual audit 33 stage/display combinations, layouts 1280x720/1440x800/1920x1080/900x800, 320 px reflow, controls in both themes, local-only voice, targets, keyboard confirm, phone states, home); sample check 42/42; b7-check 30/30; browser-check 20/20 (stub); e2e-local passes; live browser-check-b3 passes (in-process :3104); restart-check passes (isolated gl-restart :3003); screens.ts 40 captures axe 0 |
| B9 Judge-ready experience and release verification | done (see the B9 report for pushed hashes and the fresh-clone result) | Light-by-default global theme; guided demo fits 1470x730 and 1366x650 at 100% (top bar 44, coach ≤ 58); colour-coded workspace modules, Voice notes, Add a repair item; voice-first customer lines with English; home rebuilt (H1 "India runs on two wheels. Repair conversations need to work both ways.", two verified figures, four steps); receipt "Record sealed" + fingerprint, /verify?code=, /diag; print always light (`scripts/b9-print.ts`); `scripts/b9-audit.ts` (routes x themes x viewports, demo matrix, bilingual invariant, theme, 0 outbound); README judge-first, CLAIMS, KNOWN-LIMITS, SUBMISSION-CHECKLIST |
| B10 Optional photo | not started | |
| B11 Production | not started | |

## What exists
- B0: Express server (`/api/health`, `/api/config`), React main screen and `/diag/mic`, Docker keyless start, Sarvam smoke test (`results/smoke-b0.json`), shared provider HTTP client (`src/speech/http.ts`).
- B1, `src/engine/` (pure):
  - `decide()`, `apply()`, `replay()`
  - Zod command and event schemas (strict; CUSTOMER_CONFIRM typed as customer + tap)
  - branded approvals minted only in the confirm fold
  - selections (snapshot, STALE, CONFIRMED, spoken drafts)
  - `budgetOptions()`, `summary()`, integer-paise money, `phraseInTranscript()` (NFC, whitespace collapse, Latin case-fold), rate-card schema
- B1, `src/ledger/`:
  - canonical JSON, SHA-256 hash chain, `verifyChain()`
  - JSONL parse with unterminated-tail recovery (`.partial` + RECOVERY_NOTE) and BROKEN read-only cases
  - `CaseStore`: per-case single-writer queue; validate, then append + fsync, then publish
  - injectable IO for crash tests; rate-card file loader
- B1, `src/render/`: `formatRupees()`, `rupeesToWords()` for hi/ta/en (0..99,999, table-driven), Appendix B templates with display (digits) and spoken (words) twins.
- `config/rate-card.json`: 10 items, illustrative prices.
- `scripts/trace-seed.ts` (`npm run trace`).
- B2, server:
  - `server/routes.ts`: garage passcode login, case and item API, send, link create/revoke/regenerate, delete case, customer `/api/me` (budget, selection, confirm, stream, read-back audio)
  - `server/views.ts`: customer and mechanic views
  - `server/sse.ts`: live views
  - `server/sessions.ts`, `server/tokens.ts`: hashed sessions and salted link tokens
  - `server/spend.ts`: atomic spend reservation, daily and total caps, `usage.jsonl`
  - `server/audio.ts`: in-memory LRU, per-case limit
  - retention job; strict CSP; redacted access log; trust-proxy setting
- B2, client:
  - `client/src/garage/`: login, cases, case screen with picker, edit with warning, send, link with QR, feed, authorised work, spend line
  - `client/src/customer/`: Hindi-first screens, हिन्दी/EN toggle, the single green Confirm, banners, reconnect
- `config/voices.json` (DEC-37); `src/speech/tts.ts`.
- Not built yet: speech input (B3). `scripts/trace.ts` / `docs/TRACE.md` (ID to test mapping) is not built; requirement IDs appear in test names.
- B3, language bridge:
  - `src/understand/`: findings matcher (aliases, urgency phrases, negation, Needs attention), customer intent parser, number reading (inverse of numbers.ts), translation guards (vocative, plural and "break", number guard)
  - `src/speech/stt.ts` (Saaras) and `src/speech/translate.ts` (Mayura) providers
  - `server/speech.ts`: drafts, spend reservation, GL-12 check, guarded translation, answer back-translation preview
  - routes: mechanic turns, findings accept/map/dismiss, send with reason translation (blocked while findings are undecided), answers (preview, then send); customer audio turns with intent, questions, item and answer audio
  - client: recorder (25 s cap, 2 MB, MIME order), Tamil review and findings panel, question cards with preview, customer speak panel ("What I heard"), questions and answers with audio, one audio state machine, sticky bars, `?debug=1` overlay, SSE with a polling fallback
- `config/speech.json` holds the eval-chosen settings (DEC-60..62).

- B4, Decision Receipt and verification:
  - `src/render/receipt.ts`: `buildReceipt()` folds the ledger lines with the engine; confirmed work at current versions (en/hi/ta names, qty, price, price source, stated urgency, confirmed-at, selection), total, budget fit, Later, declined, items waiting for re-confirmation (outside the total), approval history with voids, verification block, exact disclaimer (hi/ta drafts); `shareText()`, `whatsappUrl()`, `receiptText()`, `checkPrintedReceipt()`
  - `src/ledger/verify-core.ts`: canonical JSON + `verifyChainWith()` with an injected async SHA-256 (node:crypto or WebCrypto), same results as `verifyChain()`
  - API: `GET /api/me/receipt(.json)`, `GET /api/cases/:id/receipt(.json)` (no-store, attachment, rate-limited, 409 NO_CONFIRMATION); views carry `has_receipt`
  - client: `ReceiptView` (print A4 stylesheet, WhatsApp share, copy, download with privacy notice, verify link, collapsed technical details), customer receipt step and top-bar entry, garage `/garage/case/:id/receipt`, public `/verify` (file or paste, VALID/INVALID with the entry, printed-summary check, "Try tampering", "Load the sample record", limits)
  - `samples/receipt-seed.json` (synthetic, from `npm run trace`), bundled at `/samples/receipt-seed.json`
  - `scripts/eval-answers.ts` (`npm run eval:answers`) + `src/understand/answer-meaning.ts` (code-only meaning check)

## Demo answer candidates (B4, `results/answers-eval.json`; a native speaker must still read them)
Mayura code-mixed is not deterministic (DEC-87): the same text can come back right once and inverted the next time. Whatever Selvam says, he should tap "Check translation" and rephrase if the Tamil back-translation does not mean what he said.
1. `Brake-ஐ இப்பவே change பண்ணிடுங்க. Horn-ஐ அப்புறம் பார்த்துக்கலாம்.` (Tanglish): passed the code check in 2 of 2 runs ("Brake - इसे अभी change करो। हम horn को बाद में देखेंगे।"). The only phrasing that passed every run.
2. `பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.` (the A3 line; a leading அண்ணா is stripped): passed 1 of 3 runs of the identical text, and twice gave "पहले ही" ("already"). Not safe without the preview.
3. `பிரேக் இப்பவே மாற்றுங்கள். ஹாரன் பிறகு பார்க்கலாம்.` (formal): 0 of 2; "अब brake लगाओ" ("apply the brake now") has no change verb.

- B5, interface and hardening:
  - `client/src/ui/`: icons, wordmark (also the favicon), AppBar, Button, Chip, StatusPill, Banner, Stepper, MicButton, TranscriptBox, EmptyState, Skeleton, Toast, UpdatedAgo; `client/src/styles.css` design system
  - garage two-column workspace with steps, gated answer preview, reason "Translate again" and Tamil check; customer stepper and Hindi-first Confirm; landing; receipt document look; /verify verdicts
  - server: mandatory answer preview (hash + 5 min), meaning gate (`checkTranslation`), `ANSWER_SENT.meaning_check` (additive), reason preview/apply/check routes, failure categories (`src/render/translation-status.ts`), retry on connection errors, Mayura 8 s, concurrency 3
  - scripts: `scripts/screens.ts` (stub screenshots + axe), `scripts/restart-check.ts` (Docker restart mid-case)

- B6, Sample mode ("Interactive Replay with provenance"):
  - modes: GL_MODE auto/live/sample, GL_SAMPLE_ENABLED, GL_SAMPLE_AUDIO; per-case providers (sample cases "s-<scenario>-<hash>")
  - `src/speech/recorded.ts`: RecordedProvider (exact hash keys, NEEDS_KEY), `samples/recorded/manifest.json` (26 transcripts, 56 translations incl. back-translations and English glosses, 34 Bulbul entries, 19 clips), `samples/scenarios/*.json`
  - provenance as an additive optional field on the four speech events; chips in both apps; "Computed by Greenlight"
  - `server/sample.ts`: /api/sample/{scenarios,start,leave,clips}; case-scoped garage session; frame-ancestors 'self' only for the two pane routes; `server/net-guard.ts` (sample mode: no outbound requests)
  - client: `/sample` picker, `/sample/run/:case` split screen with step strip, optional audio with browser-voice fallback, home "Start sample (no key needed)"
  - scripts: `record:samples`, `sample-check.ts`, `fresh-clone-check.sh`, `history-scan.sh`, `live-regression.ts`, `usage.ts`
  - spend never shown in the UI; caps GL_SPEND_DAILY_PAISE / GL_SPEND_TOTAL_PAISE

## Open (B6)
- B6b: S1 answer is the maintainer's own voice; best-of-6 recorded takes for S1-S4 (all kept in samples/recorded/takes.json); errors that appeared in all 6 takes remain and are listed in DEC-123.
- S1's answer is still flagged in all six takes: the check does not know "बिना delay" or "சீக்கிரம்". This is a list gap, not changed per B6b; needs native review.
- Native-speaker review of the B6 word-list additions (DEC-117), the Hindi customer lines, and the new Hindi string "सवाल की तरह भेजिए".
- Real-device look at /sample (TEST-SCRIPT section 9).
- Translation quality seen in the recordings and live runs (not claims; examples for the deck): "don't postpone" → "don't push"; "tight" → "crack"; "worn" → "brake applied"; the meaning check flags some of these and not others.

## Open (B5 carry-over)
- Live browser check over the tunnel did not complete in B5 (script bug after the gate tripped, now fixed; DEC-105). Re-run it once: `node --env-file=.env scripts/browser-check-b3.ts https://….trycloudflare.com tunnel`.
- Native-speaker check of new Hindi strings (stepper labels, "बोलने से कुछ पक्का नहीं होता…", expired-link line) and of the meaning-gate word lists.
- The meaning gate is a screening aid on a few patterns; it will miss other meaning errors. Selvam still reads the Tamil check.

## Open for B6/B8
- Sample mode (B6): the recorded Tamil-Hindi dialogue; enable the landing card (it says "Available in the next build" until then).
- Hosting with HTTPS that passes SSE, or rely on the 2 s polling fallback (DEC-68); spend caps and keys in the host environment.
- README and CLAIMS pass (PLAN 17), demo video (<= 3 min, with the Wispr Flow clip, DEC-01), pitch deck PDF.
- **Sarvam balance reminder:** the container's estimated usage is 1854 paise in total (estimates, not the account balance). Check the real balance on the Sarvam dashboard before the demo and the finale; 402 or 429 seat_budget_exhausted means top-up, and the app now says so plainly.

## Open (after B3)
- AT-1 verified once on real devices (Mac + iPhone over the tunnel); one speaker, one session; no accuracy claim. The user saw no mishearing, wrong translation or delay (B4 prompt, 2026-11-28).
- STT quality rests on one clip and one speaker. Codemix mis-heard "horn" as "Headlight bulb" (with keyterms) and as "ஆனால்" (after Chrome re-encoding). Mechanic review and Needs attention catch these; record 5-10 more real clips before any accuracy statement.
- Mayura code-mixed inverts some answers ("change the brake now" became "you can already change"). The answer preview shows it to the mechanic. Item reasons have no preview yet; consider back-translations for reasons too (B4/B5).
- Native-speaker checks: Hindi UI strings, Tamil number words, the Hindi and Tamil labels, the answer label wording.
- Mechanic-side language is not auto-detected (ta-IN forced, DEC-62).
- Free-text custom items with a typed price are still out of scope (DEC-24, DEC-58).
- Mechanic UI in Tamil (PLAN 8.1) is deferred (DEC-54).

## Next
B9 is the final build step. Left for the maintainer: the demo video, the deck, the dashboard submission (docs/SUBMISSION-CHECKLIST.md), native-speaker review of docs/HINDI-REVIEW.md and docs/TAMIL-REVIEW.md, and the manual pass in docs/TEST-SCRIPT.md section 12.

Earlier: B6 (Sample mode, hosting) when the user says so. Pending from the user: look at the screens on a real phone and laptop (TEST-SCRIPT section 0-7), one tunnel run of the browser check if wanted, and native checks.

- B7, design foundation (prompt: docs/prompts/B7.md):
  - Task 0: meaning check reads "बिना delay / जल्दी / आज ही" (hi) and "சீக்கிரம்" (ta) as urgent; recheck in `results/b7-recheck.json` (DEC-126)
  - tokens (`client/src/design/tokens.css`, light + dark), contrast report (`scripts/contrast-report.ts`, `docs/design/contrast.md`), self-hosted variable fonts (DEC-128), components (`client/src/ui/ds.tsx`), theme before first paint (`/theme-init.js`), `/design` gallery (GL_DESIGN=1), `docs/DESIGN.md`
  - bilingual components and per-device display preference (`client/src/ui/bilingual.tsx`); English glosses (`server/gloss.ts`, hash + language cache, non-blocking, retry; DEC-127)
  - identity (concept A; `scripts/brand-assets.ts`, `client/public/brand/`, `docs/brand/`; DEC-129); home (`client/src/Home.tsx`, `HeroDemo.tsx`; DEC-130); sample shell (DEC-131); no page wider than the phone (DEC-132)
  - checks: `scripts/b7-check.ts` (results/b7-check.json, docs/screens/b7-*.png, docs/screens/b7-axe.json), `scripts/offline-scan.ts` (results/b7-offline.json), `scripts/bundle-sizes.ts` (results/b7-sizes-after.json vs b7-sizes-before.json)
- Next: the user's manual pass on Mac Brave and iPhone in light and dark (docs/TEST-SCRIPT.md section 10); then the demo video and deck.

- B8 (prompt: docs/prompts/B8.md, plan: docs/B8-PLAN.md):
  - one bilingual helper for fixed UI (`client/src/ui/tx.tsx`); customer strings complete (DEC-134); garage Tamil-primary (`client/src/garage/strings.ts`, 193 Tamil strings for native review; DEC-135)
  - opaque bars, legible segmented controls, phone theme menu, 48/40 px targets (DEC-136); no page wider than the phone in any state
  - garage workspace: case header, pinned decision summary, Findings | Conversation | Customer & session, finding cards, real mic level, clip playback (DEC-137)
  - guided walkthrough: `client/src/sample/walkthrough.ts`, coach bar, spotlight, Guided/Explore, Restart, A1 whitelist, /verify inside the demo (DEC-138)
  - home positioning and hero (DEC-140); GL_LIVE_DEMO_URL (https only; none configured)
  - customer lines: S1 question regenerated and disclosed (DEC-139, `scripts/retake-customer-lines.ts`)
  - view fix: edited item's finding stays accepted (DEC-141)
  - docs: `docs/AUDIO-INVENTORY.md`, `docs/AUDIT-CARDS.md`
- Next: the user's native review of the Tamil and Hindi strings (DEC-134, DEC-135), the manual pass (TEST-SCRIPT section 11), then B9.
