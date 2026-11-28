# Progress (Claude Code updates this after every task; keep it short)

Plan version in force: v1.3 (+ v1.3.1 amendments). Active decisions: see docs/DECISIONS.md (DEC-01..DEC-36).

| Step | Status | Notes |
|---|---|---|
| B0 Skeleton, smoke test, phone mic | done (iPhone check pending) | keyless check passes from a fresh clone; real Sarvam smoke ran (17/17 stages ok); tunnel verified; the user still has to open /diag/mic on the iPhone and choose a Hindi voice |
| B1 Consent engine | done | 161 tests green incl. GL-1..GL-18 and a fast-check property (seed 20261128, 400 runs); `npm run trace` runs the seed scenario through the real CaseStore |
| B2 First vertical slice (two devices) | not started | first settle the STT-mode vs translation question (PLATFORM_FACTS 2.2) and the PLAN 7.4 passcode rule (DEC-17) |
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
- Not built yet: server routes that use the engine (B2). `scripts/trace.ts` / `docs/TRACE.md` (ID to test mapping) is not built; requirement IDs appear in test names.

## Open for B3
- Choose the STT mode by testing codemix against transcribe on the real clip. Recommendation so far: **codemix for item extraction** (English part names stay in Latin script and match the rate card).
- Use **Mayura code-mixed** for translation, because modern-colloquial inverted the A3 meaning ("change it now" became "you can already change").
- **Strip the vocative "அண்ணா" before translating**: Mayura renders it as "यार"/"Bro", which is too casual.

## Open for B5
- Stop retrying 429 `seat_budget_exhausted_error`; read `error.code` in `src/speech/http.ts` (DEC-12).

## Next
B2 (first vertical slice), when the user says so. Still pending from the user:
- the iPhone `/diag/mic` test
- the Hindi voice choice
- native checks of the Mayura outputs, the Tamil number words and the Hindi/Tamil rate-card labels
