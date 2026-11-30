# Greenlight: project context for Claude Code

Greenlight is a voice-first repair conversation for independent two-wheeler garages. A Tamil/Tanglish-speaking mechanic (Selvam) records findings; a Hindi-speaking customer (Deepak) hears them in Hindi, asks spoken questions, gets the mechanic's answer translated back, chooses items within a budget, and authorises the exact items, prices and versions with a deliberate **confirm tap**. Every step is recorded in a hash-chained ledger.

Built solo by Athelesh for the Scaler x Wispr Flow "India Runs on Voice" hackathon (Build for Bharat). Round 2 deadline: **Mon 30 Nov 2026, 11:59 pm IST** (dashboard governs). Round 3 is an on-campus finale in front of judges, AI founders and investors. Stack: TypeScript, Vite + React, Express, Zod, Vitest, fast-check, Docker (node:24-alpine). Providers: Sarvam (Saaras v4 STT, Mayura translation, Bulbul v4 Flash TTS, sarvam-105b extraction).

## 1. How to read the project (do this at the start of every session and every task)

1. Read this file (it is loaded automatically).
2. Read `docs/PROGRESS.md` (what exists, what is next) and `docs/DECISIONS.md` (active decisions).
3. Read `docs/PLAN.md` **only the sections the task names**, plus section 0, section 6 (standing rules), section 9.5-9.7 (authorisation). Never rely on memory of an earlier read; context is compacted between prompts.
4. Look at the code and tests before assuming anything about their current state. The code and passing tests are the truth about behaviour; `PROGRESS.md` is the truth about status; `PLAN.md` is the frozen specification.

## 2. Authority and change control (prompts change; this is how to handle it)

Effective specification = `docs/PLAN.md` + every **ACTIVE** entry in `docs/DECISIONS.md` (later entries supersede earlier ones and PLAN text).

Every task prompt has this shape: `TASK`, `READ`, `SCOPE`, `CHANGES`, `ASK ME ONLY IF`, `DONE WHEN`, `REPORT`. Treat it as follows:
- `CHANGES` are **task-scoped overrides**: binding for this task only, unless the prompt says `PERMANENT`. Log each as `DEC-nn` (scope: task or permanent; PLAN section affected). Permanent ones stay ACTIVE and later tasks must honour them.
- If a prompt contradicts PLAN without declaring a change, follow the **prompt** for details (latest human instruction wins), log a DEC, continue, and mention it in the report.
- **Stop and ask first** only if a change would touch: an invariant (GL-1..GL-18), a standing rule (PLAN section 6), approval or money logic, a public claim, cost beyond the spend caps, a destructive action, or secrets. Say which rule and offer the safest alternative.
- Never edit `docs/PLAN.md`. Record deviations in `docs/DECISIONS.md` as: `DEC-nn | date | scope | status ACTIVE/SUPERSEDED | decision | reason | PLAN section`.
- Unspecified detail: choose the simplest option that violates no rule, log a DEC, continue. Do not ask.

## 3. When to ask the user (rarely)

Ask only when you need: a secret or recording only the user has; native-speaker validation of Hindi/Tamil text; a decision that falls under the "stop and ask" list above; or when two required facts conflict and the live API or docs cannot settle it. Batch questions into one `NEEDS FROM USER` block at the end of the report, state what you did meanwhile, and keep working on everything that does not depend on the answer. Never block on cosmetic or naming choices.

## 4. Working loop for every task

1. One sentence: what you will do and which IDs (FR-*, GL-*, AT-*) are in scope.
2. Tests first for logic (engine, parsers, templates, budget, ledger, number words). Property tests for invariants.
3. Implement the smallest thing that satisfies the task. No scope expansion. `src/engine` stays pure (see `src/engine/CLAUDE.md`).
4. Run `npm run check` (typecheck + tests + secret scan) and `scripts/keyless-check.sh` when relevant. Fix until green. Never claim done without running them and pasting real output.
5. Commit (message lists the IDs). Do not push; the user pushes.
6. Update `docs/PROGRESS.md` (short: step status, what exists, next).
7. Report in exactly this format, then stop (unless the user wrote `PROCEED ON GREEN B<a>-B<b>`):
```
STEP: B<n>   STATUS: done | partial | blocked
EVIDENCE: real commands and real output (pasted)
IDS COVERED: ...
FILES: ...
MEASURED: numbers only if a script produced them (name script + output file)
DEVIATIONS / DECISIONS: DEC-nn ...
OPEN [VERIFY]: ...
NEEDS FROM USER: ... (or "none")
```

## 5. Commands (keep this section current; update it whenever scripts change)

```
npm install                      # install
npm run dev                      # server (node --watch, :3000) + Vite client (:5173, proxies /api)
npm run build                    # build the client into client/dist
npm start                        # run the server (node server/index.ts; serves client/dist)
npm test                         # vitest run (unit + property tests)
npm run typecheck                # tsc for server/src/scripts and for client
npm run check                    # typecheck + tests + secret scan
npm run trace                    # = node scripts/trace-seed.ts: seed scenario through the real CaseStore (temp dir), chain check, tamper demo; also writes samples/receipt-seed.json (synthetic Decision Receipt export for /verify)
FC_SEED=1 FC_RUNS=2000 npm test  # property tests with another seed / more runs (defaults 20261128 / 400)
npm run smoke                    # = node --env-file=.env --import tsx scripts/smoke-sarvam.ts samples/a1_mechanic_ta.m4a (real Sarvam calls; writes results/smoke-b0.json, out/*.wav)
npm run e2e                      # = node --env-file-if-exists=.env scripts/e2e-local.ts [base]: two-role HTTP check against a running app (real TTS if a key is set)
npm run eval:b3                  # = node --env-file=.env scripts/eval-b3.ts: B3 evaluation with the REAL Sarvam APIs (A1 both modes, extraction, guarded translation, A2/A4/A5/A3, GL-12 probe); writes results/b3-eval.json (cap 500 paise); add -- --probes for the keyterm/auto-detect probes only
npm run eval:answers             # = node --env-file=.env scripts/eval-answers.ts: B4 demo-answer phrasings through Mayura ta->hi (DEC-56 guards) and back hi->ta, code meaning check, ranking; writes results/answers-eval.json (cap 300 paise); -- --rescore re-checks stored outputs (no calls); -- --repeat-top N repeats the top N within the same cap
node --env-file=.env scripts/browser-check-b3.ts [base] [label]  # B3 spoken loop + B4 receipt in headless Chrome: two Chrome processes, injected fake microphones (real A1 clip, synthetic A2), real providers; then both receipts, a real download, /verify VALID, tamper demo INVALID, sample record; B5: mandatory answer preview and meaning gate (pass, Translate again or override; recorded meaning_check in the record file); writes results/b3-latency-<label>.json, screenshots in out/b3/
node --env-file=.env scripts/browser-check.ts [base]  # B2 tap-only flow in headless Chrome (two contexts); screenshots in out/b2/ (needs GARAGE_PASSCODE; B7 ran it against an in-process server with the screens.ts stub providers)
npm run build && node scripts/screens.ts [round]  # B5: real app on STUB providers + synthetic seed; 40 screenshots (390x844, 1440x900, 320 px) into docs/screens/, axe-core on each (docs/screens/axe.json), overflow check at 320 px; no provider calls
GL_COMPOSE_PROJECT=gl-restart node --env-file-if-exists=.env scripts/restart-check.ts http://localhost:3003  # B5/B8: restarts THAT compose project mid-case (start it with GL_PORT=3003 docker compose -p gl-restart up --build -d; tear down with docker compose -p gl-restart down -v); same cookies continue, receipt recomputes; tap-added items only (no spend); refuses to run without GL_COMPOSE_PROJECT
npm run tunnel                   # = bash scripts/tunnel.sh: HTTPS quick tunnel to :3000, prints URL + /diag/mic link
bash scripts/tunnel.sh --verify  # ~30 s self-test: tunnel up, curl /api/health through it, stop
bash scripts/check-env.sh        # prints only "SARVAM_API_KEY set: yes|no" and "GARAGE_PASSCODE set: yes|no"
bash scripts/secret-scan.sh      # fails on key patterns or local .env values; prints file names only
bash scripts/keyless-check.sh    # fresh clone of HEAD, docker compose up with no .env; checks health, config, main page, /diag/mic, /verify and the sample record (GL_PORT=3002 ... when :3000 is taken)
npm run usage                    # = node --env-file-if-exists=.env scripts/usage.ts: speech usage estimates vs GL_SPEND_* caps (CLI only; the app never shows spend)
npm run record:samples           # = node --env-file=.env scripts/record-samples.ts [--stt-only] [--fresh] [--scenario S2]: REAL Sarvam calls through the in-process app over samples/scenarios; text -> samples/recorded/manifest.json (committed), Bulbul audio -> samples/recorded-audio/ (gitignored); reuses recorded entries; never in Docker or tests
npm run sample:check [base]      # = node scripts/sample-check.ts: headless Chrome guided-demo run against a RUNNING sample-mode app (scripts/lib/walk.ts: the judge's own clicks, whitelisted shortcuts only; S1 end to end incl. the real confirm taps and /verify inside the demo, S2 override, S3, S4, GATE reword, cookies, chips, axe on page and panes, 0 outbound requests); screenshots docs/screens/sample-*.png, docs/screens/sample-axe.json
node scripts/b8-check.ts [base] [--only walk,layout,reflow,controls,voice,touch,keyboard,phone,home,reach]  # B8: against a RUNNING keyless app with GL_DESIGN=1: walkthrough step by step (spotlight per step, A1 whitelist, real-tap-only confirm), bilingual audit at every stage in all three displays, guided-demo layout at 1280x720/1440x800/1920x1080/900x800, 320 px reflow, controls in both themes, local-only device voice, targets, keyboard confirm, phone states, home, garage reachability; results/b8-check.json, docs/screens/b8-*.png, docs/screens/b8-axe.json
node --env-file=.env --import tsx scripts/retake-customer-lines.ts [--dry] [--tts]  # B8 (A3): compare recorded customer-line transcripts with the scripted lines (objective rule); retake material ones (Saaras attempts on the same audio; --tts: new Bulbul generations); writes takes.json customer_lines, the manifest and results/b8-customer-lines.json; then npm run record:samples -- --scenario S1 for downstream translations
bash scripts/fresh-clone-check.sh [repo-url] [commit]  # clone the PUSHED repo (default GitHub), assert the commit, no .env, no recorded audio; docker compose up (project greenlight-fresh, GL_PORT); run the clone's sample check; tear down
node scripts/b9-audit.ts [base] [--only routes,demo,bilingual,theme]  # B9: against a RUNNING keyless app: every route x light/dark x A6 + 768 + mobile viewports (axe, overflow, clipped script, targets, focus), guided-demo matrix (chrome heights, no page scroll, step target, pane targets, axe; docs/screens/b9-demo-*), bilingual invariant over S1-S4/GATE/error states (MutationObserver), theme toggle/navigation/bfcache/reload, 0 outbound -> results/b9-audit.json, docs/screens/b9-audit-axe.json
npm run review-tables            # B9: docs/TAMIL-REVIEW.md + docs/HINDI-REVIEW.md from the string tables (every Tamil/Hindi string, for native review)
node scripts/b9-print.ts [base]   # B9: against a RUNNING keyless app: S1 to the receipt (real confirm taps), receipt printed to PDF in each display choice + the /verify receipt from a dark screen theme, rasterised (macOS PDFKit) to docs/screens/b9-print-*.png; print checks -> results/b9-print.json
node scripts/contrast-report.ts  # B7: contrast of every token text/background pair, light and dark -> docs/design/contrast.md, results/b7-contrast.json
node scripts/brand-assets.ts     # B7: regenerate the mark SVGs, favicon, PNG icons and Open Graph image from one geometry (headless Chrome)
node scripts/bundle-sizes.ts     # B7: JS/CSS/font sizes of client/dist vs results/b7-sizes-before.json -> results/b7-sizes-after.json (build first)
node scripts/offline-scan.ts [base]  # B7: classify every URL in client/dist, server code and server responses; fails on any off-origin resource -> results/b7-offline.json
node scripts/b7-check.ts [base]  # B7: against a RUNNING keyless app with GL_DESIGN=1: axe light+dark on every route and both panes, widths (no zoom-out), 0 off-origin requests, no theme flash, reduced-motion hero, favicon 16 px; docs/screens/b7-*.png, results/b7-check.json
GL_PORT=3001 docker compose up --build   # host port other than 3000 (container port stays 3000)
docker compose up --build        # run the product on http://localhost:3000 (no .env: Sample mode)
```

## 6. Non-negotiables (summary; full text in PLAN sections 6 and 9.6)

- **Rules decide; AI proposes.** STT/LLM/translation/TTS output can never approve, price, or alter the authorised-work summary. Only a customer **confirm tap** on an ACTIVE selection snapshot creates approval (GL-1, GL-2). Spoken replies are shown as transcripts only; the confirm control never depends on a speech result.
- **Money is integer paise, from the rate card or an explicit mechanic override.** Prices, quantities, totals and options appear in customer text only through templates and ledger values, never through translation (GL-6, GL-9). Spoken amounts use deterministic number-to-words (hi, ta).
- Any change to price, quantity, key or reason of an item voids its approval (GL-3) and stales pending selections (GL-4). Every mutating request runs in the **per-case single-writer queue**; confirm is appended and `fsync`ed before success is reported (PLAN 9.7). One process, one instance.
- Ledger is append-only and hash-chained; corruption puts a case in read-only recovery. Rooms rebuild from the ledger on boot.
- Every extracted item carries a `source_phrase` found in the corrected transcript (NFC match); unmatched means mechanic review (GL-17). The mechanic reviews **Tamil**, never Hindi.
- Provider failure never moves anything toward approval (GL-8). No silent model downgrade; no browser speech recognition; text entry and retry instead.
- **Live and Sample modes are separate sessions.** Sample data never appears in a live session.
- **Keyless start must work:** `docker compose up` with no `.env` shows the main screen; Live says "Speech provider key not set"; Sample mode works.
- Tokens are stored as hashes only; customer links exchange to an HttpOnly cookie; never log token-bearing paths.
- Languages: the validated pair is Tamil mechanic <-> Hindi customer. Other pairings are "available, untested". No Odia.
- No invented numbers. Latency, cost and accuracy come only from scripts writing `results/*.json`.

## 7. Secrets and providers

- Keys come from environment only (`SARVAM_API_KEY`, `GARAGE_PASSCODE`). **Never read, print, log or commit `.env`.** Run scripts with `node --env-file=.env ...`. Mask keys in all output. If a key appears anywhere in output or a file, stop and tell the user to rotate it.
- Call Sarvam REST **directly** with Node 24 `fetch`/`FormData`/`Blob` (not the JS SDK; keyterms reportedly do not pass through it). Send `keyterms` as a JSON-encoded array. Always set `model` and Bulbul `speaker` explicitly. Pass `language_code` when the language is known.
- Verify any API parameter against the Sarvam docs (docs MCP server `https://docs.sarvam.ai/_mcp/server` if connected, else docs.sarvam.ai) and record results with dates in `docs/PLATFORM_FACTS.md`. If live behaviour differs from PLAN, trust the live API, log a DEC, tell the user.
- Error handling: 402 = balance exhausted (no retry); 403 = bad key; 429/503 = limited backoff retries; timeout = one retry. Persist usage to enforce spend caps across restarts.
- Audio: runtime audio is memory-only. Fixtures in `samples/` are consented. Dev outputs in `out/` are git-ignored.

## 8. Competition context (why the product is shaped this way)

Judges will compare against existing garage software; claims must be honest and narrow.
- **MechFlow** (closest): mechanic speaks in own language, priced job card, customer approves/questions/declines items on WhatsApp; its privacy policy reportedly sends audio to Sarvam then transcript to OpenAI. **Grease**: WhatsApp estimates, photos, one-word Haan/Ji approval, GST invoices. **GarageGuru AI**: multilingual voice billing on WhatsApp (100+ garages is its own claim). Autorox, CarYaar, Tekmetric, Shopmonkey: per-item approval by tap/text/photo. (MechFlow, Grease, GarageGuru rows are reviewer-reported; not independently verified.)
- Therefore Sarvam + an LLM + voice-to-job-card is **not** our moat. Our differentiation is the **customer's side**: hearing the mechanic's own stated reasons in their language, asking spoken questions and getting the mechanic's answer translated back, and authorising an exact item, price and version with a deliberate confirmation, with a visible revision timeline.
- Allowed wording: "The published workflows we found describe mechanic-side voice and written or tap-based customer approval; we did not find a two-sided spoken-language exchange described." Forbidden: "first", "no one does voice for garages", "prevents overcharging", "legally binding", "invoice", anything implying we catch dishonest mechanics, any AI diagnosis or safety judgement, any accent-support claim.
- Framing: Greenlight helps good mechanics explain their work and reduces misunderstandings.
- Market figure (verified): Lok Sabha UQ 2303 (10 Dec 2024), 28,24,79,760 registered two-wheelers as of 4 Dec 2024 (Vahan). Registered vehicles only; never present as market size.

## 9. Hackathon context

- Round 2 requires: public repo; `docker-compose.yml` with a mapped port (3000:3000) that shows the app; the app starts and shows its main screen **without secret keys** ("key not set" is acceptable for a feature); `.env.example`, no `.env` needed; about 300+ lines of own code; YouTube demo <= 3 min; pitch-deck PDF (text is read: problem, users and how many, dependencies and what if they get costly or stop, launch plan); optional live link; keep everything public until 2 Dec. Judges must not need to find any keys.
- Wispr Flow evidence is one short clip of Flow in use shown in the demo video (DEC-01); no Wispr API integration is built.
- Round 3: finale on campus with investors; the demo must run from a phone over HTTPS plus a laptop, with a recorded fallback.
- Audience of the code: technical judges. Keep the repo clean, tested and honest: README states limitations (single instance, in-memory queue, untested language pairs, retention policy).

## 10. Code conventions

- TypeScript strict. Zod at every boundary (HTTP bodies, provider responses, LLM output). No `any`. No magic globals; configuration through a typed config module reading env once.
- `src/engine`: pure functions, injected `{now, newId}`, no I/O. Everything else may do I/O behind adapters.
- Small modules, clear signatures, explicit error types. Retry-safe, idempotent event handling (same `event_id` changes nothing).
- UI follows PLAN section 8: large targets (>=56px), native-script Hindi/Tamil, attribution chips on every content block (Selvam said / Machine-translated / From rate card / You confirmed), colour never the only signal.
- Test names include requirement IDs. `scripts/trace.ts` generates `docs/TRACE.md` and fails if an ID has no test.

## 11. Do not

Create a second domain, billing/GST, payments, WhatsApp Business API, analytics dashboards, fault-injection UI, mutation platform, voice cloning, Odia, browser speech recognition, or any Wispr API integration. Do not run `/init` or overwrite this file. Do not push to a remote. Do not start an optional step (B7) before every core step passes. Do not invent API details, measurements or sources.
