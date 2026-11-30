# Greenlight

**India runs on two wheels. Repair conversations need to work both ways.**

Greenlight is a voice-first repair conversation for independent two-wheeler garages. The mechanic explains his findings in Tamil or Tanglish; the rider hears them in Hindi (with English), asks questions by voice, chooses work within a budget, and approves the exact items, prices and versions with his own confirm tap. Every step is kept in a tamper-evident record anyone can verify.

The principle: **Rules decide. AI proposes. Customer confirms.**

Voice-directed development with Wispr Flow ([how it was built](#built-by-voice-with-wispr-flow)).

## Run it in about a minute

You need Docker with Compose v2 (for example [Docker Desktop](https://www.docker.com/products/docker-desktop/)). No key, no `.env`, no passcode, no account and no external service are needed.

```bash
git clone https://github.com/Athelesh-7G/greenlight.git
cd greenlight
docker compose up --build
```

1. Open **http://localhost:3000**.
2. Click **Explore the demo**.
3. Choose a scenario. The guided demo starts with Selvam's garage workspace and Deepak's phone side by side.

The first build downloads the npm dependencies. If port 3000 is busy, run `GL_PORT=3001 docker compose up --build` and open http://localhost:3001; the container port stays 3000. The keyless demo makes no outbound network request (`/diag` shows the count: 0).

## What it does

1. **The mechanic explains.** Selvam speaks Tamil or Tanglish, reviews his transcript and the findings, and shares the repair reasons and rate-card items.
2. **The customer understands and asks.** Deepak hears the explanation in Hindi, with English, reviews the work and asks questions in Hindi. His question reaches Selvam in Tamil.
3. **The mechanic replies.** Selvam answers in Tamil and checks the answer's Tamil read-back before it goes; Deepak receives the reply in Hindi.
4. **The customer chooses and confirms.** Deepak chooses work within a budget, reviews the exact items, prices and versions, and confirms with his own tap. The decision is recorded and can be verified at `/verify`.

In the guided demo, a coach bar walks through nine steps:
- **Show me** points at the real next control.
- **Do this step for me** presses only safe, whitelisted controls: it never accepts a finding, sends, sets a budget, overrides a check or confirms.
- **Explore** opens every module.

The screens start in English, and Tamil and Hindi are one tap away. Selvam's voice notes are the maintainer's own recordings. Deepak's lines are synthetic speech, shown as text with English, because generated audio is not redistributed (see [Licence and credits](#licence-and-credits)).

## Built by voice with Wispr Flow

Greenlight was engineered by voice. The maintainer directed the build by dictating with Wispr Flow: the product decisions, the specification and its invariants, the build instructions, the reviews and the fixes. Then he verified every result with tests and checks.

The loop was:
1. Dictate the intent.
2. An AI coding agent executes it.
3. The tests, browser walkthroughs and audits verify it.
4. Review by voice again, until everything is green.

More in [docs/BUILT-WITH-VOICE.md](docs/BUILT-WITH-VOICE.md). This is the maintainer's own process; the product itself has no Wispr integration.

## Live mode and how Sarvam is used

The same interface runs Live with real speech. Live uses Sarvam's APIs:

| Step | Sarvam model | Used for |
|---|---|---|
| Speech to text | Saaras v4 | Selvam's Tamil/Tanglish findings and answers (codemix), Deepak's Hindi questions, budget and choices |
| Translation | Mayura v1 | Tamil → Hindi reasons and answers, Hindi → Tamil questions, English glosses. Every answer is read back into Tamil and screened by a meaning check; Selvam can translate again, reword, or send anyway, and an override is recorded |
| Text to speech | Bulbul v4 Flash | The Hindi voice for reasons, answers and read-backs |

Prices, quantities and totals never come from speech or translation. They come from the rate card through templates.

What Live needs:
- your own Sarvam API key;
- a garage passcode chosen by the operator;
- HTTPS for phone microphones, because browsers allow the microphone only in a secure context.

To run it:
1. `cp .env.example .env`, then set `SARVAM_API_KEY` and `GARAGE_PASSCODE`.
2. `docker compose up --build`, then open http://localhost:3000/garage.
3. For a phone, `npm run tunnel` (needs `cloudflared`) prints an `https://…` address.

Server-side caps (`GL_SPEND_DAILY_PAISE`, `GL_SPEND_TOTAL_PAISE`) pause Live speech when they are reached. Spend is never shown in the app; `npm run usage` prints the estimates.

The keyless guided demo replays results recorded once from these APIs, by exact match only:
- transcripts, translations, read-backs and glosses;
- 6 recorded candidates for each S1–S4 translation, all kept.

Greenlight's own logic runs live in both modes. What was tested against the real APIs, with its sources, is in [docs/LIVE-EVIDENCE.md](docs/LIVE-EVIDENCE.md).

## Architecture and trust model

- **Pure engine** (`src/engine`). Time and ids are injected; there is no I/O. Every state change is a fold over events: items, versions, selections, approvals.
- **Invariants.** GL-1 to GL-18 each have unit tests and are exercised by a fast-check property over random event sequences. Two examples:
  - an approval exists only after a customer confirm tap on an active selection;
  - any change to an item's price, quantity, key or reason voids its approval.
- **Ledger** (`src/ledger`). There is one append-only JSONL file per case, and each entry is chained to the previous one by SHA-256. Writes run through a per-case single-writer queue, and a confirm is `fsync`ed before success is reported. Cases rebuild from the ledger on boot; a broken chain puts the case in read-only recovery.
- **The confirm-tap rule.** No voice reply, AI output, walkthrough button or mechanic action can approve. A provider failure never moves anything towards approval.
- **Decision Receipt and `/verify`.** The receipt is recomputed from the ledger and shows a fingerprint (the first 8 hex digits of the last entry's hash). `/verify` re-checks the whole chain in the browser and compares that fingerprint.
  - **It proves** that no entry was changed, removed from the middle, added or moved.
  - **It does not prove** who held the phone, that anything was paid, or that the repair was needed. Removing the newest entries is detectable only against the fingerprint given at the time.
  - The receipt is a tamper-evident record of what was approved, not a bill or a contract.

## Tests and verification

Results are from the B10 release run on 30 Nov 2026. Browser checks drive headless Google Chrome; set `CHROME_BIN` if it is not in the default macOS location.

| Suite | Command | Latest result |
|---|---|---|
| Typecheck, unit and property tests, secret scan | `npm run check` | 477 tests in 56 files pass; secret scan OK |
| Full-history scans | `bash scripts/history-scan.sh`; `node scripts/exposure-scan.ts` | No secret in any blob (1,575 scanned). history-scan flags only 10 screenshots over 1 MB (see docs/KNOWN-LIMITS.md) |
| No external loads | `node scripts/offline-scan.ts http://localhost:3000` | Pass |
| Keyless Docker start (fresh clone of HEAD) | `bash scripts/keyless-check.sh` | Pass |
| Guided demo end to end, real clicks, axe, 0 outbound | `npm run sample:check http://localhost:3000` | 43/43 |
| Design and theme audit | `node scripts/b7-check.ts http://localhost:3000` | 30/30 |
| Walkthrough, bilingual, layouts, targets, keyboard | `node scripts/b8-check.ts http://localhost:3000` | 192/192 |
| Routes × themes × viewports, demo matrix, bilingual invariant, theme | `node scripts/b9-audit.ts http://localhost:3000` | 153/153 (182 route layouts, axe 0 serious/critical) |
| Workspace scale, English default, spotlight walk, Verify entry points, price-change flow, theme matrix, home layout | `node scripts/b10-audit.ts http://localhost:3000` | 145/145 (8 walks, 168 spotlight checks) |
| Receipt print, black on white | `node scripts/b9-print.ts http://localhost:3000` | Pass (4 PDFs, every page checked) |
| Two-role flow (stub providers) | `node --env-file=.env scripts/browser-check.ts <base>`; `npm run e2e -- <base>` | Pass; 26/26 |
| Live loop with real Sarvam | `node --env-file=.env scripts/browser-check-b3.ts <base> <label>` | 35/35, 16 provider calls ([docs/LIVE-EVIDENCE.md](docs/LIVE-EVIDENCE.md)) |
| Restart mid-case (Docker) | `GL_COMPOSE_PROJECT=<project> node scripts/restart-check.ts <base>` | Pass |
| Fresh clone of the pushed commit | `bash scripts/fresh-clone-check.sh https://github.com/Athelesh-7G/greenlight.git <commit>` | Pass on the pushed B10 commit |

The `b7`, `b8` and `b10` audits expect a keyless app started with `GL_DESIGN=1` (it adds the `/design` gallery). The manual test script is [docs/TEST-SCRIPT.md](docs/TEST-SCRIPT.md).

## Repository map

| Path | What it holds |
|---|---|
| `src/engine` | Pure decision rules: items, versions, selections, approvals |
| `src/ledger` | Hash chain, case store, replay, verification core |
| `src/speech`, `src/understand` | Sarvam adapters, recorded library, extraction, meaning check |
| `src/render` | Receipt, numbers in words, templates |
| `server` | Express app, routes, sessions, spend caps, `/api/diag` |
| `client` | React apps: home, garage workspace, customer phone, guided demo, `/verify`, `/diag` |
| `samples` | The maintainer's own voice recordings, scenarios, recorded Sarvam text outputs |
| `scripts` | Checks, audits, recording and evaluation tools |
| `docs` | Claims, known limits, assets, design, decisions, live evidence, screenshots |

## Configuration

Every setting is optional; see [.env.example](.env.example). The key and passcode are empty there, and known placeholder values are treated as unset, so the file can never act as a credential. `docker-compose.yml` maps `${GL_PORT:-3000}:3000` and passes only the variables `.env.example` documents.

## Scope and limits

- **Tested today:** a Tamil/Tanglish mechanic and a Hindi customer, with English as a companion.
- **Roadmap:** designed to extend to more Indian languages, one pair at a time, as each is tested and reviewed by native speakers.
- The Hindi and Tamil interface text still awaits a native-speaker review ([docs/HINDI-REVIEW.md](docs/HINDI-REVIEW.md), [docs/TAMIL-REVIEW.md](docs/TAMIL-REVIEW.md)).
- Greenlight runs as one container and one Node process.
- Speech recognition and machine translation make mistakes, and the recorded samples keep real ones.

The full list is in [docs/KNOWN-LIMITS.md](docs/KNOWN-LIMITS.md). Every public claim is mapped to its evidence in [docs/CLAIMS.md](docs/CLAIMS.md).

## Where to look

| The hackathon asks for | Where |
|---|---|
| The problem | [What it does](#what-it-does); the home page's "The problem" section |
| Users, and how many | The home page's evidence strip and [docs/CLAIMS.md](docs/CLAIMS.md) (registered two-wheelers, with source and scope) |
| Dependencies, and what if they get costly or stop | [Live mode and how Sarvam is used](#live-mode-and-how-sarvam-is-used): Sarvam is isolated behind adapters in `src/speech`, Live speech is capped on the server, and the guided demo runs with no provider at all; [NOTICE](NOTICE) lists the libraries and licences |
| Launch plan | The pitch deck (maintainer to add) |
| The running app | [Run it in about a minute](#run-it-in-about-a-minute) |
| Own code | [docs/SUBMISSION-CHECKLIST.md](docs/SUBMISSION-CHECKLIST.md) (line counts and the command) |
| Demo video | Maintainer to add |
| Deck | Maintainer to add |

## Licence and credits

- **Code:** MIT ([LICENSE](LICENSE)). Third-party libraries and fonts (Inter, Noto Sans Devanagari, Noto Sans Tamil; SIL OFL 1.1) are listed in [NOTICE](NOTICE). The asset inventory is in [docs/ASSETS.md](docs/ASSETS.md).
- **Voice recordings:** Selvam's voice notes (`samples/*.m4a`) are the maintainer's own recordings.
- **Sarvam:** Live speech, translation and voice use Sarvam AI (Saaras v4, Mayura v1, Bulbul v4 Flash). This is a functional credit, not an endorsement. Audio generated by Sarvam is not part of the repository and is not covered by its licence.
- **Wispr Flow:** voice-directed development with Wispr Flow.
