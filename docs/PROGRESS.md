# Progress (Claude Code updates this after every task; keep it short)

Plan version in force: v1.3 (+ v1.3.1 amendments). Active decisions: see docs/DECISIONS.md (DEC-01..DEC-54).

| Step | Status | Notes |
|---|---|---|
| B0 Skeleton, smoke test, phone mic | done (iPhone check pending) | keyless check passes from a fresh clone; real Sarvam smoke ran (17/17 stages ok); tunnel verified; the user still has to open /diag/mic on the iPhone and choose a Hindi voice |
| B1 Consent engine | done | 161 tests green incl. GL-1..GL-18 and a fast-check property (seed 20261128, 400 runs); `npm run trace` runs the seed scenario through the real CaseStore |
| B2 First vertical slice (two devices) | done (iPhone manual run pending) | 211 tests green; `npm run e2e` (HTTP, real Bulbul) and `scripts/browser-check.ts` (headless Chrome, two contexts, audio plays) pass against Docker with the key; the user runs docs/B2-TEST-SCRIPT.md on the iPhone |
| B3 Language bridge | not started | |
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

## Open for B3
- Choose the STT mode by testing codemix against transcribe on the real clip. Recommendation so far: **codemix for item extraction** (English part names stay in Latin script and match the rate card).
- Mayura is **code-mixed** everywhere (DEC-38); modern-colloquial inverted the A3 meaning.
- **Strip the vocative "அண்ணா" before translating**: Mayura renders it as "यार"/"Bro".
- **Plural fix**: normalise item names in translated text (for example "horns") to the rate-card singular form by alias, in code, after translation.
- **Unknown or unmatched findings** from speech must stay visible to the mechanic as "Not on rate card". They can be sent only after the mechanic types an explicit price (extends DEC-24). B3 must never silently drop a finding.
- English-language customers have no configured voice (DEC-37); add one if English audio is wanted.

## Open for B5
- (done in B2, DEC-51) 429 `seat_budget_exhausted_error` is no longer retried.
- Mechanic UI in Tamil (PLAN 8.1) is deferred (DEC-54).

## Next
B3 (language bridge), when the user says so. Still pending from the user:
- the two-device run of `docs/B2-TEST-SCRIPT.md` on the iPhone
- native checks of the Hindi and Tamil wording
