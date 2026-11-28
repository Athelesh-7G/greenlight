# Progress (Claude Code updates this after every task; keep it short)

Plan version in force: v1.3 (+ v1.3.1 amendments). Active decisions: see docs/DECISIONS.md (DEC-01..DEC-73).

| Step | Status | Notes |
|---|---|---|
| B0 Skeleton, smoke test, phone mic | done (iPhone check pending) | keyless check passes from a fresh clone; real Sarvam smoke ran (17/17 stages ok); tunnel verified; the user still has to open /diag/mic on the iPhone and choose a Hindi voice |
| B1 Consent engine | done | 161 tests green incl. GL-1..GL-18 and a fast-check property (seed 20261128, 400 runs); `npm run trace` runs the seed scenario through the real CaseStore |
| B2 First vertical slice (two devices) | done | the user's iPhone run produced the 9 B2 fixes, applied in B3 (DEC-70) |
| B3 Language bridge | done (real-iPhone speech pending) | 277 tests; `npm run eval:b3` with the real APIs (251 paise est.); `scripts/browser-check-b3.ts` passes locally and over the HTTPS tunnel with real STT/translation/TTS and injected fake microphones |
| B4 Decide and confirm | not started | |
| B5 Harden and controls | not started | |
| B6 Keyless path and hosted link | not started | |
| B7 Optional photo | not started | only after B0-B6 |
| B8 Production | not started | |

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

## Open (after B3)
- Real iPhone speech is not verified yet: recording (AAC/MP4) through the tunnel to Saaras, iOS audio playback with the new state machine, and polling updates. Run `docs/TEST-SCRIPT.md`.
- STT quality rests on one clip and one speaker. Codemix mis-heard "horn" as "Headlight bulb" (with keyterms) and as "ஆனால்" (after Chrome re-encoding). Mechanic review and Needs attention catch these; record 5-10 more real clips before any accuracy statement.
- Mayura code-mixed inverts some answers ("change the brake now" became "you can already change"). The answer preview shows it to the mechanic. Item reasons have no preview yet; consider back-translations for reasons too (B4/B5).
- Native-speaker checks: Hindi UI strings, Tamil number words, the Hindi and Tamil labels, the answer label wording.
- Mechanic-side language is not auto-detected (ta-IN forced, DEC-62).
- Free-text custom items with a typed price are still out of scope (DEC-24, DEC-58).
- Mechanic UI in Tamil (PLAN 8.1) is deferred (DEC-54).

## Next
B4 (decide and confirm: receipt, revision timeline, verify) when the user says so. Pending from the user: the iPhone run of `docs/TEST-SCRIPT.md` and the native checks above.
