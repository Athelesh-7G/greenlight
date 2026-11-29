# Assets: what is in this repository, where it came from, and what is not

All data is synthetic: no real customer, vehicle or garage. Everything below was captured on 28–29 Nov 2026.

## Committed

| Asset | Source | Model / tool | Notes |
|---|---|---|---|
| `samples/a1_mechanic_ta.m4a` | The maintainer's own voice (Tanglish findings, Appendix A1) | iPhone recording | Consented demo fixture (PLAN 7.4) |
| `samples/s2_mechanic_ta.m4a`, `samples/s2_answer_ta.m4a` | The maintainer's own voice (S2 findings and answer) | iPhone recording | |
| `samples/s3_mechanic_ta.m4a`, `samples/s3_answer_ta.m4a` | The maintainer's own voice (S3) | iPhone recording | |
| `samples/s4_mechanic_ta.m4a` | The maintainer's own voice (S4) | iPhone recording | |
| `samples/scenarios/*.json` | Written for this project | | S1–S4, GATE. Hindi customer lines are drafts (native check pending) |
| `samples/recorded/manifest.json` | Real Sarvam **text** outputs recorded once by `npm run record:samples` through the app's own adapters | Saaras v4 (`saaras:v4`, codemix and transcribe), Mayura v1 (`mayura:v1`, code-mixed) | Transcripts, translations, back-translations and English glosses; Bulbul entries list only text, voice, file name and hash. The GATE scenario's two translations were imported verbatim from `results/answers-eval.json` (the B4 eval run of 28 Nov 2026, row `a3`); the stored Hindi is the output after Greenlight's item-name normalisation (DEC-56), as that eval kept it |
| `samples/receipt-seed.json` | `npm run trace` (synthetic seed) | Greenlight's own code | |

## Not committed (generated audio)

| Asset | Source | Model | Where |
|---|---|---|---|
| 34 read-back, reason and answer voice files | Sarvam Bulbul text-to-speech, recorded once through the app | `bulbul:v4-flash`, speaker `aparna_hi_customer` | `samples/recorded-audio/tts-*.wav` (gitignored) |
| 12 "Synthetic customer voice" clips (the Hindi questions, budgets and selections) | Bulbul, labelled "Synthetic customer voice" in the app | `bulbul:v4-flash`, `aparna_hi_customer` | `samples/recorded-audio/clip-s*-question/budget/selection.wav` (gitignored) |
| 1 "Synthetic mechanic voice" clip (S1 answer; no maintainer recording of it exists) | Bulbul, labelled "Synthetic mechanic voice" | `bulbul:v4-flash`, `gokul_ta_narration` | `samples/recorded-audio/clip-s1-answer.wav` (gitignored) |

Bulbul audio is stored exactly as the API returned it (base64-decoded, never transcoded, trimmed or otherwise altered). It is in a Docker image only when the build context has it (a local or hosted build); a fresh clone has none. In that case Sample mode shows the Hindi text with "Hindi voice from Sarvam plays in Live mode and in the demo video" and, if the device has a Hindi voice, an optional "Hear it (browser voice, on-device, not Sarvam)" button. `GL_SAMPLE_AUDIO=off` hides recorded audio everywhere. A clip whose audio file is absent is still usable: its recorded Saaras transcript is looked up by the clip's audio hash.

## Why the generated audio is not committed

- Sarvam AI Terms of Service v2.0, §10.2 (https://www.sarvam.ai/terms-of-service): audio Output (including voice Output) may not be sold, licensed, distributed or otherwise exploited **on a standalone basis**, and any watermark, label or other provenance signal on Output must not be removed or altered.
- Sarvam commercial licensing page (https://docs.sarvam.ai/api/getting-started/commercial-licensing): generated output may be used in products built on a paid account; reselling voices or models as a standalone product is not permitted.

Neither page mentions demos, open-source repositories or Bulbul v4 Flash specifically, so the maintainer chose the conservative path: no Bulbul audio in the public repository, every synthetic voice labelled, and audio optional at runtime. Committing generated audio will be considered only after Sarvam confirms in writing. Any Sarvam-generated audio is **not** covered by the repository licence (see the NOTICE in `LICENSE`).

Text outputs (Saaras transcripts, Mayura translations) and the maintainer's own voice recordings are committed.
