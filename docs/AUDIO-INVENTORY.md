# Audio inventory (B8)

This is every audio asset the guided demo can play or feed in, what it is, whether it is in the public repository, and what the app says about it. Source of truth: `samples/recorded/manifest.json` (the `clips` and `tts` lists) and `samples/recorded/takes.json`. Captured 28–30 Nov 2026.

The rule: a voice is never presented as something it is not. The maintainer's recordings are labelled as his own voice. Synthetic speech is labelled as synthetic. If an audio file is not in this copy, the app says so; it never implies the audio exists.

## Playable and committed: the maintainer's own voice

These are the only audio files in the repository. In the guided demo, Selvam's workspace offers **"Play the Tamil recording"** next to each clip. The clip is labelled **"Original mechanic recording (maintainer's own voice)"** (தமிழ் line: "அசல் மெக்கானிக் பதிவு (பராமரிப்பாளரின் சொந்தக் குரல்)", reviewed by a native Tamil speaker, the maintainer).

| Clip | File | Duration | Scenario / step | Content |
|---|---|---|---|---|
| a1-findings | `samples/a1_mechanic_ta.m4a` | 10.6 s | S1 findings | Tanglish findings (brake pad urgent, chain, horn later) |
| s1-answer | `samples/a3_mechanic_ta.m4a` | 3.8 s | S1 answer | "பிரேக்கை உடனே மாத்தணும். ஹாரன் பிறகு பார்க்கலாம்." |
| s2-findings | `samples/s2_mechanic_ta.m4a` | 9.8 s | S2 findings | |
| s2-answer | `samples/s2_answer_ta.m4a` | 5.2 s | S2 answer | |
| s3-findings | `samples/s3_mechanic_ta.m4a` | 11.5 s | S3 findings | |
| s3-answer | `samples/s3_answer_ta.m4a` | 5.2 s | S3 answer | |
| s4-findings | `samples/s4_mechanic_ta.m4a` | 8.7 s | S4 findings | (S4 has no recorded answer) |
| r1-findings | `samples/ro/r1_technician_ta.m4a` | 12.4 s | R1 (RO) findings | Murugan: membrane urgent, spun filter later, service visit today (not yet offered, see below) |
| r1-answer | `samples/ro/r1_answer_ta.m4a` | 5.4 s | R1 (RO) answer | "மெம்பரேனை உடனே மாத்தணும். ஸ்பன் ஃபில்டர் அப்புறம் பார்க்கலாம்." (not yet offered) |

R1 (DEC-375): the two RO clips are committed, but no Saaras, Mayura or Bulbul result exists for them yet, and the three R1 customer clips (r1-question, r1-budget, r1-selection) have not been generated. The server offers an RO scene only once its findings clip is in `samples/recorded/manifest.json`, so R1 is not in the picker until `npm run record:samples -- --scenario R1` has run.

They are played through `/api/sample/clips/:id` (same origin). "Use Selvam's recorded clip" feeds the same bytes through the normal upload path.

## Not committed: synthetic customer voice (Sarvam Bulbul)

There are 12 customer lines: a question, a budget and a selection for each of S1–S4. GATE reuses S1's lines. They are synthetic speech (`bulbul:v4-flash`, speaker `aparna_hi_customer`), never a real customer recording.

- **Where the audio is:** `samples/recorded-audio/clip-s*-{question,budget,selection}.wav`, which is gitignored and not in a fresh clone.
- **What the phone shows in the guided demo:**
  - The line's Hindi text.
  - The provenance line **"Synthetic customer voice (audio not bundled)"**. Where this copy has the gitignored file, it reads instead **"Synthetic customer voice (recorded from Sarvam, this copy only)"**.
  - The line only on the screen where it fits: the question at Ask, the budget at Budget, the selection at Choose.
- **Without the file:** the recorded transcript is looked up by the clip's audio hash, so the guided demo still works in a fresh clone.
- **S1 question:**
  - The first speech generation was transcribed as "कभी" instead of "अभी" in 6 of 6 Saaras attempts.
  - A second generation was transcribed faithfully and selected.
  - The phone says **"Synthetic customer voice. Selected from 2 recorded speech generations (the earlier one was transcribed differently)."**
  - Details are in `samples/recorded/takes.json` → `customer_lines.s1-question`.

## Not committed: Hindi read-backs, reasons and answers (Sarvam Bulbul)

There are 33 TTS entries in the manifest: item reasons, answers and selection read-backs. The files are `samples/recorded-audio/tts-*.wav`, gitignored and stored exactly as returned.

- **Where the file exists locally:** it plays with the chip **"Recorded from Sarvam · Bulbul v4 Flash"**.
- **Where it does not (a fresh clone):** the phone shows the Hindi text and the note "Hindi voice from Sarvam plays in Live mode and in the demo video."

## Optional: the device's own voice (not Sarvam)

- **When it is offered:** only when the device reports a Hindi voice (`hi` or `hi-IN`) with `localService === true`. Otherwise the button is not rendered. A non-local voice is never offered and never used as a fallback.
- **Its label:** "Hear it in this device's voice (not Sarvam)".
- **Network:** the page cannot see whether an operating-system voice contacts a remote service, so the app claims nothing beyond what the `localService` flag reports.
- **Tests:**
  - `client/src/lib/browser-voice.test.ts` and `client/src/ui/provenance.test.tsx` cover the rule.
  - `scripts/b8-check.ts` ("voice") stubs a non-local and a local Hindi voice in Chromium. It asserts the button only for the local one, and zero off-origin requests in both runs.

## Live mode

This is unchanged from B3–B7:
- Hindi TTS is synthesised on request and kept in memory only (an LRU cache per case).
- Nothing is persisted for playback.
- Recording audio from the microphone stays in memory and is never stored.

## Why the generated audio is not committed

See `docs/ASSETS.md`: Sarvam Terms of Service §10.2. Bulbul audio is never committed or altered.
