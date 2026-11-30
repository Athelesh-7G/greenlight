# Submission checklist (Round 2: India Runs on Voice, Build for Bharat)

Each dashboard rule, the evidence that it is met, and the command to re-check it. The deadline is Mon 30 Nov 2026, 11:59 pm IST (the dashboard governs).

| Rule | Status | Evidence | Re-check |
|---|---|---|---|
| Public GitHub repository | Met | https://github.com/Athelesh-7G/greenlight (branch `main`) | `git ls-remote https://github.com/Athelesh-7G/greenlight.git main` |
| `docker-compose.yml` maps a port that shows the app (3000:3000) | Met | `ports: "${GL_PORT:-3000}:3000"`. With no variables set, `docker compose config` prints `published: "3000"`, `target: 3000` | `docker compose config` (no `.env`, no `GL_PORT`) |
| The app starts and shows its main screen without secret keys | Met | AT-3 tests; keyless check on a fresh clone of HEAD; fresh-clone check of the pushed commit (guided demo end to end, 0 outbound requests) | `npm test`; `bash scripts/keyless-check.sh`; `bash scripts/fresh-clone-check.sh https://github.com/Athelesh-7G/greenlight.git <commit>` |
| `.env.example` present; no `.env` needed | Met | every value in `.env.example` is optional; the key and the passcode are empty, and known placeholder values are treated as unset (`server/config.test.ts`) | `git ls-files .env.example`; `git ls-files .env` prints nothing |
| No secrets in the repository | Met | Secret scan of every tracked file, and a scan of the whole git history | `bash scripts/secret-scan.sh`; `bash scripts/history-scan.sh` |
| About 300+ lines of own code | Met | See "Own code" below | The command below |
| YouTube demo video, 3 minutes or less | Uploaded (Public) | Link: <https://www.youtube.com/watch?v=2hbcAjzBP94>. It shows the full voice loop in Live mode (Hindi audio) and one short clip of Wispr Flow in use (DEC-01) | — |
| Pitch deck (PDF): problem, users and how many, dependencies and what if they get costly or stop, launch plan | Maintainer | The pitch deck PDF is submitted through the hackathon dashboard and is not stored in the repository | — |
| Optional live link | **Maintainer to add (optional)** | No hosted deployment exists today. If one is added, set `GL_LIVE_DEMO_URL` (an https URL) and the home page shows "Open live workspace" | — |
| Keep everything public until 2 Dec 2026 | Maintainer | — | — |

## Own code

Counted from tracked files only, with blank lines and comments included. Excluded:
- tests (counted separately), `node_modules`, `package-lock.json`;
- fonts (installed from npm, not tracked), the generated `client/dist`;
- the recorded fixtures in `samples/`, documents in `docs/`, and images.

```bash
# own code (non-test)
git ls-files -- '*.ts' '*.tsx' '*.css' '*.sh' '*.swift' 'client/public/*.js' | grep -vE '\.test\.tsx?$|^samples/|^docs/' | xargs wc -l | tail -1
# tests
git ls-files -- '*.test.ts' '*.test.tsx' | xargs wc -l | tail -1
```

Result at the final B11 commit (30 Nov 2026), lines including blanks and comments:

| Area | Lines |
|---|---|
| `src` (engine, ledger, speech, understanding, rendering) | 4,869 |
| `server` | 3,930 |
| `client/src` (TypeScript, TSX and CSS) | 15,766 |
| `scripts` (checks, audits, recording tools) | 7,289 |
| `config/branding.ts`, `client/public/theme-init.js`, `client/vite.config.ts`, `vitest.config.ts` | 104 |
| **Own code, total** | **31,958** |
| Tests (`*.test.ts`, `*.test.tsx`), counted separately | 7,173 |

## Before submitting

1. `npm run check` is green.
2. `bash scripts/fresh-clone-check.sh https://github.com/Athelesh-7G/greenlight.git <final commit>` passes.
3. In the dashboard, the repository URL is `https://github.com/Athelesh-7G/greenlight`.
4. The video link has been added above; there is no live link. Upload the pitch deck PDF in the dashboard.
