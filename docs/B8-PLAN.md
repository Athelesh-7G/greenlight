# B8 plan: guided demo, garage workspace, home positioning, bilingual completeness, audio

Prompt: `docs/prompts/B8.md` (the B8 text plus the amendments A1–A4, which take precedence). Written 29 Nov 2026, before any code changed.

## Architecture of the affected components

| Surface | Component(s) | Notes |
|---|---|---|
| `/` | `client/src/Home.tsx`, `client/src/ui/HeroDemo.tsx`, `client/src/design/home.css` | static page; `/api/config` read at runtime |
| `/sample` | `SamplePicker` in `client/src/sample/SamplePage.tsx` | scenario cards |
| `/sample/run/:case` | `SampleRun` (same file) + two same-origin iframes: `/sample/garage/:case` (the real `GarageApp`) and `/sample/customer` (the real `CustomerApp`) | polls both views every 1.5 s; the old strip presses controls inside the iframes |
| `/garage`, `/garage/case/:id` | `client/src/garage/GarageApp.tsx` (one 1,500-line file: composer, finding cards, item cards, reasons, questions, link, summary) | English strings inline |
| `/c` | `client/src/customer/CustomerApp.tsx` + `strings.ts` | Hindi/English table; `t(key, locale)` returns one language |
| shared | `client/src/ui/bilingual.tsx` (display preference, `BiText`, `GlossBlock`), `ui/components.tsx` (AppBar, Stepper, MicButton), `ui/ds.tsx` (Segmented, ThemeToggle, Waveform), `lib/recorder.ts`, `lib/sample.ts`, `ui/Provenance.tsx` | |
| server | `server/config.ts` (`publicConfig`), `server/security.ts` (CSP, frameable routes), `server/sample.ts`, `src/speech/recorded.ts`, `samples/recorded/*` | |

## Which component causes each reported issue

| Issue | Cause |
|---|---|
| 0.1 Hindi-only controls in "हिंदी + English" | `CustomerApp` renders most controls with `t(k, locale)`; `locale` is `hi` in both Hindi modes, so only headings using `<L>` show the English twin. The Stepper labels, MicButton labels, the lock note, the back links, the budget and selection labels, the statuses and the sample-line hint all use `t()`. The server's chips (`urgency_chip`, `reason.chip`, answer `label`) show one language. |
| "Confirm ed" in English-only mode | `.progress-label` inherits `overflow-wrap: anywhere` in a 5-column grid at 320–390 px. |
| 0.2 English-first mechanic UI | `GarageApp` has no string table: every label is an English literal; only item names carry Tamil. |
| 0.3 washed-out segmented controls | `.appbar` uses `color-mix(surface 92%, transparent)` with `backdrop-filter: blur(8px)`; the sticky action bars do the same. The selected segment is `--surface` on a `--surface-2` track: low contrast between selected and unselected, and the hover, focus and active states are not distinct. |
| 0.4 overflow at 400 % zoom | the home `h1` uses a fixed large size with `letter-spacing` and long words; the hero grid has a minimum column width; the app-bar role and actions do not shrink below 360 px. |
| 0.5 "சீக்கிரம்" | already a SOON-only signal (`answer-meaning.ts`; `findings.ts` does not list it). Missing tests: a later-marker in the same clause wins in the parser, and the back-translation side. |
| 0.6 theme on phones | `components.css` hides `.ds-theme` at ≤520 px when a display toggle is present. |
| 0.7 | `restart-check.ts` runs `docker compose restart greenlight` on the default project (it would hit the Live app); it needs a project name. |
| 0.8 / A3 | `manifest.json` stt entry `S1/question` = "ब्रेक कभी बदलना…" (one Saaras attempt). |
| Task 1 imbalance | `HeroDemo` draws a small Selvam card beside a full phone. |
| Task 2 | `SampleRun`: the status list is partly a click counter (`flags.heard`, `flags.receipt`); one "Do this step" button presses any control, including Accept, Send, budget, Review and Confirm; the page and both iframes scroll; the same three recorded lines appear on every customer screen (`SpeakPanel` gets every `customer_lines` entry). |
| Task 3 | `CaseScreen` is a long two-column list of cards; the link card is a collapsed `<details>`; the waveform in `MicButton` is a generated shape, not the microphone level. |

## Implementation order (commit after each)

1. **Task 0 foundation**:
   - one translation helper for both sides (`client/src/ui/tx.tsx`: `<Tx>` and `tx()` read the display context);
   - customer string audit and replacement;
   - a garage string table in Tamil and English (every new Tamil string listed for native review);
   - opaque headers and sticky bars;
   - segmented states;
   - a theme menu on phones;
   - reflow;
   - the சீக்கிரம் tests;
   - the browser voice restricted to `localService` voices.
2. **Task 3 garage workspace**:
   - a persistent case header with the decision summary;
   - tabs: Findings | Conversation | Customer & session, with Findings always visible at ≥1100 px;
   - finding cards;
   - a real microphone-level waveform with Cancel;
   - mechanic clip playback;
   - `docs/AUDIO-INVENTORY.md`.
3. **Task 2 walkthrough**:
   - `client/src/sample/walkthrough.ts`: steps derived from the two views and the panes' DOM. Pure and tested.
   - The "do for me" whitelist, with the tests A1 requires.
   - Coach bar, spotlight via `data-guide-target`, connector, Guided/Explore, Restart.
   - A viewport-fitting layout.
   - Stage-relevant recorded lines.
   - `/verify` inside the guided demo, with the tamper demonstration on an in-memory copy.
4. **Task 1 home**:
   - positioning copy;
   - two hero compositions rendered and compared, and the stronger one kept;
   - `GL_LIVE_DEMO_URL` through `/api/config` (https only).
5. **Tasks 4–5**: customer phone polish and the copy pass.
6. **0.7 / 0.8**:
   - live `browser-check-b3` against a separate server on a free port;
   - `restart-check` with `-p gl-restart` on 3003;
   - customer-line STT attempts and an objective selection rule, recorded in `takes.json`, the manifest and the UI.
7. **Task 6**:
   - `scripts/b8-check.ts` (widths and 400 % zoom, controls in every state, the guided demo at 1280×720 / 1440×800, a spotlight per step, walkthrough controls that cannot confirm, a 0-request counter, stubbed non-local voices, axe in light and dark);
   - every other script;
   - docs;
   - push, the fresh-clone check on a non-default port, and rebuilding gl-sample on 3001.

Ports (A4): Live app 3000 is never touched. gl-sample is 3001. restart-check runs on 3003 (`gl-restart`). Local checks use 3100–3110 (in-process servers) and the fresh-clone check uses 3005.
