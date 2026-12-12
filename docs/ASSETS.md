# Assets: what is in this repository, where it came from, and what is not

All data is synthetic: no real customer, vehicle or garage. Everything below was captured on 28–29 Nov 2026.

## Committed

| Asset | Source | Model / tool | Notes |
|---|---|---|---|
| `samples/a1_mechanic_ta.m4a` | The maintainer's own voice (Tanglish findings, Appendix A1) | iPhone recording | Consented demo fixture (PLAN 7.4) |
| `samples/a3_mechanic_ta.m4a` | The maintainer's own voice (S1 answer: "பிரேக்கை உடனே மாத்தணும். ஹாரன் பிறகு பார்க்கலாம்.") | iPhone recording | Added in B6b; replaces the earlier synthetic S1 answer |
| `samples/s2_mechanic_ta.m4a`, `samples/s2_answer_ta.m4a` | The maintainer's own voice (S2 findings and answer) | iPhone recording | |
| `samples/s3_mechanic_ta.m4a`, `samples/s3_answer_ta.m4a` | The maintainer's own voice (S3) | iPhone recording | |
| `samples/s4_mechanic_ta.m4a` | The maintainer's own voice (S4) | iPhone recording | |
| `samples/ro/r1_technician_ta.m4a` (12.4 s), `samples/ro/r1_answer_ta.m4a` (5.4 s) | The maintainer's own voice (RO scene R1, Murugan's findings and answer, the Tamil lines in `samples/scenarios/ro/R1.json`) | Supplied by the maintainer, 11 Dec 2026 (AAC, 48 kHz) | DEC-375. R1 provenance (DEC-378): scene R1 only, recorded on 11 Dec 2026 by `scripts/record-samples.ts --scenario R1` in two runs: a first run (03:04-03:05 UTC; its outputs kept outside the repo, not committed then because the findings came out wrong) and a seeded re-run (03:20-03:21 UTC, `--seed-manifest`, `--cap-paise 350`) that reused the first run's outputs for identical inputs and paid only for the rest. Speech-to-text: Saaras v4 (`saaras:v4`, codemix and transcribe) on these two clips of the maintainer's own Tamil voice and on three synthetic customer clips; translation: Mayura v1 (`mayura:v1`, code-mixed); speech: Bulbul v4 Flash (`bulbul:v4-flash`, `aparna_hi_customer`). The customer (Priya) is a synthetic voice, never a real customer recording |
| `samples/scenarios/*.json`, `samples/scenarios/ro/R1.json` | Written for this project | | S1–S4, GATE; R1 (RO, DEC-375; its three Hindi customer lines were reviewed by a native Hindi speaker). Hindi customer lines and their English (`text_en`, B9); Hindi reviewed by a native Hindi speaker |
| `samples/recorded/takes.json`, `samples/recorded/take-selections.json` | Every recorded take of the S1-S4 Tamil->Hindi reasons and answers (B6b), with its Tamil read-back and meaning-check result, and the human choices with reasons | Mayura v1 | See "Recorded takes" below |
| `samples/recorded/manifest.json` | Real Sarvam **text** outputs recorded once by `npm run record:samples` through the app's own adapters | Saaras v4 (`saaras:v4`, codemix and transcribe), Mayura v1 (`mayura:v1`, code-mixed) | Transcripts, translations, back-translations and English glosses; Bulbul entries list only text, voice, file name and hash. The GATE scenario's two translations were imported verbatim from `results/answers-eval.json` (the B4 eval run of 28 Nov 2026, row `a3`); the stored Hindi is the output after Greenlight's item-name normalisation (DEC-56), as that eval kept it |
| `samples/receipt-seed.json` | `npm run trace` (synthetic seed) | Greenlight's own code | |
| `docs/screens/wispr-flow-insights.png`, `docs/screens/wispr-flow-voice-profile.png` | Screenshots of the author's own Wispr Flow Insights page ("Your usage" and "Your voice" tabs), captured 12 Dec 2026 (account-wide desktop totals) | macOS screenshot | Wispr Flow's interface and marks belong to Wispr; shown here only to document the author's own usage. |
| `docs/screens/readme/*.png` | README pictures (DEC-387): the running app at 1440 px, dark theme, captured 12 Dec 2026 with the repository's headless-Chrome tooling (`scripts/lib/cdp.ts`, `scripts/lib/walk.ts`): the home page and the keyless Guided demo (S1 and the meaning-check scene, 0 outbound requests), and one Hindi-mechanic case on stub providers (synthetic data, real UI) | Greenlight's own UI | No keys, passcodes, tunnel URLs or private links; all names synthetic. |

## Not committed (generated audio)

| Asset | Source | Model | Where |
|---|---|---|---|
| 34 read-back, reason and answer voice files | Sarvam Bulbul text-to-speech, recorded once through the app | `bulbul:v4-flash`, speaker `aparna_hi_customer` | `samples/recorded-audio/tts-*.wav` (gitignored) |
| 12 "Synthetic customer voice" clips (the Hindi questions, budgets and selections) | Bulbul, labelled "Synthetic customer voice" in the app | `bulbul:v4-flash`, `aparna_hi_customer` | `samples/recorded-audio/clip-s*-question/budget/selection.wav` (gitignored) |
| R1 (DEC-378): 12 read-back, reason and answer voice files and 3 "Synthetic customer voice" clips (Priya's question, budget and selection) | Bulbul, recorded 11 Dec 2026 | `bulbul:v4-flash`, `aparna_hi_customer` | `samples/recorded-audio/tts-*.wav`, `samples/recorded-audio/clip-r1-*.wav` (gitignored) |

Bulbul audio is stored exactly as the API returned it (base64-decoded, never transcoded, trimmed or otherwise altered). It is in a Docker image only when the build context has it (a local or hosted build); a fresh clone has none. In that case the guided demo shows the Hindi text with English beneath, and "How the demo works" says that the Hindi voice plays in Live mode and in the demo video (B9: one disclosure surface instead of a note on every line). If the device reports a LOCAL Hindi voice (`localService === true`; B8, A2), it also shows an optional "Hear it in this device's voice (not Sarvam)" button. A non-local voice is never offered, and with none there is no button. `GL_SAMPLE_AUDIO=off` hides recorded audio everywhere. A play control appears only where an audio file actually exists (A9). A clip whose audio file is absent is still usable: its recorded Saaras transcript is looked up by the clip's audio hash.

S1's answer was a synthetic Bulbul Tamil voice in B6. Since B6b it is the maintainer's own recording, and no synthetic mechanic voice is used. The only synthetic voice left is the labelled customer voice.

## Recorded takes (best-of-N, disclosed)

Mayura's output varies from call to call. For S1-S4, each Tamil->Hindi reason and answer was requested 6 times (`npm run record:samples -- --takes 6`). Each take was read back into Tamil and screened by the unchanged meaning check.
- **Automatic rule:** keep the take with the fewest check issues and no number the speaker did not say (the first such take).
- **Human choices:** three entries were chosen by hand against the Tamil source; each choice and its reason is in `take-selections.json`.

All takes are kept in `takes.json`. The kept one is marked in the manifest entry (`take_count`, `selected_of`, `selection`). The app's chip details say "Selected from 6 recorded takes".

Selection did not remove the errors that appeared in every take. They are still in the library, and the check's result on them is shown as it is:
- "tight" (இறுக்கமா) → "crack" (S3 clutch reason);
- "worn" (தேஞ்சிருக்கு) → "brake applied" (S4 brake reason);
- "don't postpone" → "don't push" (S2 answer).

GATE was not re-taken: it keeps the verbatim inversion from the B4 evaluation.

## Why the generated audio is not committed

- Sarvam AI Terms of Service v2.0, §10.2 (https://www.sarvam.ai/terms-of-service): audio Output (including voice Output) may not be sold, licensed, distributed or otherwise exploited **on a standalone basis**, and any watermark, label or other provenance signal on Output must not be removed or altered.
- Sarvam commercial licensing page (https://docs.sarvam.ai/api/getting-started/commercial-licensing): generated output may be used in products built on a paid account; reselling voices or models as a standalone product is not permitted.

Neither page mentions demos, open-source repositories or Bulbul v4 Flash specifically, so the maintainer chose the conservative path: no Bulbul audio in the public repository, every synthetic voice labelled, and audio optional at runtime. Committing generated audio will be considered only after Sarvam confirms in writing. Any Sarvam-generated audio is **not** covered by the repository licence (see [NOTICE](../NOTICE)).

Text outputs (Saaras transcripts, Mayura translations) and the maintainer's own voice recordings are committed.

## Customer lines (B8, amendment A3)

The customer Hindi lines are synthetic speech (Bulbul), never a real customer recording.
- `scripts/retake-customer-lines.ts` compares each line's recorded Saaras transcript with the scripted line by a recorded, objective rule.
- Only S1's question differed: "कभी" for "अभी".
  - Six Saaras attempts on the same audio all heard "कभी" (stt_attempt).
  - A new Bulbul generation of the scripted line was transcribed faithfully and selected: generation 2 of 2 (tts_generation).
- Every attempt and generation, the rule and the timestamps are in `samples/recorded/takes.json` (`customer_lines`) and in the manifest (`take_kind`, `take_count`, `selected_of`, `selection`).
- The app says "Synthetic customer voice. Selected from 2 recorded speech generations (the earlier one was transcribed differently)."
- Translation chips say "Selected from N recorded translation candidates".
- The full audio inventory is `docs/AUDIO-INVENTORY.md`.

## Sarvam terms re-read (B10, 30 Nov 2026)

The posture above is unchanged after a re-read of the current pages:
- Terms of Service, Version 2.0, effective 29 July 2026, §10.2: no selling, licensing, distributing or otherwise commercially exploiting audio Output on a standalone basis, and no removing or altering of watermarks, labels, disclosures or provenance signals. §9 and the EULA (last modified 22 May 2026) also forbid removing proprietary notices, labels or Sarvam's marks.
- The EULA assigns rights in generated responses to the customer. The commercial-licensing page says a production licence covers Output made while credits are consumed, and that it grants no rights to Sarvam's models, voices or trademarks. The pages disagree on precedence and on free-credit Output, which is one more reason for the conservative choice.

What follows for this repository:
- No Bulbul (or any Sarvam-generated) audio is committed or redistributed, and none is in any committed image or history (`scripts/history-scan.sh`).
- Recorded text outputs (transcripts, translations, glosses) are committed with provenance (model, mode, capture date, takes) in `samples/recorded/manifest.json`.
- Sarvam is named only functionally (README, NOTICE, How the demo works, info tips, /diag), never as an endorsement.
