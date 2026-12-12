<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="client/public/brand/lockup-horizontal-dark.svg">
    <img src="client/public/brand/lockup-horizontal.svg" alt="Greenlight" width="300">
  </picture>
</p>

<h3 align="center">The voice-first consent layer for Bharat's service jobs.</h3>

<p align="center">The mechanic speaks in his own language. The customer hears it in theirs, asks back by voice, and approves the exact work, price and version with one deliberate tap. Every step is sealed in a record anyone can verify.</p>

<p align="center"><b>Rules decide. AI proposes. Customer confirms.</b></p>

<p align="center">
  <a href="https://www.youtube.com/watch?v=2hbcAjzBP94"><b>▶ Demo video</b></a> ·
  <a href="#run-it"><b>Run it in a minute</b></a> ·
  <a href="#why-it-is-different"><b>Verify a record</b></a> ·
  <a href="#built-by-voice-with-wispr-flow"><b>Built by voice with Wispr Flow</b></a>
</p>

<p align="center"><img src="docs/screens/readme/home.png" alt="Greenlight home page: the headline, the garage and RO service wedges, and a hero showing Selvam's Tamil findings reaching Deepak in Hindi" width="900"></p>

## The problem

Two-wheelers carry India to work, to school and to market: **28,24,79,760** two-wheelers were registered in India as of 4 Dec 2024 (Vahan data, Lok Sabha Unstarred Question 2303). That is a registration count, not the number of vehicles on the road or a market size.

India also speaks many languages: Census 2011 lists **121** languages with 10,000 or more speakers (22 scheduled, 99 non-scheduled). That is a classification, not a list of languages Greenlight supports.

When the mechanic and the rider do not share a language, a repair is agreed through a finding the rider half follows, a price, and a nod. The mechanic knows his reasons; the rider cannot ask about them in his own words; afterwards neither has a clear record of what was approved. That is no one's fault, and it is where misunderstandings and disputes start.

## How it works

Selvam, a Tamil-speaking mechanic, and Deepak, a Hindi-speaking rider, on one real case. All people, cases and prices in the repository are synthetic.

<table>
<tr>
<td width="50%" valign="top">

**1. The mechanic explains.** Selvam speaks Tamil or Tanglish, checks his transcript, decides each finding, and sends the repairs with his own reasons. Prices come from the rate card.

<img src="docs/screens/readme/workspace.png" alt="Selvam's garage workspace in Tamil with English: repair items with his reasons, the machine translation Deepak sees and its Tamil read-back; Deepak's phone on the right">

</td>
<td width="50%" valign="top">

**2. The customer understands and asks.** Deepak reads and hears each reason in Hindi (with English), and asks a question by voice. It reaches Selvam in Tamil.

<p align="center"><img src="docs/screens/readme/phone.png" alt="Deepak's phone in Hindi with English: the brake pad set at ₹450, marked urgent by the mechanic, from the rate card, with Selvam's reason machine-translated" width="300"></p>

</td>
</tr>
<tr>
<td width="50%" valign="top">

**3. The mechanic replies, and Greenlight checks the meaning.** Selvam answers in Tamil. The translation is read back into Tamil and screened before it can go; here it caught "already" where Selvam said "now". Selvam translates again, rewords, or sends anyway, and the override is recorded.

<img src="docs/screens/readme/meaning-check.png" alt="The meaning check flags a recorded translation that says 'already' instead of 'now'; Send stays disabled until Selvam translates again or explicitly overrides">

</td>
<td width="50%" valign="top">

**4. The customer chooses and confirms.** Deepak picks work within his budget and approves the exact items and total with his own tap. The guided demo's coach can point at the button but can never press it.

<img src="docs/screens/readme/confirm.png" alt="Deepak's phone shows the green Confirm ₹570 button; the coach says only Deepak's own tap confirms">

</td>
</tr>
<tr>
<td width="50%" valign="top">

**Sealed.** The confirmation becomes a Decision Receipt with a fingerprint, recomputed from the hash-chained ledger.

<img src="docs/screens/readme/receipt.png" alt="The Decision Receipt on Deepak's phone in Hindi with English: Record sealed, approved by the customer's own confirm tap, fingerprint and a link to /verify">

</td>
<td width="50%" valign="top">

**Verified.** `/verify` re-checks the whole chain in the browser. Change one price in a copy and it turns INVALID.

<img src="docs/screens/readme/verify.png" alt="/verify inside the demo: VALID, all 15 entries linked and unchanged, with a tampering demo button">

</td>
</tr>
</table>

If a price changes after the approval, that approval no longer counts and the customer confirms the new version with a new tap (scene S1 shows it end to end).

## Why it is different

- **Consent is enforced in code, not in a prompt.** Only a customer confirm tap on the active selection creates an approval. Speech, translation, the coach and the mechanic cannot. These are invariants GL-1..GL-18 in a pure TypeScript engine, tested with property tests over random event sequences.
- **A changed price voids the approval.** Any change to an item's price, quantity, key or reason voids its approval and marks pending selections out of date (GL-3, GL-4). The receipt shows the earlier confirmation and the change.
- **Money never comes from AI.** Prices are integer paise from the rate card or an explicit mechanic override; amounts reach the customer only through templates and number-to-words, never through translation (GL-6, GL-9).
- **The record is verifiable by anyone.** The ledger is append-only and SHA-256 hash-chained. `/verify` recomputes it in the browser and sends nothing anywhere; a changed, moved, added or removed entry fails. After the tap the phone shows an 8-hex confirmation code for comparing by eye and a QR carrying the full 64-hex hash. Optional Ed25519-signed heads (`GL_SIGNING_KEY_FILE`) prove which server produced a head.
- **Voice-first, tap-only approval.** Both sides speak; every transcript is shown to its speaker before use; every answer goes through a meaning check before it is sent. With `GL_VOICE=1` the mechanic can run the workspace hands-free with spoken commands in Tamil, Hindi or English, while sending, approving and pricing stay tap-only by policy in the server.

The published workflows we found describe mechanic-side voice and written or tap-based customer approval; we did not find a two-sided spoken-language exchange described.

## Where it works

| Service | Status | What runs |
|---|---|---|
| **Two-wheeler garage** | Working | The full loop above: Selvam (Tamil, or Hindi per case) and Deepak. A 35-item rate card. Guided demo scenes S1-S4 and the meaning-check scene |
| **RO / water-purifier service** | Working, on the same engine | Murugan, a Tamil-speaking technician, and Priya. She asks whether the filter can wait, keeps within ₹2,200, confirms ₹2,099, and confirms ₹2,199 after a membrane price change (Guided demo scene R1). It needed no engine change: an `ro-` case prefix, a 15-item rate card and a word pack (DEC-201, DEC-230) |
| Electrician | Next | Planned on the same engine |
| Plumber | Next | Planned on the same engine |

**Who it serves.** The mechanic explains in his own language and answers without switching. The rider understands, asks, and approves exactly what he agreed to. The garage owner gets a tamper-evident record of what was explained, asked and approved. **Business model:** the garage owner pays, the mechanic operates it, and the rider uses it free. **Launch plan:** about 8 garages and about 100 riders.

## Languages

| Mechanic or technician | Customer | Notes |
|---|---|---|
| Tamil or Tanglish (default) | Hindi, with English | The tested pair: recorded Sarvam evaluations, the Guided demo and one full Live run |
| Tamil | English, or Telugu (`GL_TELUGU`) | Telugu item names and fixed wording come from tables reviewed by a native Telugu speaker; a review gate in code keeps Telugu off unless every entry is reviewed (DEC-367) |
| **Hindi** (chosen per case, Live mode, garage) | English or Telugu | New: Hindi speech, findings, voice commands and meaning check (DEC-386); the workspace offers हिंदी + English, हिंदी or English (DEC-387) |

<p align="center"><img src="docs/screens/readme/hindi-mechanic.png" alt="A Hindi-speaking mechanic's case: the workspace in हिंदी + English, the Hindi transcript, a finding to decide, Hindi rate-card names and the customer name दीपक" width="900"></p>

Tamil strings are reviewed by a native Tamil speaker (the maintainer), Hindi and Telugu strings by native speakers ([TAMIL-REVIEW](docs/TAMIL-REVIEW.md), [HINDI-REVIEW](docs/HINDI-REVIEW.md), `docs/reviews/`). Next: more Indian languages, one at a time, each reviewed by native speakers.

## Architecture

```mermaid
flowchart LR
  M["Mechanic workspace<br/>Tamil or Hindi, with English"] -- "speech, taps" --> API
  C["Customer phone<br/>Hindi, English or Telugu"] -- "questions, the confirm tap" --> API
  subgraph Server["One Node process"]
    API["Express 5 routes<br/>Zod at every boundary"] --> Q["Per-case single-writer queue"]
    Q --> E["Consent engine<br/>pure TypeScript, GL-1..GL-18"]
    E --> L["Ledger<br/>append-only JSONL, SHA-256 chain"]
    API --> G["Meaning gate, spend guard,<br/>hashed tokens"]
    API --> SP["Speech adapters"]
  end
  SP -- "Live mode" --> SV["Sarvam: Saaras v4, Mayura v1,<br/>Sarvam-Translate, Bulbul v4-flash"]
  SP -- "Guided demo" --> RP["Recorded outputs,<br/>replayed by exact match"]
  L --> R["Decision Receipt"] --> V["/verify<br/>recomputed in the browser"]
```

## Stack

| Layer | What it uses |
|---|---|
| Client | React 19, Vite 8, TypeScript; self-hosted Inter, Noto Sans Devanagari and Noto Sans Tamil; light and dark themes; a guided walkthrough with a coach |
| Server | Node 24, Express 5, Zod 4; one process with a per-case single-writer queue; confirm is appended and `fsync`ed before success is reported |
| Engine | Pure TypeScript decision rules, no I/O, injected clock and ids; frozen except three additive changes (DEC-202, DEC-300/301, DEC-386) |
| Record | Append-only JSONL per case, SHA-256 hash chain, optional Ed25519-signed heads, Decision Receipt, in-browser verifier |
| Speech models | Sarvam Saaras v4 (speech to text), Mayura v1 (translation), Sarvam-Translate (Telugu and an optional same-vendor cross-check), Bulbul v4-flash (voice), called over REST |
| Voice commands | `GL_VOICE=1`: on-device speech detection (Silero VAD on onnxruntime-web), a deterministic grammar, an action queue with undo |
| Security | Tokens stored as hashes; customer links exchanged for HttpOnly cookies; a rate-limited garage passcode; a Content Security Policy; keys from the environment only; server-side spend caps |
| Testing | Vitest, fast-check, Testing Library, supertest, axe-core; headless-Chrome walkthroughs with real clicks |
| What runs where | Browser: the UI, `/verify` and the speech detector. Server: the engine, ledger, receipt and meaning gate. Sarvam: Live speech only. Docker: one `node:24-alpine` container on port 3000 |

## Built by voice with Wispr Flow

Greenlight was engineered by voice. The maintainer directed the whole build by dictating with Wispr Flow: the product decisions, the specification and its invariants, each build instruction, the reviews of what came back, and the fixes. Spoken intent became precise instructions for an AI coding agent; the project's tests and audits decided whether each step was done; and the next correction was dictated again. The product's own principle shaped the build: rules decide, AI proposes, a person confirms.

| **54,999** | **159** | **10,164** | **103** |
|:---:|:---:|:---:|:---:|
| words dictated | words per minute (shown as top 0.1%) | fixes made by Flow (7,709 words corrected, 2,455 dictionary fixes) | AI prompts, 94% of desktop usage |

Flow's voice profile for the maintainer: **"Implementation Navigator"**. These are account-wide desktop totals from the maintainer's Wispr Flow Insights page, captured 12 Dec 2026.

<table>
<tr>
<td width="50%"><img src="docs/screens/wispr-flow-insights.png" alt="Wispr Flow Insights, Your usage: 159 words per minute (top 0.1%), 10,164 fixes made by Flow, 54,999 total words dictated, 103 AI prompts at 94% of desktop usage"></td>
<td width="50%"><img src="docs/screens/wispr-flow-voice-profile.png" alt="Wispr Flow Insights, Your voice: the voice profile Implementation Navigator"></td>
</tr>
</table>

Wispr Flow is how Greenlight was built; the product's own speech runs on Sarvam. More in [docs/BUILT-WITH-VOICE.md](docs/BUILT-WITH-VOICE.md).

## Run it

You need Docker with Compose v2 (for example Docker Desktop). No key, no `.env`, no passcode, no account and no external service.

```bash
git clone https://github.com/Athelesh-7G/greenlight.git
cd greenlight
docker compose up --build
```

Open **http://localhost:3000**, click **Go to the guided demo**, choose a scenario, and the Guided demo starts: Selvam's workspace and Deepak's phone side by side, with a coach that points at the next real control. Only Deepak's own tap on the green Confirm button approves; the coach cannot press it.

**Guided demo and Live mode.** The Guided demo runs Greenlight's real logic with no key: the speech results were recorded once from Sarvam and are replayed by exact match, so it makes no outbound request. Live mode uses the same interface with real Sarvam calls when you supply your own key.

Port 3000 busy? `GL_PORT=3001 docker compose up --build`, then open http://localhost:3001. For a faster download, `git clone --depth 1 …`.

<details>
<summary><b>Environment variables</b> (all optional; the defaults run the keyless Guided demo)</summary>

All optional; the defaults run the keyless Guided demo. [.env.example](.env.example) lists them with empty secrets.

| Variable | Required | Default | Purpose | Secret |
|---|---|---|---|---|
| `SARVAM_API_KEY` | Live only | empty | Your Sarvam API key. Empty = Guided demo | Yes |
| `GARAGE_PASSCODE` | Live only | empty | A passcode you choose for the garage screen (any non-empty value; 6+ characters recommended; known example values are ignored). With a key and no passcode the garage stays locked | Yes |
| `GL_MODE` | No | `auto` | `auto` (key = Live, no key = Guided demo), `live` or `sample` | No |
| `GL_PORT` | No | `3000` | Host port in `docker-compose.yml` (the container listens on 3000) | No |
| `GL_TRUST_PROXY` | No | `loopback,linklocal,uniquelocal` | Which proxies may set `X-Forwarded-*` (Express "trust proxy" syntax); set it for your host | No |
| `GL_LIVE_DEMO_URL` | No | empty | An https URL of a Live deployment you run yourself; when set, the home page links to it | No |
| `GL_SAMPLE_ENABLED` | No | empty | `1` adds the Guided demo to a Live server (the Live garage screen then links to it, opened in a new tab on this computer's other local address so the Live session stays signed in) | No |
| `GL_PUBLIC_URL` | No | empty | Live: the base of Deepak's link, e.g. your https tunnel address. https only (plain http only for localhost or a private LAN address); no credentials, path, `?` or `#`; the host must be a real host name (letters, digits, hyphens and dots) or an IP address, so two variables joined by a lost space are refused; invalid values are ignored and the garage screen says so. At start the server prints the address customer links will use, or the rejected value and why. Empty = the address the laptop used. The garage screen shows whether that address suits a phone (localhost: no; private LAN: same Wi-Fi or hotspot only, and no microphone over http; https tunnel: yes) | No |
| `GL_LIVE_CLIP` | No | empty | Live: `1` adds "Send the recorded clip": the maintainer's committed Tamil recording through the real speech-to-text path (a paid call), labelled "Recorded clip" on screen and in the record's provenance; reviewed like any recording, never submitted by itself | No |
| `GL_SAMPLE_AUDIO` | No | `auto` | `auto` plays recorded audio when its file exists locally; `off` never does | No |
| `GL_SPEND_DAILY_PAISE` | No | `20000` | Server-side daily cap on estimated Live speech spend (paise) | No |
| `GL_SPEND_TOTAL_PAISE` | No | `100000` | Server-side total cap (paise) | No |
| `GL_RETENTION_DAYS` | No | `7` | Cases older than this are deleted | No |
| `GL_LINK_TTL_HOURS` | No | `8` | How long a customer link works | No |
| `GL_DESIGN` | No | empty | `1` serves the `/design` component gallery (used by the design audits) | No |
| `GL_GLOSS` | No | `on` | English glosses under Hindi/Tamil free text in Live mode | No |
| `GL_MAX_SAMPLE_CASES` | No | `200` | Most guided-demo cases kept at once (oldest removed first; live cases untouched) | No |
| `GL_VOICE` | No | empty (off) | `1` turns on voice commands (continuous listening, DEC-305) and adds `'wasm-unsafe-eval'` to the CSP's `script-src` for the on-device speech detector | No |
| `GL_DOMAIN_RO` | No | empty (off) | `1` offers the RO / water-purifier service for new Live cases (the Guided demo's RO scene does not need it) | No |
| `GL_TELUGU` | No | empty (off) | `1` offers Telugu as a customer language in Live mode, only when every Telugu table entry is reviewed (the review gate, DEC-367) | No |
| `GL_SECOND_TRANSLATOR` | No | empty (off) | `1` adds the warn-only Sarvam-Translate cross-check of Hindi anchors (same vendor; DEC-334..DEC-340) | No |
| `GL_SIGNING_KEY_FILE` | No | empty (off) | Path of an Ed25519 key (PKCS8 PEM) outside `DATA_DIR`; when set, every ledger head is signed (DEC-320). Generated at boot if the file is missing | Yes (the key file) |
| `GL_VOICE_DEBUG` | Never on a stage or hosted server | empty | Development only: a "Type a command" box whose typed commands are recorded as speech-sourced (DEC-307) | No |
| `PORT`, `HOST`, `DATA_DIR`, `CLIENT_DIST`, `GL_SAMPLES_DIR` | No | `3000`, `0.0.0.0`, `data`, `client/dist`, `samples` | Set by the Dockerfile or the repository layout; change only outside Docker | No |

</details>

### Using your own Sarvam key (Live mode)

> 1. `cp .env.example .env`, then set `SARVAM_API_KEY` and a `GARAGE_PASSCODE` of your choice. Passcode rules (from `server/config.ts` and the login route): any characters, up to 200, surrounding spaces trimmed, not one of the `.env.example` placeholders; 6+ characters recommended. With a key and no passcode the garage stays locked. A wrong passcode gets "That passcode is not right."; the value is never logged or echoed, and attempts are rate-limited.
> 2. Your Sarvam account needs access to **Saaras v4** (speech-to-text), **Mayura** (translation) and **Bulbul v4-flash** (text-to-speech), and some credits.
> 3. `docker compose up --build`. With `GL_MODE=auto` a key means Live; without one you get the Guided demo. Add `GL_SAMPLE_ENABLED=1` to keep the Guided demo available on the Live server too.
> 4. Open http://localhost:3000/garage and sign in with your passcode. A microphone works on `http://localhost` on a computer; **a phone needs HTTPS**: `brew install cloudflared`, then `npm run tunnel` (or `cloudflared tunnel --no-autoupdate --url http://localhost:3000`), open the printed `https://…/garage`, and create the customer link there (or set `GL_PUBLIC_URL` to the tunnel address). For a staged run, `scripts/stage-start.sh https://…` starts the server with the stage flags after refusing unsafe setups, and `npm run stage:check` runs its checks (DEC-380). Before going on stage, `npm run preflight -- --tunnel https://…` checks the server, key and passcode (yes/no only), link address, spend headroom, disk, Docker and the tunnel, with no paid calls.
> 5. Cost: the measured runs in [docs/LIVE-EVIDENCE.md](docs/LIVE-EVIDENCE.md) used about 16 provider calls and an estimated ₹2.17 for one full run, and 51 calls (₹6.24) across four runs. Greenlight's own spend caps (`GL_SPEND_*`) and the meaning gate apply whichever key you use.
>
> If Live shows a provider error ("The speech provider rejected the API key", no credits, a model not enabled), remove the key or set `GL_MODE=sample` to use the Guided demo, which needs no key. A rejected key is not retried and costs nothing; a busy provider is retried at most twice with backoff. `/api/config` and `/diag` show only "key set: yes/no". Translations can differ from run to run; when the meaning gate asks Selvam to review a translation, that is the safety check working.

## Tests

- **1,284 unit and property tests in 118 files** (`npm run check`, with typecheck and a secret scan), including every consent invariant GL-1..GL-18 under random event sequences.
- **Browser walkthroughs with real clicks** through all six Guided demo scenes, S1-S4, the meaning check and the RO scene R1 (`npm run sample:check`: 69 checks), with axe accessibility audits and zero outbound requests.
- **A fresh clone of the pushed commit** is built and run with no `.env` before every release (`scripts/fresh-clone-check.sh`, `scripts/keyless-check.sh`).
- **One real-Sarvam Live run** of the full spoken loop passed 35/35 ([docs/LIVE-EVIDENCE.md](docs/LIVE-EVIDENCE.md)).

Every suite, command and latest result is in [docs/TESTING.md](docs/TESTING.md); every public claim is mapped to its evidence in [docs/CLAIMS.md](docs/CLAIMS.md).

## Scope and limits

- **One container, one Node process.** The per-case write queue is in memory, so one instance per data volume.
- **Speech recognition and translation make mistakes.** Every transcript is reviewed by its speaker, and the meaning check catches the patterns it knows; no accuracy figure is claimed for any model. The recorded samples keep real errors.
- **The record proves integrity, not identity or payment.** It shows that an approval came through the customer's link, not who held the phone; it is not a bill or a contract. Removing the newest entries is detectable against a fingerprint kept from the time. A signed head proves origin only (its `signed_at` is the server's own clock), and the optional cross-check is a second pass from the same vendor, not an independent one.
- **Prices are illustrative and synthetic** ([docs/RATE-CARD.md](docs/RATE-CARD.md): garage 35 items, RO 15 items).
- **The Hindi workspace strings (DEC-387) await native Hindi review** ([docs/HINDI-GARAGE-REVIEW.md](docs/HINDI-GARAGE-REVIEW.md)).

The full list is in [docs/KNOWN-LIMITS.md](docs/KNOWN-LIMITS.md). What a hosted server stores and sends is in [docs/DEPLOY.md](docs/DEPLOY.md#what-a-server-stores-and-sends).

## Repository map

| Path | What it holds |
|---|---|
| `src/engine` | The consent engine: pure decision rules (frozen except three additive changes: the voice-provenance sources, DEC-300/301, the 'te' customer locale, DEC-202, and record_turn's optional mechanic language 'ta' or 'hi', DEC-386) |
| `src/ledger` | Hash chain, case store, replay, verification core |
| `src/speech`, `src/understand` | Sarvam adapters, recorded library, extraction, meaning check |
| `src/render` | Receipt, numbers in words, templates |
| `server` | Express app, routes, sessions, spend guard |
| `client` | The garage workspace, the customer phone, the guided demo, `/verify`, `/diag` |
| `samples` | The maintainer's own voice recordings, scenarios, recorded Sarvam text outputs |
| `scripts` | Checks, audits and recording tools |
| `docs` | Claims, known limits, testing, live evidence, design, decisions, screenshots |

## Where to look

| The hackathon asks for | Where |
|---|---|
| The problem | [The problem](#the-problem) |
| Users, and how many | [Where it works](#where-it-works), [The problem](#the-problem) (sourced figures), [docs/CLAIMS.md](docs/CLAIMS.md) |
| Dependencies, and what if they get costly or stop | [Stack](#stack) and [Live mode](#using-your-own-sarvam-key-live-mode): Sarvam is isolated behind adapters, Live speech is capped on the server, and the Guided demo runs with no provider at all; [NOTICE](NOTICE) |
| Launch plan | [Where it works](#where-it-works) |
| The running app | [Run it](#run-it) |
| Own code | [docs/SUBMISSION-CHECKLIST.md](docs/SUBMISSION-CHECKLIST.md) |
| Environment variables and keys | [Run it](#run-it) (Environment variables) |

## Licence and credits

- Code: MIT ([LICENSE](LICENSE)). Libraries and fonts (Inter, Noto Sans Devanagari, Noto Sans Tamil; SIL OFL 1.1): [NOTICE](NOTICE). Assets: [docs/ASSETS.md](docs/ASSETS.md).
- Selvam's voice notes (`samples/*.m4a`) are the maintainer's own recordings.
- Live speech, translation and voice use Sarvam AI (Saaras v4, Mayura, Sarvam-Translate, Bulbul v4-flash). This is a functional credit, not an endorsement. Audio generated by Sarvam is not part of the repository.
- Voice-directed development with Wispr Flow.
