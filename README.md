# Greenlight

Greenlight lets a customer hear a repair explained in their own language, ask the mechanic questions, choose individual repairs within a budget, and authorise the exact items, prices and versions, with every decision recorded.

> Status: prototype under construction for the Scaler x Wispr Flow "India Runs on Voice" hackathon. This build (step B2) has the consent engine and two connected screens: the mechanic's workspace and the customer's phone. The mechanic adds items from a rate card and sends them; the customer sees them in Hindi, sets a budget, chooses, hears a spoken read-back, and confirms with a tap. The mechanic's speech input and the question-and-answer exchange arrive in the next steps.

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
- Speech spend shown in the app is an estimate (2 paise per 10 characters for the read-back voice), not a bill.
- The validated language pair is Tamil mechanic and Hindi customer; other pairs are available but untested.
