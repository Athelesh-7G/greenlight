# Progress (Claude Code updates this after every task; keep it short)

Plan version in force: v1.3 (+ v1.3.1 amendments). Active decisions: see docs/DECISIONS.md (DEC-01..DEC-17).

| Step | Status | Notes |
|---|---|---|
| B0 Skeleton, smoke test, phone mic | done (iPhone check pending) | keyless check passes from a fresh clone; real Sarvam smoke ran (17/17 stages ok); tunnel verified; the user still has to open /diag/mic on the iPhone and choose a Hindi voice |
| B1 Consent engine | not started | |
| B2 First vertical slice (two devices) | not started | first settle the STT-mode vs translation question (PLATFORM_FACTS 2.2) and the PLAN 7.4 passcode rule (DEC-17) |
| B3 Language bridge | not started | |
| B4 Decide and confirm | not started | |
| B5 Harden and controls | not started | |
| B6 Keyless path and hosted link | not started | |
| B7 Optional photo | not started | only after B0-B6 |
| B8 Production | not started | |

## What exists
- `server/`: Express 5 on 0.0.0.0:3000. `GET /api/health`, `GET /api/config` (`{liveAvailable}` only), static `client/dist`, and an SPA fallback that renders the Live status into the shell (DEC-10). Typed config module (`server/config.ts`).
- `client/`: Vite + React. The main screen has the title, README line 1, a disabled "Sample mode (arrives in B6)" button and a Live card. `/diag/mic` shows the secure context, getUserMedia and MediaRecorder type probes, and has a 5 s test recording with MIME type, size and playback. Fonts are self-hosted; the design tokens are CSS variables.
- `src/speech/http.ts`: shared Sarvam client with the PLAN 9.2 error taxonomy (tested). `src/speech/sarvam-schemas.ts` holds the Zod response schemas. `src/engine`, `src/understand` and `src/render` are empty placeholders.
- `scripts/`: check-env, secret-scan, keyless-check, tunnel (`--verify`), smoke-sarvam.
- Docker: multi-stage node:24-alpine, non-root, HEALTHCHECK; compose maps 3000:3000 with the `gl-data` volume and needs no `.env`.
- `results/smoke-b0.json` (canonical) and `results/smoke-b0-run1.json`.
- Tests: 27 (config, server routes, HTTP client).

## Next
B1 (consent engine), when the user says so. Pending from the user: iPhone /diag/mic test, Hindi voice choice, native check of the Mayura outputs.
