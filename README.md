# Greenlight

Greenlight is a two-sided repair conversation for independent two-wheeler garages. The mechanic speaks Tamil or Tanglish; the customer hears the reasons in Hindi, asks questions, chooses repairs within a budget, and authorises the exact items, prices and versions with a deliberate tap. Every step is recorded in a hash-chained, tamper-evident record.

## Quickstart (no keys needed)

**Prerequisite:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or any Docker Engine with Compose v2).

```bash
git clone https://github.com/Athelesh-7G/greenlight.git
cd greenlight
docker compose up --build
```

Open **http://localhost:3000**. Without a `.env` the app starts in **Sample mode** ("Interactive Replay"). Press **Start sample (no key needed)** and pick a scenario.

### What you will see in Sample mode

A split screen: **Selvam's garage workspace** on the left and **Deepak's phone** on the right. Both are the real apps, working on the same case. A step strip guides you, and "Do this step" presses the apps' own buttons. You can also click anything yourself.

A banner says what is going on: *Sample mode: AI results are recorded real outputs; Greenlight's logic runs live here.* Every provider-derived block carries a chip such as "Recorded from Sarvam · Mayura v1". Everything Greenlight works out itself says "Computed by Greenlight".

**60-second tour (scenario S1):**

1. **Selvam records.** The maintainer's own Tamil recording goes through the normal upload path (his answer in step 4 is his own voice too). Check the transcript, accept the three findings (brake urgent, chain, horn can wait) and send.
2. **Deepak hears.** The reasons appear in Hindi on the phone, with prices from the rate card.
3. **Deepak asks** with the recorded Hindi question (a labelled synthetic customer voice). He reviews what was heard before sending.
4. **Selvam answers** in Tamil. The answer is translated, read back into Tamil, and checked by the meaning check before it can be sent. If the check warns, the strip stops and you decide: Selvam compares the Tamil read-back and either rewords or sends anyway (recorded as an override).
5. **Deepak chooses** within ₹700 (brake + chain = ₹570). Only the green **Confirm** tap authorises the work.
6. **Selvam changes the brake price** from ₹450 to ₹480. Deepak must confirm again, giving ₹600 in total.
7. **Receipt**, then **Verify**: the record checks VALID in your browser. "Try tampering" changes one price and the check turns INVALID.

The other scenarios:

- **S2:** battery now, headlight next week; Selvam's answer contains a negation.
- **S3:** tyre now, clutch cable in a month.
- **S4:** an oil leak that is not on the rate card waits under *Needs attention*.
- **GATE:** a real recorded translation that inverted the meaning ("already" instead of "now"), and how the check responds. It is not proof that the check catches every error.

### Recorded vs computed here

| Recorded (real Sarvam outputs, captured once) | Computed here, live |
|---|---|
| Speech-to-text of each clip (Saaras v4) | Transcript correction and repair extraction (unknown phrases go to *Needs attention*) |
| Translations and Tamil back-translations (Mayura v1); for S1-S4 the kept translation was selected from 6 recorded takes (all kept in `samples/recorded/takes.json`; chip: "Selected from 6 recorded takes") | Rate-card prices, budget options and totals (integer paise) |
| Hindi voice (Bulbul v4 Flash), only if its file is present (see below) | Selection, versions, and re-confirmation after a price change |
| | The confirm tap: the only thing that authorises work |
| | The meaning check on every translation |
| | Hash-chained record, Decision Receipt, /verify |

Recorded results are replayed by **exact match** only. If you type text identical to a recorded phrase, it is labelled "Matches a recorded result … not a new translation". New text, or your own microphone recording, shows: *"Translating new text needs a Sarvam key. Use a recorded clip or add a key to run this live."* Everything else stays usable. In Sample mode the server makes no outbound network request (`/api/health` reports the count, which stays at 0).

**The Hindi voice is not bundled.** Sarvam's terms do not allow distributing generated audio on its own, so no Bulbul audio is in this repository ([docs/ASSETS.md](docs/ASSETS.md)). In a fresh clone the phone shows the Hindi text with "Hindi voice from Sarvam plays in Live mode and in the demo video". If your device has a Hindi voice, there is also a clearly labelled on-device button. The maintainer's own Tamil recordings and all recorded transcripts and translations are included.

### Run it live

1. `cp .env.example .env`, then set `SARVAM_API_KEY` and a `GARAGE_PASSCODE`.
2. `docker compose up --build`
3. Open http://localhost:3000/garage, sign in with the passcode, record your findings, send, and open the customer link or QR code it creates. A phone microphone needs HTTPS: `npm run tunnel` (Cloudflare quick tunnel, needs `cloudflared`) prints an `https://…` address.

With a key, the app runs Live (`GL_MODE=auto`). `GL_MODE=sample` forces Sample mode, and `GL_SAMPLE_ENABLED=1` adds `/sample` to a live server. Sample cases always use recorded results; live cases never do.

### Troubleshooting

- **Port 3000 is in use:** `GL_PORT=3001 docker compose up --build`, then open http://localhost:3001. The default mapping stays `3000:3000`.
- **Old build or old data:** `docker compose down -v` removes the container and its data volume; then `docker compose up --build`.
- **"This browser is in a sample"** on /garage: use "Leave the sample" (or "Leave sample" in the sample header). A sample session can open only its own sample case.
- **No microphone on a phone:** it needs HTTPS (see Run it live) and only applies in Live mode.

## Develop

```bash
npm install
npm run dev            # server on :3000, Vite client on :5173
npm run check          # typecheck + tests + secret scan
npm run sample:check   # headless-Chrome Sample-mode check against a running app
npm run usage          # speech usage estimates (CLI only; the app never shows spend)
```

## Limitations

- Single instance only: one container, one Node process (the per-case write queue is in-process).
- Data stays on the Docker volume: case records (append-only, hash-chained JSONL), hashed link tokens and sessions, and a speech-usage log with estimates only (no case data). Cases are deleted after 7 days (`GL_RETENTION_DAYS`), or when the mechanic deletes them. Audio is never stored.
- The tamper-evident record does not prove identity, and someone with full file access could remove the newest lines.
- The Decision Receipt and its downloadable record file are recomputed from that record. Anyone can check a record file at `/verify`; the check runs in the browser. A changed, moved or removed middle entry fails the check. Removing the newest entries cannot be detected without an external reference such as the record code. The receipt is not a bill, a contract or proof of payment. The record file contains the conversation text. Hindi and Tamil receipt text are drafts pending a native-speaker check.
- Speech recognition and machine translation make mistakes. The recorded samples show real ones: a word dropped, "can ride" heard as "hotel", "don't postpone" translated as "don't push", and an answer whose translation said "already" instead of "now".
  - Every transcript is reviewed by its speaker.
  - An answer cannot be sent until the mechanic has checked its translation read back into Tamil.
  - An automatic check flags some meaning changes and blocks sending until he translates again, rewords, or confirms that he checked it. It catches only the patterns it knows; word lists are drafts pending a native-speaker review.
  - Translated text is always labelled. Prices and amounts never come from translation.
  - No accuracy claim is made.
- Rules, not an LLM, turn speech into items. Parts not on the rate card must be mapped or dismissed by the mechanic; free-text custom items are not supported.
- Server-side speech spend caps (`GL_SPEND_DAILY_PAISE`, `GL_SPEND_TOTAL_PAISE`) pause Live speech when reached; the app then says only "Live speech is paused on this server".
- Behind the Cloudflare quick tunnel, live updates use 2-second polling because the tunnel buffers server-sent events.
- The mechanic's language is configured (Tamil), not detected. The customer's language is detected, and other languages are refused.
- The validated language pair is Tamil mechanic and Hindi customer; other pairs are available but untested.

## Notice

Any audio generated by Sarvam AI (Bulbul) is not covered by this repository's licence and is not part of the repository. See [LICENSE](LICENSE) and [docs/ASSETS.md](docs/ASSETS.md).
