# Deploying Greenlight on a free host

Two ready-made targets. Both run the same Docker image as `docker compose up`, as exactly one instance.

- **Target R: Render, free web service.** Guided demo only. No speech key, no audio leaves your machine, data resets.
- **Target F: Fly.io.** Persistent data, Live-capable (with your own speech key).

Anything marked **[UNVERIFIED]** could not be confirmed from the provider's own pages when this guide was written
(10 Dec 2026). Check it on the provider's site before you rely on it.

## Which to pick

| | Target R: Render free | Target F: Fly.io |
|---|---|---|
| What visitors can do | Guided demo (recorded results replayed). The Live garage is locked by your passcode and has no speech | Guided demo, plus Live with your passcode and your speech key |
| Audio and transcripts | None leave your machine: there is no speech key on this target | Live audio and transcripts pass through Fly (Singapore) and the speech provider |
| Data | Lost on every restart, redeploy or spin-down (no disk on the free plan) | Kept on a 1 GB volume at `/data` |
| Idle behaviour | Spins down after 15 minutes without traffic; the next visit waits about 1 minute **[UNVERIFIED]** | Always on (`auto_stop_machines = "off"`, one Machine kept running) |
| Card | Not required for a free web service **[UNVERIFIED]** | $1 one-time credit without a card (expires after 7 days); the $5 monthly free usage needs a card (see below) |
| Cost | $0 **[UNVERIFIED]** | $0 while monthly usage stays under $5, then billed (see below) |
| Config file | `render.yaml` (builds `Dockerfile`) | `fly.toml` (builds `Dockerfile.fly`) |

## Environment variables

Never put a secret in `render.yaml`, `fly.toml`, a commit or a chat. Enter secrets only in the Render dashboard or
with `fly secrets set`.

| Name | Secret? | Target R (Render) | Target F (Fly) | Meaning |
|---|---|---|---|---|
| `GARAGE_PASSCODE` | yes | **required**, dashboard (`sync: false`) | **required**, `fly secrets set` | Passcode for the Live garage. Without it the Live garage is open to anyone |
| `SARVAM_API_KEY` | yes | **never set** | optional, `fly secrets set` | Speech key. Set only if you want Live speech |
| `GL_SAMPLE_ENABLED` | no | `1` (in `render.yaml`) | `1` (in `fly.toml`) | Keeps the Guided demo available when a key turns Live on |
| `DATA_DIR` | no | `/tmp/greenlight-data` (temporary) | `/data` (the volume) | Where cases, sessions and spend records are stored |
| `PORT` | no | `3000` | `3000` (`internal_port = 3000`) | Port the server listens on inside the container |
| `GL_TRUST_PROXY` | no | leave unset (default) | leave unset (default) | See [Behind the host's proxy](#behind-the-hosts-proxy-gl_trust_proxy) |
| `GL_PUBLIC_URL` | no | optional | optional, e.g. `https://<app>.fly.dev` | Base address for customer links |
| `GL_SPEND_DAILY_PAISE`, `GL_SPEND_TOTAL_PAISE` | no | not needed (no key) | optional; consider a lower daily cap on a public host | Speech spend caps (defaults 20000 and 100000 paise) |
| `GL_GARAGE_OPEN` | no | optional, `1` for an open hosted demo | optional | `1` = the garage needs no passcode (DEC-404). Refused at start unless `GL_SPEND_DAILY_PAISE` and `GL_SPEND_TOTAL_PAISE` are both set above 0; the start log then says `garage open, spend caps X/Y paise` |
| `GL_RETENTION_DAYS` | no | optional (default 7) | optional (default 7) | Days a case is kept |
| `GL_SIGNING_KEY_FILE` | the key file is | optional | optional, a path outside `/data` | Ed25519 key for signed heads (DEC-320). A path inside `DATA_DIR` disables signing |
| `GL_VOICE` | no | optional | optional | `1` turns on voice commands and adds `'wasm-unsafe-eval'` to the CSP (see [Content Security Policy](#content-security-policy-and-voice)) |
| `GL_VOICE_DEBUG` | no | **never set** | **never set** | Development only: typed debug commands are recorded as speech-sourced (DEC-307) |

## What a server stores and sends

This applies to every target, including `docker compose up` on your own machine.

**Stored, in `DATA_DIR`** (from `server/services.ts`):

| Path | What | Notes |
|---|---|---|
| `cases/` | One append-only JSONL ledger per case, SHA-256 hash-chained | Synthetic demo data only in this repository |
| `heads/` | Signed-head sidecar per case: case, sequence, head hash, key id, `signed_at`, signature | Only when `GL_SIGNING_KEY_FILE` is set; removed with its case |
| `sessions.json`, `tokens.json` | Garage sessions and customer link tokens, stored as hashes only | Never the raw token |
| `usage.jsonl` | Speech-usage estimates for the spend caps | No case data |

Rate cards and their metadata sidecars are read from `config/` in the image; they are not written to `DATA_DIR`. Cases are deleted after `GL_RETENTION_DAYS` (default 7) or when the mechanic deletes them. **Audio is held in memory only** for the speech call and is never written to disk.

**Sent to Sarvam, in Live mode only** (only when `SARVAM_API_KEY` is set): recorded audio for speech-to-text (Saaras), text for translation (Mayura; Sarvam-Translate for Telugu and for the optional cross-check) and text for speech synthesis (Bulbul). Sarvam processes that audio and text on its own servers under its own terms. The Guided demo sends nothing: its results are replayed from the repository, and its server counts 0 outbound requests.

**Spend caps:** `GL_SPEND_DAILY_PAISE` (default 20000) and `GL_SPEND_TOTAL_PAISE` (default 100000) are enforced on the server and survive restarts (`usage.jsonl`). When a cap is reached, Live speech pauses.

**Passcode:** every hosted target needs `GARAGE_PASSCODE`; without it the Live garage is open to anyone (see each target below).

**Open garage for a hosted demo (DEC-404):** to let visitors use the Live garage without a passcode, set `GL_GARAGE_OPEN=1` together with explicit `GL_SPEND_DAILY_PAISE` and `GL_SPEND_TOTAL_PAISE` values above 0 (choose low ones: anyone with the address can make speech calls until a cap is reached). Without both caps the server prints why and does not start. Customer links, their tokens, rate limits and the spend meter work as before. Leave it unset everywhere else.

**Render free:** no persistent disk: `DATA_DIR` is `/tmp/greenlight-data` (`render.yaml`), so every case is lost on restart or redeploy. The free service spins down when idle **[UNVERIFIED: after 15 minutes]** and the next visit waits for it to wake.

**`GL_VOICE_DEBUG` must never be set on a stage or hosted server.** Its typed commands are recorded with source `stt`, exactly like spoken ones, so a record from such a server would show typed text as speech. It is in no deployment file (`render.yaml`, `fly.toml`, `docker-compose.yml`; pinned by `server/compose-env.test.ts`). On the finale MacBook, start the stage with `scripts/stage-start.sh <tunnel URL>`, which refuses to start when it (or GL_SECOND_TRANSLATOR or GL_TELUGU_UNREVIEWED) is set, and confirm with `npm run stage:check -- <tunnel URL>` (docs/TEST-SCRIPT.md section 20).

## Content Security Policy and voice

The server sends a strict Content Security Policy (`script-src 'self'`, `connect-src 'self'`, no inline scripts). With `GL_VOICE=1`, and only then, `script-src` also allows `'wasm-unsafe-eval'`, which permits WebAssembly compilation for the on-device speech detector; JavaScript `eval` stays blocked. With the flag off the policy is byte-identical (`server/security.ts`, DEC-308). The detector's files (the Silero VAD model, 2.3 MB, and the ONNX runtime's WebAssembly, about 15 MB, 3.88 MB gzip) are self-hosted under `/vad/`, never fetched from a CDN, and loaded lazily only when "Start listening" is pressed. Licences: `@ricky0123/vad-web` ISC, `onnxruntime-web` MIT, Silero VAD model MIT.

## Target R: Render (free, Guided demo only)

What you get: a public `https://<name>.onrender.com` address showing the Guided demo. There is no speech key on this
target, so no paid call can be made. The free instance has no disk: every case is lost on restart, redeploy or
spin-down **[UNVERIFIED that spin-down also wipes /tmp; assume it does]**.

1. **Set GARAGE_PASSCODE before the first start. A deploy without it leaves the Live garage open to anyone.**
   Choose a passcode you use nowhere else and keep it in your password manager. Guided demo sessions only touch
   their own case and keep working with the passcode set; visitors never need it.
2. Push this repository (with `render.yaml` at its root) to GitHub.
3. Sign in at render.com and choose **New > Blueprint**, then pick the repository **[UNVERIFIED menu wording]**.
4. Render reads `render.yaml` and asks for the values marked `sync: false`. Enter your passcode for
   `GARAGE_PASSCODE` **[UNVERIFIED that Render prompts for it at creation; if it does not, open the service's
   Environment page, add `GARAGE_PASSCODE` there, and redeploy before sharing the address]**.
5. Do **not** add `SARVAM_API_KEY` to this service.
6. Wait for the first deploy to finish (Render waits for `/api/health` to answer).
7. Run the smoke test against your address (see [Smoke test](#smoke-test)). It must print `SMOKE PASSED`.
   If it reports the Live garage as OPEN, the passcode is missing: set it, redeploy and run it again.

## Target F: Fly.io (persistent, Live-capable)

> **Why Fly builds `Dockerfile.fly`.** The main image runs as the non-root `node` user. A new, empty volume owned by
> root cannot be written by that user: the server would stop at start with `EACCES mkdir /data/cases`. Fly's volume
> pages do not say who owns a new volume **[UNVERIFIED]**. `Dockerfile.fly` is the main `Dockerfile` unchanged (CI
> checks it is an exact copy) plus one last step. The container starts as root only to give `/data` to `node`. It
> then runs the server as `node`, keeping every environment variable and secret. Tested locally with an empty
> root-owned volume: the server runs as `node`, writes `/data/cases`, and the cases survive a restart.

What you get: `https://<app>.fly.dev`, always on, with cases kept on a 1 GB volume. With your own speech key it runs
Live. The configuration is exactly one `shared-cpu-1x` Machine with 512 MB in Singapore (`sin`). Never add a second
Machine, region or volume: the ledger has a single writer.

1. **Set GARAGE_PASSCODE before the first start. A deploy without it leaves the Live garage open to anyone.**
   Guided demo sessions only touch their own case and keep working with the passcode set.
2. Install `flyctl` (see fly.io's install page) and run `fly auth signup` or `fly auth login`.
3. In the repository folder, create the app without deploying:
   `fly launch --copy-config --no-deploy` (accept the region `sin`; this also sets your own app name in `fly.toml`).
   **[UNVERIFIED: the exact prompts of `fly launch`]**
4. Set the passcode as a secret. Type the command yourself; never paste the value anywhere else:
   `fly secrets set GARAGE_PASSCODE=...`
5. Optional, for Live speech only: `fly secrets set SARVAM_API_KEY=...`.
   Doing this sends Live audio and transcripts through Fly and the speech provider (see the table above).
6. Deploy: `fly deploy`. The first deploy creates the 1 GB volume `greenlight_data` from `[mounts]`.
7. Check there is exactly one Machine: `fly status` (one Machine, one volume: `fly volumes list`). If there are two,
   run `fly scale count 1` at once.
8. Run the smoke test against `https://<app>.fly.dev`. It must print `SMOKE PASSED`.

### Fly.io plan and card (checked 10 Dec 2026)

Confirmed on fly.io's own pages (changelog post of 23 Nov 2026, the pricing page and docs.fly.io/about/free-trial):

- A Free plan exists. Every new account starts on it, with **$5 of usage every month**.
- The $5 monthly usage **needs a card**. Without a card you get a one-time **$1 credit that expires after 7 days**. When it
  runs out or expires you cannot create new resources, and Machines without a card stop after 5 minutes of continuous
  runtime. That is too little for this target, so in practice **a card is required**.
- **Above $5 nothing is shut off.** The organisation moves to Pay As You Go, and the whole month's usage is billed at
  standard rates "from the first cent". There is no hard spending stop.
- Only your personal organisation can be on the Free plan.
- Prices (USD): `shared-cpu-1x` 256 MB is $2.19/month in Ashburn. Singapore costs 1.269 times as much for CPU and RAM,
  which is $2.78/month for 256 MB. Extra RAM is $6.00 per GB per month before the region multiplier. Volumes cost
  $0.15 per GB-month and are billed on provisioned size, not on use. Stopped Machines are billed for their root
  filesystem.

**[UNVERIFIED]:**
- The 512 MB `shared-cpu-1x` price is not listed. An estimate from the figures above is about $4.65/month in
  Singapore plus $0.15 for the volume, about $4.80 in all. That is close to the $5 allowance before data transfer.
- Whether that stays under $5 in a real month.
- Whether a detached volume is billed.
- The brief for this work said fly.io's pricing docs state that new organisations have no free tier. The pages read
  on 10 Dec 2026 do not say that; they say the opposite.

## Behind the host's proxy (GL_TRUST_PROXY)

`GL_TRUST_PROXY` lists the peers whose `X-Forwarded-*` headers Express believes. The default is
`loopback,linklocal,uniquelocal` (private addresses only). It decides `req.ip` (used by the per-IP limits: 5 garage
logins and 20 Guided demo starts per minute) and whether the request counts as https (the `Secure` cookie flag).
The value is a list of addresses or ranges; a hop count such as `1` cannot be expressed.

- **Render: leave it unset (default).** Render's proxy reaches the container from a private address and appends the
  visitor's address to `X-Forwarded-For` **[UNVERIFIED]**. If so, the default gives the real visitor address and
  https cookies.
- **Fly: leave it unset (default).** Fly's proxy sets `Fly-Client-IP` and `X-Forwarded-For`. Its docs say the
  rightmost `X-Forwarded-For` entry is an IP address assigned to your app. The proxy's own peer address is not
  stated **[UNVERIFIED; expected private]**. With the default, every visitor may then share one address (your
  app's), so the per-IP limits apply to all visitors together. That is stricter, not weaker: passcode guessing stays
  limited. Optional refinement **[UNVERIFIED]**: add the app's own addresses from `fly ips list`, for example
  `GL_TRUST_PROXY=loopback,linklocal,uniquelocal,<app IPv4>,<app IPv6>`.
- Never set it to `0.0.0.0/0` or similar: anyone could then fake their address and dodge the login limit.

## Memory

Measured locally on 10 Dec 2026 with `docker stats --no-stream`, image built from this repository:

| State | Container memory | Node process RSS |
|---|---|---|
| Idle after start | 156 MiB | about 100 MiB |
| After 20 requests each to `/`, `/verify`, `/api/config`, `/api/health` | 150 MiB | 103 MiB (peak 115 MiB) |

- **512 MB** (Render free **[UNVERIFIED]**, Fly as configured): about 3 times headroom. No `NODE_OPTIONS` is needed.
  Node 24 caps its heap at 259 MB inside a 512 MB container.
- **256 MB: not recommended.** Node sets the same 259 MB heap cap inside a 256 MB container, above the container's
  own limit. A spike would get the container killed instead of making Node collect garbage. If you must run in
  256 MB, set `NODE_OPTIONS=--max-old-space-size=160`.

## Live updates (SSE)

Live updates use Server-Sent Events (`/api/cases/:id/stream`, `/api/me/stream`), not WebSockets. If no event arrives
shortly after connecting, the page polls every 2 seconds and shows "Updated … ago". The app works behind a proxy that
buffers SSE. Whether Render and Fly pass SSE through unbuffered was not tested on the hosts **[UNVERIFIED]**.

## Smoke test

```
bash scripts/hosted-smoke.sh https://<your-address>
```

It checks `/api/health`, `/api/config`, `/`, `/verify` and `/diag/mic`. It checks that the Live garage is locked:
`/api/garage/status` says `login_required:true`, `/api/cases` without a cookie gives 401, and an empty or wrong
passcode is refused. It also checks that a Guided demo session opens its own case and no other. Each line prints PASS
or FAIL, and the run ends with `SMOKE PASSED` or `SMOKE FAILED`.

The script takes only the address. It never asks for, reads or prints a passcode or key. A sleeping Render service
is given up to 2 minutes to wake. `--allow-open` accepts an open garage and is only for the local keyless run (CI),
where no speech key exists.

## Rolling back to a previous version

Every release is a git tag (for example `finale-polish-locked`).

- **Render:** in the service's **Events** or **Deploys** list, choose an earlier successful deploy and **Rollback**
  **[UNVERIFIED wording]**. Alternatively, push the tag's commit to the branch Render deploys: `git checkout <tag>`,
  create a branch from it, and point the service at that branch.
- **Fly:** check out the tag and deploy it: `git checkout <tag>` then `fly deploy`. Your data on `/data` is kept.
  `fly releases` lists earlier releases **[UNVERIFIED: redeploying an earlier release's image with
  `fly deploy --image ...`]**.

Run the smoke test after every rollback.

## Deleting the service

- **Render:** open the service, go to **Settings**, and choose **Delete Web Service** at the bottom
  **[UNVERIFIED wording]**. Everything on the free instance is already temporary.
- **Fly:** `fly apps destroy <app>`. This removes the Machine and its volume, and every case on it.
  **[UNVERIFIED: that destroying the app also deletes the volume]**. Run `fly volumes list` first. Volumes are billed
  while they exist, so make sure none is left behind. Copy anything you need before you destroy the app.
