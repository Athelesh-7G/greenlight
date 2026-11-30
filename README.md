# Greenlight

**India runs on two wheels. Repair conversations need to work both ways.**

Greenlight is a two-sided repair conversation for independent two-wheeler garages. The mechanic explains his findings and reasons in his own language (Tamil or Tanglish). The rider hears them in Hindi, asks questions by voice, chooses work within a budget and approves the exact items, prices and versions with his own confirm tap. The garage keeps a structured, tamper-evident record of what was discussed and approved.

## Run it in 60 seconds

No keys, no `.env`, no passcode and no account are needed. You only need Docker with Compose v2 (for example [Docker Desktop](https://www.docker.com/products/docker-desktop/)).

```bash
git clone https://github.com/Athelesh-7G/greenlight.git
cd greenlight
docker compose up --build
```

Open **http://localhost:3000**, press **Explore the demo** and choose a scenario. The first build downloads the npm dependencies; later starts reuse the image.

Port 3000 already in use? Run `GL_PORT=3001 docker compose up --build` and open http://localhost:3001. The container port stays 3000.

## What you will see

The guided demo puts two real apps side by side, working on one case:
- **Selvam's garage workspace** on the left;
- **Deepak's phone** on the right.

A coach bar walks through nine steps:
1. Selvam's voice note
2. Check and decide each finding
3. Send to Deepak
4. Deepak hears and asks
5. Selvam answers
6. Budget and choices
7. Deepak confirms
8. The record
9. Verify the record

**Show me** highlights the control for the current step. **Do this step for me** presses only whitelisted controls (feed a recorded voice note or line, open the receipt, open /verify, tamper with a copy). It never confirms, accepts, sends, sets a budget or overrides. **Explore** opens every module so you can click anything yourself.

- **Selvam's voice notes are real recordings of the maintainer's own voice** (committed in `samples/`). They go through the normal upload path, and Selvam reviews the transcript before anything is sent.
- **Deepak's lines are text cards with English beneath.** They are labelled synthetic customer speech, never a real customer recording. The Hindi audio is not in the repository (see [Recorded vs computed](#recorded-vs-computed)). An optional "Hear it in this device's voice" button appears only when your device reports a local Hindi voice.
- **The full voice loop with Hindi audio is shown in the demo video, recorded in Live mode.**
- **"How the demo works"** (top bar) explains what is recorded, what runs live and whose voice is whose. Each block's provenance is one tap away behind its ⓘ.

**Tour of scenario S1 (about 2 minutes):**

1. Selvam's voice note covers three findings: the brake pad set (urgent), the chain set, and the horn (can wait). Check the transcript, decide each finding, then send.
2. Deepak reads the reasons in Hindi (with English). Prices come from the rate card, never from translation.
3. Deepak asks, "Does the brake need changing now? And can the horn wait?" He checks "What I heard" before it goes to Selvam in Tamil.
4. Selvam answers in Tamil. The answer is translated, read back into Tamil, and screened by the meaning check before he can send it.
5. Deepak sets ₹700 as his budget and chooses the brake and the chain (₹570). Only his green **Confirm** tap approves the work. The walkthrough cannot press it.
6. Selvam changes the brake price from ₹450 to ₹480. The earlier approval is voided, and Deepak confirms again (₹600).
7. The receipt says "Record sealed" and shows a fingerprint. /verify checks the record in your browser: VALID. "Try tampering" changes one price in a copy, and the check turns INVALID.

**Other scenarios:**
- **S2:** battery now, headlight later; Selvam's answer contains a negation.
- **S3:** tyre now, clutch cable in a month.
- **S4:** an oil leak that is not on the rate card waits under "Needs attention".
- **GATE:** a real recorded translation that inverted the meaning, and how the meaning check responds. It does not show that the check catches every error.

### Recorded vs computed

| Recorded once (real Sarvam outputs, replayed by exact match) | Computed live in this app |
|---|---|
| Speech-to-text of each voice note (Saaras v4) | Transcript review, and rule-based repair extraction (unknown phrases go to "Needs attention") |
| Translations and Tamil read-backs (Mayura v1). For S1–S4 the kept translation was selected from 6 recorded candidates; all are kept in `samples/recorded/takes.json` | Rate-card prices, budget options and totals (integer paise) |
| English glosses of the conversation (Mayura v1, display only) | Selections, versions, and re-confirmation after any change |
| Hindi speech (Bulbul v4 Flash): only if its file is present locally; not in the repository | The confirm tap: the only thing that approves work |
| | The meaning check on every translation |
| | The hash-chained record, the receipt and /verify |

New text or your own microphone recording cannot be translated without a key. The app says so and keeps everything else usable. In the keyless demo the server makes **no outbound network request**; `/api/health` and `/diag` report the count, and it stays 0.

The Hindi voice is not bundled because Sarvam's terms do not allow distributing generated audio on its own ([docs/ASSETS.md](docs/ASSETS.md)). The maintainer's own Tamil recordings, and every recorded transcript and translation, are included.

## Optional: live speech with your own Sarvam key

This part is optional and needs nothing from the maintainer.

1. `cp .env.example .env`, then set `SARVAM_API_KEY` (your own key from https://dashboard.sarvam.ai) and a `GARAGE_PASSCODE` of your choice (6+ characters).
2. `docker compose up --build`.
3. Open http://localhost:3000/garage, sign in with your passcode, record or type findings and send. Then open the customer link or scan the QR code.
   - A phone microphone needs HTTPS. `npm run tunnel` (needs `cloudflared`) prints an `https://…` address.

With a key the app runs Live (`GL_MODE=auto`); `GL_MODE=sample` forces the keyless demo. Live calls are capped on the server by `GL_SPEND_DAILY_PAISE` and `GL_SPEND_TOTAL_PAISE`; spend is never shown in the app (`npm run usage` prints estimates).

## How it works

- **Engine** (`src/engine`): pure functions with injected time and ids. It decides every state change: items, versions, selections and approvals. Rules decide; AI proposes; only the customer confirms.
- **Ledger** (`src/ledger`): one append-only JSONL file per case. Each entry is chained to the previous one by SHA-256. Every write runs in a per-case single-writer queue, and a confirm is `fsync`ed before success is reported. Cases rebuild from the ledger on boot; a corrupted ledger puts the case in read-only recovery.
- **Sessions** (`server/sessions.ts`, `server/tokens.ts`): customer links are exchanged for an HttpOnly cookie. Tokens are stored as hashes only, and token-bearing paths are never logged.
- **Speech pipeline** (`src/speech`, `src/understand`):
  - Saaras speech-to-text, reviewed by the speaker.
  - Rules turn the reviewed text into rate-card items. Each item keeps the source phrase it came from.
  - Mayura translation; prices and quantities go into the customer's text through templates, never through translation.
  - Bulbul speech for read-backs.
- **Meaning gate** (`src/understand/answer-meaning.ts`): every Tamil→Hindi answer is read back into Tamil and screened for known meaning changes before Selvam can send it. On a warning he translates again, rewords, or sends anyway; an override is recorded.
- **Receipt and /verify** (`src/render/receipt.ts`, `client/src/verify`): recomputed from the ledger. `/verify` re-checks the chain in the browser and compares an optional receipt fingerprint (`/verify?code=`).

### Consent rules, in plain words

- Only the customer's own confirm tap on the current selection approves work. No voice reply, AI output, walkthrough button or mechanic action can approve.
- Any change to an item's price, quantity, key or reason voids its approval, and the customer must confirm again.
- Money is whole paise from the rate card or an explicit mechanic override, never from speech or translation.
- A provider failure never moves anything towards approval.

## Checks

```bash
npm install
npm run check          # typecheck + unit and property tests + secret scan
npm run trace          # seed scenario through the real store, chain check and tamper demo
bash scripts/keyless-check.sh                 # fresh clone of HEAD, docker compose with no .env, health, pages, sample record
npm run sample:check http://localhost:3000    # headless-Chrome guided demo, real confirm taps, 0 outbound requests
node scripts/b9-audit.ts http://localhost:3000  # routes x themes x viewports: axe, overflow, targets, bilingual invariant, theme
```

The browser checks drive headless Google Chrome (set `CHROME_BIN` if it is not in the default macOS location). The full command list is in [CLAUDE.md](CLAUDE.md) (section 5), and the manual test script is in [docs/TEST-SCRIPT.md](docs/TEST-SCRIPT.md).

## Repository map

| Path | What it holds |
|---|---|
| `src/engine` | Pure decision rules: items, versions, selections, approvals |
| `src/ledger` | Hash chain, case store, replay, verification core |
| `src/speech`, `src/understand` | Sarvam adapters, recorded library, extraction, meaning check |
| `src/render` | Receipt, numbers in words, templates |
| `server` | Express app, routes, sessions, spend caps, the guided-demo server side |
| `client` | React apps: home, garage workspace, customer phone, guided demo, /verify, /diag |
| `samples` | Maintainer's own voice recordings, scenarios, recorded Sarvam text outputs |
| `scripts` | Checks, audits, recording and evaluation tools |
| `docs` | Plan, decisions, claims, known limits, assets, screenshots |

## Language scope

Tested today: Tamil/Tanglish mechanic and Hindi customer, with English as a companion. *Roadmap:* designed to extend to more Indian languages, one pair at a time, as each is tested and reviewed by native speakers. The Hindi and Tamil interface text has not yet had a native-speaker review ([docs/HINDI-REVIEW.md](docs/HINDI-REVIEW.md), [docs/TAMIL-REVIEW.md](docs/TAMIL-REVIEW.md)).

## Limits

Greenlight runs as one container and one Node process. The receipt is a tamper-evident record of what was approved, not a bill or a contract. Speech recognition and machine translation make mistakes, and the recorded samples keep real ones. Removing the newest record entries cannot be detected without the fingerprint given at the time. The full list is in [docs/KNOWN-LIMITS.md](docs/KNOWN-LIMITS.md), and every public claim is mapped to its evidence in [docs/CLAIMS.md](docs/CLAIMS.md).

## Licence, notices and credits

- Code: MIT ([LICENSE](LICENSE)). Fonts and other third-party material: [NOTICE](NOTICE) and [docs/ASSETS.md](docs/ASSETS.md).
- Audio generated by Sarvam AI (Bulbul) is not covered by this licence and is not part of the repository.
- Speech, translation and voice in Live mode: Sarvam AI (Saaras v4, Mayura v1, Bulbul v4 Flash).
- Voice-directed development with Wispr Flow. (This is the maintainer's statement about his own working process; the product has no Wispr integration.)
