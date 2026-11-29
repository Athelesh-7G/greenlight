# B9 plan: judge-ready experience and release verification

Prompt: `docs/prompts/B9.md` (B9 plus amendments A0–A11, which take precedence). Start: main = e14916c, clean tree, no earlier B9 work.

## Priority order (A0)
P0:
- one global theme, Light by default;
- the guided demo at 100% zoom (1470×730, 1366×650) in தமிழ் + English / हिंदी + English;
- workspace discoverability;
- phone readability;
- home composition;
- a truly keyless Docker path (A10).

P1:
- four-step How it works;
- voice discoverability (the voice-notes module, A9);
- garage-voice copy;
- credits (A5);
- receipt, /verify, /diag.

P2: the resizable divider (A8), only if P0/P1 are green.

## Causes found in the code (reproduced before fixing)
| Symptom | Cause |
|---|---|
| Mixed themes in the demo | each framed pane renders its own `AppBar` with `ThemeToggle`/`ThemeMenu`; the default `system` follows a dark OS |
| Demo needs 67–80% zoom | stacked chrome: top bar 49 + banner row + coach (map + instruction rows) ~110 + pane switch 32 + laptop bar 26 + phone notch, then inside the garage pane a case header (title, chips, display toggle) and a pinned bar (summary + tabs). The garage pane is about 960 px wide at 1470, which is below the 1100 px media query, so it falls back to tabs and a single column |
| "Add item" / "Type instead" two scrolls away | Add-by-tap is a collapsed `<details>` at the bottom of Findings; the composer sits under the findings list |
| Asymmetric columns | the page scrolls as a whole; the right column is shorter |
| Hindi-only dynamic text in both mode | server texts rendered without their `.en` twin in some places; to be found by the new invariant |
| Copy reads like a recording tool | B8 strings ("Recorded Tamil audio", "Play the Tamil recording", …) |
| Home hero scattered | B8 two-column text grid plus a full-width visual below the fold |

## Implementation order (commit after each; checkpoint push after Phase 7)
1. **Phase 0.**
   - Provenance rebuild path (no calls) and a byte comparison.
   - `npm run review-tables`.
   - KNOWN-LIMITS note.
2. **Phase 1.**
   - `theme.ts` default light.
   - Embedded panes render no theme control, and their theme follows the parent through the storage event.
   - Pre-paint script default light.
   - Theme test.
3. **Phases 2–3.**
   - Demo top bar ≤ 44.
   - One coach bar ≤ 64; no banner; no laptop bar or notch.
   - The pane header carries the screen name and the phone switch.
   - Embedded workspace: a compact case strip and a container query (two columns at ≥ 880 px of the pane itself), each column scrolling inside the pane.
   - Modules with accents and collapse state.
   - Add-item chips; the voice-notes module.
4. **Phase 4.**
   - Larger phone column.
   - Type scale.
   - Two-way direction labels.
   - Voice-first customer line cards.
   - The bilingual invariant in the audit.
5. **Phase 5.** Copy mapping (Tamil and Hindi through the tables, marked for review), coach copy, one disclosure surface.
6. **Phase 6.**
   - Home hero grid with an ambient waveform.
   - Headline options (max 3) with screenshots.
   - The evidence strip (re-verified from primary sources, or omitted).
   - Four steps.
   - Footer credit (`config/branding.ts`).
7. **A10.** `.env.example` placeholders; placeholder guard plus test; keyless /garage state; README quickstart.
8. **Checkpoint push** (Phase 7).
9. **Phase 8.** Receipt, /verify, /diag, print check.
10. **Phase 9.** `scripts/b9-audit.ts`.
11. **Phase 10.** Docs: CLAIMS, KNOWN-LIMITS, SUBMISSION-CHECKLIST, README.
12. **Phase 11.** Release order; 3001 rebuilt last.

## Ports
| Port | Use |
|---|---|
| 3000 | Live app: never touched |
| 3001 | gl-sample: rebuilt only as the final step |
| 3100 | Keyless local checks |
| 3104 | Live in-process |
| 3200 | Stubs |
| 3002 | keyless-check |
| 3003 | gl-restart |
| 3005 | Fresh-clone check |
