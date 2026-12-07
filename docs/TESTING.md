# Testing and verification

Every suite, how to run it, and its latest result. The browser checks drive headless Google Chrome; set `CHROME_BIN` if it is not in the default macOS location. Audits that open the `/design` gallery expect the keyless app started with `GL_DESIGN=1`.

| Suite | What it covers | Command | Latest result |
|---|---|---|---|
| Unit and property tests | Engine invariants GL-1..GL-18 (fast-check over random event sequences), ledger, receipt, verifier, meaning check and the translation risk screens (DEC-172, garage idioms DEC-175), rate-card matching and speech hints (DEC-177, DEC-178), Needs attention (DEC-181), answer delivery in every gate state (DEC-186), the preflight probe (DEC-182), server routes, client components, provider failures with your own key (`server/own-key.test.ts`: stub provider, no network) | `npm run check` (with typecheck and the secret scan) | 675 tests in 69 files |
| History scans | No secret in any blob ever committed; no audio other than the maintainer's clips | `bash scripts/history-scan.sh`, `node scripts/exposure-scan.ts` | No secret; history-scan flags only 10 old screenshots over 1 MB (see KNOWN-LIMITS) |
| Stage preflight | Server health and mode, key and passcode set (yes/no), Guided flag, client bundle, link address, spend headroom, disk, Docker; optional tunnel DNS and /api/health round trip | `npm run preflight [-- --base <url>] [--tunnel <https-url>] [--sarvam-probe]` (the probe is ONE paid call, refused before the call if a spend cap would be exceeded, and recorded in `DATA_DIR/usage.jsonl`) | Keyless server on :3100: READY, 5 pass, 4 warn, 0 fail |
| Offline scan | No external resource loads in the client, server or responses | `node scripts/offline-scan.ts <base>` | Pass |
| Keyless Docker start | A clone of HEAD starts with no `.env`; main screen, Guided demo, `/verify` | `bash scripts/keyless-check.sh` | Pass |
| Guided demo end to end | S1 to S4 and GATE with real clicks, the real confirm taps, the price change, `/verify`, axe, zero outbound requests | `npm run sample:check <base>` | 45/45 |
| B11 final stretch | Phone stepper, steps 7-9 order, arrow only on confirmation targets, coach highlight and de-emphasis, English gloss (S1-S4) | `node scripts/b11-check.ts <base>` | 55/55 |
| B10 audit | Workspace density parity and floors, English default, spotlight walks (S1-S4, two layouts), every Verify entry point, price-change navigation, theme matrix, home layout | `node scripts/b10-audit.ts <base>` | 145/145 (B10 release) |
| B9 audit | Routes x themes x viewports (axe, overflow, clipped script, targets, focus), demo matrix, bilingual invariant, theme | `node scripts/b9-audit.ts <base>` | 153/153 (B10 release) |
| B8 / B7 checks | Walkthrough, bilingual displays, layouts, keyboard confirm; design tokens and themes | `node scripts/b8-check.ts <base>`, `node scripts/b7-check.ts <base>` | 192/192, 30/30 (B10 release) |
| Receipt print | PDF in each display choice, rasterised, black on white | `node scripts/b9-print.ts <base>` | Pass |
| Two-role flow (stub providers) | Garage and phone in two browser contexts; the phone moves to re-confirm by itself | `node --env-file=.env scripts/browser-check.ts <base>`, `npm run e2e -- <base>` | Pass, 26/26 |
| Live loop (real Sarvam) | The full spoken loop with real speech-to-text, translation and voice | `node --env-file=.env scripts/browser-check-b3.ts <base> <label>` | 36/36 (Phase 2 run, 8 Dec 2026; earlier evidence in [LIVE-EVIDENCE.md](LIVE-EVIDENCE.md)) |
| Restart mid-case | Container restart; cookies continue; the receipt recomputes | `GL_COMPOSE_PROJECT=<project> node scripts/restart-check.ts <base>` | Pass |
| Fresh clone | The pushed commit cloned from GitHub, built and run with no `.env` | `bash scripts/fresh-clone-check.sh https://github.com/Athelesh-7G/greenlight.git <commit>` | Pass |

The manual test script is [TEST-SCRIPT.md](TEST-SCRIPT.md).
