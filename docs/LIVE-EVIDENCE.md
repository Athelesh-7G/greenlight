# Live-mode evidence

What was actually exercised against the real Sarvam APIs, and where the numbers come from. Every figure below is copied from a committed result file or from a run named here; nothing is estimated in this document. Spend figures are the server's or the scripts' own estimates (`server/spend.ts`, the eval scripts); they are not Sarvam invoices.

## Live runs

| When | What | Result | Source |
|---|---|---|---|
| 28 Nov 2026 | `npm run eval:b3`: the maintainer's Tamil clip through Saaras v4 (codemix and transcribe), extraction, Tamil→Hindi translation with read-back, the customer's Hindi question, budget and selection lines, the mechanic's answer, and a GL-12 probe | All stages recorded with output and latency; estimated spend 251 paise (cap 500) | `results/b3-eval.json` |
| 28 Nov 2026 | `npm run eval:answers`: 10 demo-answer phrasings through Mayura ta→hi and back hi→ta, screened by the meaning check | 10 rows ranked; estimated spend 282 paise (cap 300) | `results/answers-eval.json` |
| 28–29 Nov 2026 | `scripts/browser-check-b3.ts`: the full spoken loop in two headless Chrome processes with injected microphones (the real A1 clip and a synthetic question), real speech-to-text, translation and voice; locally and over an HTTPS tunnel | Passed (timings per step in the files) | `results/b3-latency-local.json`, `results/b3-latency-tunnel.json` |
| 29 Nov 2026 (UTC) | B8 live check of the same script | Passed | `results/b3-latency-b8-local.json` |
| 30 Nov 2026 | B9 live check of the same script (in-process Live server on port 3104) | 35/35 checks; 51 provider calls (Saaras 12, Mayura 35, Bulbul 4), estimated 624 paise, including earlier attempts of the same run that stopped on outdated script selectors | `results/b3-latency-b9.json`, `results/b9-live-usage.json` |
| 30 Nov 2026 | B10 live check of the same script, once, with no retries, after the B10 interface changes (in-process Live server on port 3104) | 35/35 checks; meaning check passed on the first translation; 16 ledger entries; 16 provider calls (Saaras 3, Mayura 10, Bulbul 3), estimated 217 paise | `results/b3-latency-b10.json`, `results/b10-live-usage.json` |
| 28–29 Nov 2026 | `npm run record:samples`: the guided-demo library recorded once from the real APIs through the app's own adapters (transcripts, translations, read-backs, glosses; 6 translation candidates per S1–S4 reason and answer) | Every entry carries its model, mode and capture time | `samples/recorded/manifest.json`, `samples/recorded/takes.json` |

Also run, without real providers:
- `scripts/restart-check.ts` restarts the Docker container mid-case: the same cookies continue, the receipt recomputes and the confirm tap succeeds. It uses tap-added items only, so there is no spend.
- `scripts/e2e-local.ts` and `scripts/browser-check.ts` run the two-role flow against stub providers.

## What the Live loop covers

- The mechanic records Tamil/Tanglish (Saaras v4, codemix) and reviews the transcript; rules turn it into rate-card items, each with the phrase it came from.
- Each reason is translated to Hindi (Mayura v1), read back into Tamil and screened by the meaning check. Prices and quantities come from templates and the rate card, never from translation.
- The customer hears the reasons in Hindi (Bulbul v4 Flash), asks a question by voice (Saaras, Hindi) and checks "What I heard" before sending.
- The question reaches Selvam in Tamil. His answer is translated, read back and checked before he can send it; an override is recorded in the ledger.
- The customer sets a budget and chooses by voice or taps. Only the green confirm tap approves. A price edit voids the approval, and a new tap is needed.

## Meaning check: observed behaviour

- **Catches:**
  - GATE keeps a real Mayura output that inverted "now" into "already" (`पहले ही`). The check holds it.
  - S2's negation "don't postpone" came out as "push मत करो". The check flags it, and Selvam must translate again, reword, or send anyway (recorded).
- **Misses**, kept in the recorded library and listed in `docs/KNOWN-LIMITS.md`:
  - S3: "tight" → "crack";
  - S4: "worn" → "brake applied";
  - S3: the spark-plug reason is muddled.

The check is a list of known patterns, not an understanding of meaning.

## Translation is not deterministic

The same Tamil sentence can come back differently from Mayura on different calls. That is why the demo library keeps 6 recorded candidates for each S1–S4 reason and answer and discloses which one was kept and why (`samples/recorded/take-selections.json`), and why the Live answer step lets Selvam translate again. In a Live run the gate can warn on the first translation and pass on a retry; the record keeps the outcome (`meaning_check` on the `ANSWER_SENT` entry).
