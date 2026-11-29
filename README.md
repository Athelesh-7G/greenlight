# Greenlight

Greenlight lets a customer hear a repair explained in their own language, ask the mechanic questions, choose individual repairs within a budget, and authorise the exact items, prices and versions, with every decision recorded.

> Status: prototype for the Scaler x Wispr Flow "India Runs on Voice" hackathon (step B3).
> - The mechanic speaks his findings in Tamil or Tanglish and corrects the transcript. Rules propose items from the rate card; he decides each one.
> - The customer hears the mechanic's reasons in Hindi and asks questions by voice. The mechanic answers in Tamil and checks a back-translation before sending.
> - The customer can say a budget or a choice. Only a tap sets the budget or confirms work.

## Run with Docker (no keys needed)

```bash
docker compose up --build
```

Open http://localhost:3000. With no `.env` the main screen loads, Live mode shows **"Speech provider key not set"**, and Sample mode (from step B6) needs no key.

To enable Live mode, copy `.env.example` to `.env`, set `SARVAM_API_KEY` and `GARAGE_PASSCODE`, and run `docker compose up --build` again.

Garage workspace: http://localhost:3000/garage. With a speech key set, it asks for `GARAGE_PASSCODE`. The mechanic creates a customer link (QR code); the customer opens it on a phone.

Microphone check: http://localhost:3000/diag/mic. The microphone needs HTTPS on a phone, so use `npm run tunnel` (Cloudflare quick tunnel, needs `cloudflared`) and open the printed `https://…/diag/mic` URL.

## Develop

```bash
npm install
npm run dev     # server on :3000, Vite client on :5173
npm run check   # typecheck + tests + secret scan
```

## Limitations

To be completed before submission. Known so far:
- Single instance only: one container, one Node process (the per-case write queue is in-process).
- Data stays on the Docker volume: case records (append-only, hash-chained JSONL), hashed link tokens and sessions, and a speech-usage log with estimates only (no case data). Cases are deleted after 7 days (`GL_RETENTION_DAYS`), or when the mechanic deletes them. Audio is never stored.
- The tamper-evident record does not prove identity, and someone with full file access could remove the newest lines.
- The Decision Receipt and its downloadable record file are recomputed from that record. Anyone can check a record file at `/verify`: the check runs in the browser, and the page includes a synthetic sample record and a tampering demo. A changed, moved or removed middle entry fails the check; removing the newest entries cannot be detected without an external reference such as the record code. The receipt is not a bill, an invoice, a contract or proof of payment. The record file contains the conversation text. Hindi and Tamil receipt text are drafts pending a native-speaker check.
- Speech spend shown in the app is an estimate (2 paise per 10 characters for translation and voice, 49 paise per minute of speech recognition), not a bill.
- Speech recognition and machine translation make mistakes. In our tests a part was misheard, and a translated answer reversed its meaning in some runs but not others (the same input can translate differently). Every transcript is reviewed by its speaker. An answer cannot be sent until the mechanic has checked its translation read back into Tamil; an automatic check flags some meaning changes (for example "already" instead of "now") and blocks sending until he translates again, rewords, or confirms that he checked it. That check catches only the patterns it knows. Translated text is always labelled; prices and amounts never come from translation. Only one mechanic recording has been evaluated so far: no accuracy claim is made.
- Rules, not an LLM, turn speech into items. Parts not on the rate card must be mapped or dismissed by the mechanic; free-text custom items are not supported.
- Behind the Cloudflare quick tunnel, live updates use 2-second polling because the tunnel buffers server-sent events.
- The mechanic's language is configured (Tamil), not detected. The customer's language is detected, and other languages are refused.
- The validated language pair is Tamil mechanic and Hindi customer; other pairs are available but untested.
