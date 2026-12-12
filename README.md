# Greenlight

**The voice-first consent layer for Bharat's service jobs.**

Greenlight is the voice-first consent layer for Bharat's service jobs. Two domains run on one consent engine: the two-wheeler garage (Selvam, a Tamil-speaking mechanic, and Deepak, a Hindi-speaking rider) and RO / water-purifier service (Murugan, a Tamil-speaking technician, and Priya, a Hindi-speaking customer). The technician explains in his own language, the customer understands and asks in hers or his, and only the customer's own confirm tap approves the work. All people, cases and prices in the repository are synthetic.

**Rules decide. AI proposes. Customer confirms.**

[Run it](#run-it-in-about-a-minute) · [How it works](#what-greenlight-does) · [Built by voice with Wispr Flow](#built-by-voice-with-wispr-flow) · [Demo video](https://www.youtube.com/watch?v=2hbcAjzBP94)

## The problem

Two-wheelers carry India to work, to school and to market: **28,24,79,760** two-wheelers were registered in India as of 4 Dec 2024 (Vahan data, Lok Sabha Unstarred Question 2303). That is a registration count, not the number of vehicles on the road or a market size.

India also speaks many languages: Census 2011 lists **121** languages with 10,000 or more speakers (22 scheduled, 99 non-scheduled). That is a classification, not a list of languages Greenlight supports.

When the mechanic and the rider do not share a language, a repair is agreed through a finding the rider half follows, a price, and a nod. The mechanic knows his reasons; the rider cannot ask about them in his own words; afterwards neither has a clear record of what was approved. That is no one's fault, and it is where misunderstandings and disputes start.

## What Greenlight does

1. **The mechanic explains.** Selvam speaks Tamil or Tanglish, checks his transcript and the findings, and sends the repairs with his reasons and rate-card prices.
2. **The customer understands and asks.** Deepak hears the explanation in Hindi (with English), reviews the work and asks questions by voice. His question reaches Selvam in Tamil.
3. **The mechanic replies.** Selvam answers in Tamil. Greenlight reads the translation back into Tamil and checks its meaning before it goes; Deepak gets the reply in Hindi.
4. **The customer chooses and confirms.** Deepak chooses work within a budget and approves the exact items, prices and versions with his own tap. If a price changes later, the old approval no longer counts and he confirms again. The record is sealed and anyone can verify it.

The same four steps run for an RO service visit: Murugan finds a clogged membrane and a dirty spun filter, Priya asks whether the filter can wait, keeps within ₹2,200 and confirms ₹2,099; after Murugan changes the membrane price she confirms ₹2,199 with her own tap (Guided demo scene R1). The second domain needed no engine change: a case-ID prefix (`ro-`), its own rate card (15 items) and a word pack for the extractor (DEC-201, DEC-230).

| The garage workspace and the customer's phone | The tap that approves | The sealed record |
|---|---|---|
| ![Selvam changes a price after the approval; the coach points at the price field](docs/screens/b11-step8-price-light.png) | ![Deepak's own Confirm tap on the phone, highlighted by the guided demo](docs/screens/b11-step7-confirm-light.png) | ![The printed Decision Receipt with its fingerprint](docs/screens/b9-print-customer-hindi-english-p1.png) |

## Who it serves

| Who | What they get |
|---|---|
| The mechanic | Explains findings and reasons in his own language, reviews what he said, and answers questions without switching language. |
| The rider | Understands the work in his language, asks questions by voice, chooses within a budget, and approves exactly what he agreed to, nothing more. |
| The garage owner | A structured, tamper-evident record of what was explained, asked and approved, at which price and version. |

**Business model:** the garage owner pays, the mechanic operates it, and the rider uses it free. **Launch plan:** start with about 8 garages and about 100 riders.

**Languages.** The tested pair is a Tamil/Tanglish mechanic or technician and a Hindi customer, with English as a companion. **Telugu** is a third customer language behind `GL_TELUGU` (off by default): its item names and fixed wording come from tables reviewed by a native Telugu speaker, free text goes through Sarvam-Translate, and a review gate in the code keeps it off unless every table entry is reviewed (DEC-360, DEC-367, DEC-372). *Roadmap:* more Indian languages, one at a time, each reviewed by native speakers.

## Built by voice with Wispr Flow

Voice-directed development with Wispr Flow.

Greenlight was engineered by voice. The maintainer directed the whole build by dictating with Wispr Flow: the product decisions, the specification and its invariants, each build instruction, the reviews of what came back, and the fixes. Spoken intent became precise instructions for an AI coding agent; the project's tests and audits decided whether each step was done; and the next correction was dictated again. The product's own principle shaped the build: rules decide, AI proposes, a person confirms.

<p align="center"><img src="docs/screens/wispr-flow-insights.png" alt="Wispr Flow Insights page showing 17,202 words dictated, 153 words per minute and 2,585 fixes made by Flow" width="720"></p>

<em>My own Wispr Flow Insights page, captured 30 Nov 2026. It shows all of my Flow dictation on desktop (17,202 words in total), not only the prompts for this repository.</em>

<p align="center"><img src="docs/screens/wispr-flow-voice-profile.png" alt="Wispr Flow Insights page, Your voice tab: the voice profile Flow generated from the author's dictation" width="720"></p>

<em>The same Insights page, "Your voice" tab, captured 30 Nov 2026: the voice profile Flow generated from my dictation.</em>

Wispr Flow is a development tool here, not a runtime dependency: the product has no Wispr integration. More in [docs/BUILT-WITH-VOICE.md](docs/BUILT-WITH-VOICE.md).

## Technology

```
 Selvam's garage workspace          Deepak's phone (customer page)
 (React, Tamil / English)           (React, Hindi / English)
            \                         /
             \                       /
              Express server (one Node process)
              |-- consent engine (pure TypeScript; invariants GL-1..GL-18)
              |-- per-case ledger (append-only JSONL, SHA-256 hash chain)
              |-- Decision Receipt  -->  /verify (re-checks the chain in the browser)
              |-- meaning gate, spend guard, sessions (hashed tokens, HttpOnly cookies)
              |-- speech layer: Sarvam REST in Live mode
              '-- replay fixtures: recorded Sarvam outputs for the keyless Guided demo
```

| Sarvam does (Live mode) | Greenlight does itself |
|---|---|
| Saaras v4: speech-to-text for Selvam's Tamil/Tanglish and Deepak's Hindi (and a Telugu customer's, behind `GL_TELUGU`) | The consent engine: items, versions, selections, approvals (invariants GL-1..GL-18, unit and property tests) |
| Mayura: translation between Tamil, Hindi and English | The meaning gate: every answer is read back into Tamil and screened before it can be sent; overrides are recorded |
| Sarvam-Translate: Telugu free text (behind `GL_TELUGU`) and the optional cross-check (`GL_SECOND_TRANSLATOR`) | Item names in Telugu from the reviewed label table, never from translation |
| Bulbul v4-flash: the Hindi voice (and Telugu behind the gate) | Prices and totals from the rate card (integer paise), never from speech or translation |
| | The hash-chained ledger, Ed25519-signed heads (optional), the Decision Receipt and the in-browser verifier; the server-side spend guard |
| | Voice commands (`GL_VOICE=1`): continuous listening, on-device speech detection (Silero VAD), a deterministic grammar for Tamil, Hindi and English commands, an action queue with undo; voice never sends, approves or sets a price |

**Guided demo vs Live mode.** The Guided demo runs Greenlight's real logic with no key: the speech results were recorded once from Sarvam and are replayed by exact match, so it makes no outbound request. Live mode uses the same interface with real Sarvam calls when you supply your own key.

## Run it in about a minute

You need Docker with Compose v2 (for example Docker Desktop). No key, no `.env`, no passcode, no account and no external service.

```bash
git clone https://github.com/Athelesh-7G/greenlight.git
cd greenlight
docker compose up --build
```

Tip: for a faster download use `git clone --depth 1 https://github.com/Athelesh-7G/greenlight.git`.

Open **http://localhost:3000**, click **Explore the demo**, choose a scenario, and the Guided demo starts: Selvam's workspace and Deepak's phone side by side, with a coach that points at the next real control. Only Deepak's own tap on the green Confirm button approves; the coach cannot press it.

Port 3000 busy? `GL_PORT=3001 docker compose up --build`, then open http://localhost:3001.

### Environment variables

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

### Using your own Sarvam key (Live mode)

> 1. `cp .env.example .env`, then set `SARVAM_API_KEY` and a `GARAGE_PASSCODE` of your choice. Passcode rules (from `server/config.ts` and the login route): any characters, up to 200, surrounding spaces trimmed, not one of the `.env.example` placeholders; 6+ characters recommended. With a key and no passcode the garage stays locked. A wrong passcode gets "That passcode is not right."; the value is never logged or echoed, and attempts are rate-limited.
> 2. Your Sarvam account needs access to **Saaras v4** (speech-to-text), **Mayura** (translation) and **Bulbul v4-flash** (text-to-speech), and some credits.
> 3. `docker compose up --build`. With `GL_MODE=auto` a key means Live; without one you get the Guided demo. Add `GL_SAMPLE_ENABLED=1` to keep the Guided demo available on the Live server too.
> 4. Open http://localhost:3000/garage and sign in with your passcode. A microphone works on `http://localhost` on a computer; **a phone needs HTTPS**: `brew install cloudflared`, then `npm run tunnel` (or `cloudflared tunnel --no-autoupdate --url http://localhost:3000`), open the printed `https://…/garage`, and create the customer link there (or set `GL_PUBLIC_URL` to the tunnel address). For a staged run, `scripts/stage-start.sh https://…` starts the server with the stage flags after refusing unsafe setups, and `npm run stage:check` runs its checks (DEC-380). Before going on stage, `npm run preflight -- --tunnel https://…` checks the server, key and passcode (yes/no only), link address, spend headroom, disk, Docker and the tunnel, with no paid calls.
> 5. Cost: the measured runs in [docs/LIVE-EVIDENCE.md](docs/LIVE-EVIDENCE.md) used about 16 provider calls and an estimated ₹2.17 for one full run, and 51 calls (₹6.24) across four runs. Greenlight's own spend caps (`GL_SPEND_*`) and the meaning gate apply whichever key you use.
>
> If Live shows a provider error ("The speech provider rejected the API key", no credits, a model not enabled), remove the key or set `GL_MODE=sample` to use the Guided demo, which needs no key. A rejected key is not retried and costs nothing; a busy provider is retried at most twice with backoff. `/api/config` and `/diag` show only "key set: yes/no". Translations can differ from run to run; when the meaning gate asks Selvam to review a translation, that is the safety check working.

## Proof

- 1,278 unit and property tests (117 files), including every consent invariant (GL-1..GL-18) under random event sequences.
- Browser walkthroughs with real clicks through all six scenarios (S1-S4, GATE and the RO scene R1; `npm run sample:check`: 69/69), in light and dark, at laptop and phone sizes, with accessibility checks (axe) and zero outbound requests in the keyless demo.
- A fresh clone of the pushed commit is built and run with no `.env` before every release.
- One real-Sarvam Live run of the full spoken loop passed 35/35 ([docs/LIVE-EVIDENCE.md](docs/LIVE-EVIDENCE.md)).
- The full list of suites, commands and latest results is in [docs/TESTING.md](docs/TESTING.md).

## What the record proves, and what it does not

The Decision Receipt is recomputed from the ledger and shows a fingerprint; `/verify` re-checks the whole chain in the browser of an uploaded record, and nothing is sent to any server. It proves that no entry was changed, removed from the middle, added or moved. After the confirm tap the customer's phone shows an 8-hex confirmation code, a human-comparison convenience only (32 bits, which can be ground by brute force), and a QR that carries the full 64-hex hash, the strong check. With `GL_SIGNING_KEY_FILE` set, every ledger head is signed with Ed25519: a signature proves which server produced the head (origin), and its `signed_at` is that server's own clock, not independent proof of time (DEC-320, DEC-322). It does not prove who held the phone, that anything was paid, or that a repair was needed, and removing the newest entries is detectable only against the fingerprint given at the time. The receipt is a tamper-evident record of what was approved, not a bill or a contract.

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

## Scope and limits

Greenlight runs as one container and one Node process. Speech recognition and machine translation make mistakes, and the recorded samples keep real ones. Tamil strings reviewed by a native Tamil speaker (the maintainer); Hindi strings reviewed by a native Hindi speaker; Telugu strings reviewed by a native Telugu speaker ([docs/TAMIL-REVIEW.md](docs/TAMIL-REVIEW.md), [docs/HINDI-REVIEW.md](docs/HINDI-REVIEW.md), `docs/reviews/`). The full list is in [docs/KNOWN-LIMITS.md](docs/KNOWN-LIMITS.md); every public claim is mapped to its evidence in [docs/CLAIMS.md](docs/CLAIMS.md). The rate cards (garage 35 items, RO 15 items; illustrative synthetic prices) are described in [docs/RATE-CARD.md](docs/RATE-CARD.md). What a hosted server stores and sends is in [docs/DEPLOY.md](docs/DEPLOY.md#what-a-server-stores-and-sends).

## Where to look

| The hackathon asks for | Where |
|---|---|
| The problem | [The problem](#the-problem) |
| Users, and how many | [Who it serves](#who-it-serves), [The problem](#the-problem) (sourced figures), [docs/CLAIMS.md](docs/CLAIMS.md) |
| Dependencies, and what if they get costly or stop | [Technology](#technology) and [Live mode](#using-your-own-sarvam-key-live-mode): Sarvam is isolated behind adapters, Live speech is capped on the server, and the Guided demo runs with no provider at all; [NOTICE](NOTICE) |
| Launch plan | [Who it serves](#who-it-serves) (pilot target) |
| The running app | [Run it in about a minute](#run-it-in-about-a-minute) |
| Own code | [docs/SUBMISSION-CHECKLIST.md](docs/SUBMISSION-CHECKLIST.md) |
| Environment variables and keys | [Environment variables](#environment-variables) |

## Licence and credits

- Code: MIT ([LICENSE](LICENSE)). Libraries and fonts (Inter, Noto Sans Devanagari, Noto Sans Tamil; SIL OFL 1.1): [NOTICE](NOTICE). Assets: [docs/ASSETS.md](docs/ASSETS.md).
- Selvam's voice notes (`samples/*.m4a`) are the maintainer's own recordings.
- Live speech, translation and voice use Sarvam AI (Saaras v4, Mayura, Bulbul v4-flash). This is a functional credit, not an endorsement. Audio generated by Sarvam is not part of the repository.
- Voice-directed development with Wispr Flow.
