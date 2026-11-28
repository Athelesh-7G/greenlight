# Decisions log (Claude Code appends; newest last)

Format: DEC-nn | date | scope (task|permanent) | status (ACTIVE|SUPERSEDED) | decision | reason | PLAN section

DEC-01 | 2026-11-28 | permanent | ACTIVE | Wispr Flow policy: the user does not dictate build prompts with Flow. Flow evidence is one short clip (3-5 s) of the user speaking into Flow, shown in the demo video. No Wispr API integration is built. CLAUDE.md section 9, second bullet, edited to match. | The dashboard's build requirements contain no dictation rule (checked by the user on 28 Nov 2026). | PLAN 2 and 14 (B8): supersedes "the user launches each step by dictating"

DEC-02 | 2026-11-28 | permanent | ACTIVE | Every prompt for this project is self-contained. The user runs Claude Code in the VS Code extension and runs no setup commands by hand. | User instruction (B0 prompt). | PLAN 0.3

DEC-03 | 2026-11-28 | permanent | ACTIVE | The user created the Sarvam key. Claude creates an empty `.env` (done in B0) and the user pastes the key into it. Claude never reads or prints `.env`. Scripts read it via `node --env-file=.env` or check it with `scripts/check-env.sh` (yes/no only). | User instruction; secrets rule. | PLAN 0.4

DEC-04 | 2026-11-28 | permanent | ACTIVE | The Sarvam docs MCP server is not connected. Sarvam docs are read with web fetches from docs.sarvam.ai, and the page URLs are recorded in `docs/PLATFORM_FACTS.md`. | User instruction. | PLAN 0.4

DEC-05 | 2026-11-28 | task (B0) | ACTIVE | B0 audio outputs are `out/tts_hi_<speaker>.wav` (three Hindi speakers), `out/tts_hi_ritu_hi_customer_pace0.8.wav`, `out/answer_hi.wav` and `out/tts_ta.wav`, instead of PLAN's single `out/hindi.wav`. | The B0 prompt names these files (the prompt wins). | PLAN 14 (B0)

DEC-06 | 2026-11-28 | permanent | ACTIVE | The TTS request uses `language_code` (per docs and a live 200), not `target_language_code`. Every TTS call sets `model: "bulbul:v4-flash"` and an explicit `speaker`. | docs.sarvam.ai TTS reference (D6 in PLATFORM_FACTS). The prompt's recollection differed. | PLAN 9.1

DEC-07 | 2026-11-28 | permanent | ACTIVE | The server runs as TypeScript directly on Node 24 (built-in type stripping): `node server/index.ts`, with no server build step. tsconfig uses `erasableSyntaxOnly` + `allowImportingTsExtensions` (so no enums, namespaces or parameter properties). Only the client is built (Vite to `client/dist`). npm resolved TypeScript 7.0.2, Vite 8, Vitest 5, Express 5, Zod 4, React 19. `tsx` is a dev dependency only, for the smoke-script command in CLAUDE.md. `concurrently` runs `npm run dev`. | Simplest runnable setup; the same code runs in tests, dev and Docker. | PLAN 7.1

DEC-08 | 2026-11-28 | task (B0) | ACTIVE | Mayura smoke calls send `speaker_gender: "Male"`. | Documented optional field. Selvam and Deepak in the canonical dialogue are both male, and Hindi verb forms depend on the speaker's gender. Revisit per speaker in B3. | PLAN 9.1

DEC-09 | 2026-11-28 | task (B0) | ACTIVE | The smoke test ran twice. Run 1's `out/answer_hi.wav` was voiced from the modern-colloquial A3 translation, which has a meaning error, so the script now voices the code-mixed A3 translation and was re-run. Run 2 is canonical (`results/smoke-b0.json`); run 1 is kept as `results/smoke-b0-run1.json` because it shows run-to-run variation. | A spoken answer must not carry a known meaning error. The extra run is small and within the balance. | PLAN 14 (B0)

DEC-10 | 2026-11-28 | permanent | ACTIVE | `client/index.html` contains a static shell (title, README line 1, and the placeholder `<!--gl:live-status-->`). The server replaces the placeholder with "Speech provider key not set" or "Speech provider connected" on every page load, so the keyless state is visible without JavaScript and `keyless-check.sh` can assert it with curl. React replaces the shell after load. | Makes AT-3 checkable from a fresh clone without a headless browser. | PLAN 7.2, AT-3

DEC-11 | 2026-11-28 | task (B0) | ACTIVE | Git identity was already configured globally on this machine, so no repo-local identity was set. | The B0 prompt sets it only if it is missing. | –

DEC-12 | 2026-11-28 | permanent | ACTIVE | The shared HTTP client (`src/speech/http.ts`) follows PLAN 9.2 exactly: 429/503 get at most 2 retries with jittered backoff; a timeout gets 1 retry; nothing else is retried. Sarvam docs also call 500/502 retryable, but we do not retry them. A 429 `seat_budget_exhausted_error` is still retried (bounded at 2); B5 should read `error.code` and stop on it. | PLAN authority: fail safe with fewer paid calls. | PLAN 9.2

DEC-13 | 2026-11-28 | permanent | ACTIVE (provisional) | Recommended Saaras mode for the mechanic's Tamil/Tanglish: `codemix` with `language_code=ta-IN` and keyterms. Based only on the two transcripts: English part names stay in Latin script, matching rate-card keys and aliases; the Tamil words are identical to `transcribe`. Open: Mayura translated the codemix transcript worse, so B2 must settle which text is translated (see PLATFORM_FACTS 2.2). | B0 prompt: choose from recorded output. | PLAN 9.1

DEC-14 | 2026-11-28 | permanent | ACTIVE (provisional) | Recommended Mayura mode for ta↔hi: `code-mixed`. modern-colloquial mistranslated the A3 answer in both runs; code-mixed did not. Pending native-speaker validation. | Recorded output (PLATFORM_FACTS 3.2-3.3). | PLAN 9.1

DEC-15 | 2026-11-28 | permanent | ACTIVE | `scripts/tunnel.sh --verify` waits 5 s, then curls through Cloudflare DNS-over-HTTPS (falling back to the system resolver), and runs in the background with its own kill, because macOS has no `timeout` command. | The first verify failed only because the Mac's resolver cached the brand-new hostname as "not found". | PLAN 14 (B0)

DEC-16 | 2026-11-28 | task (B0) | ACTIVE | Smoke Tamil speaker: `gokul_ta_narration` (bulbul:v4-flash documents no Tamil customer persona). Provisional Hindi speaker for `answer_hi.wav` and the pace test: `ritu_hi_customer`. The final voices are chosen by the user by listening. | The B0 prompt forbids picking a final voice by guessing. | PLAN 9.1

DEC-17 | 2026-11-28 | task (B0) | ACTIVE | `/api/config` returns only `{liveAvailable}`, which is true only when `SARVAM_API_KEY` is non-empty (per the B0 prompt). PLAN 7.4's rule ("key present but `GARAGE_PASSCODE` unset: refuse Live mode") is not implemented yet, because no mechanic route or paid call exists in the server. It is due in the step that adds mechanic routes (B2). | B0 builds no access-controlled routes. | PLAN 7.4
