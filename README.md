# Greenlight

Greenlight lets a customer hear a repair explained in their own language, ask the mechanic questions, choose individual repairs within a budget, and authorise the exact items, prices and versions, with every decision recorded.

> Status: prototype under construction for the Scaler x Wispr Flow "India Runs on Voice" hackathon. This build (step B0) contains the app skeleton, the keyless start, a microphone check page and a speech-provider smoke test. The repair conversation itself arrives in later steps.

## Run with Docker (no keys needed)

```bash
docker compose up --build
```

Open http://localhost:3000. With no `.env` the main screen loads, Live mode shows **"Speech provider key not set"**, and Sample mode (from step B6) needs no key.

To enable Live mode, copy `.env.example` to `.env`, set `SARVAM_API_KEY` and `GARAGE_PASSCODE`, and run `docker compose up --build` again.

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
- The validated language pair is Tamil mechanic and Hindi customer; other pairs are available but untested.
