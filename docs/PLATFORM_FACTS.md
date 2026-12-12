# Platform facts (verified from real API calls and docs; dated)

Rules: every entry gives the date, the source (a docs URL or a real API response in `results/`), and any disagreement with PLAN. Measured numbers come only from `results/smoke-b0.json` (run 2, the canonical B0 run) and `results/smoke-b0-run1.json` (run 1, kept to show run-to-run variation), both written by `scripts/smoke-sarvam.ts`.

The Sarvam docs MCP server was not connected (DEC-04). The docs were read on 2026-11-28 from:
- D1 https://docs.sarvam.ai/llms.txt (index)
- D2 https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
- D3 https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras
- D4 https://docs.sarvam.ai/api-reference-docs/text/translate
- D5 https://docs.sarvam.ai/api/api-guides-tutorials/models/mayura
- D6 https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
- D7 https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul
- D8 https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices
- D9 https://docs.sarvam.ai/api/getting-started/errors-troubleshooting

## 1. Common

| Fact | Date | Source | vs PLAN |
|---|---|---|---|
| Auth header is `api-subscription-key`; auth failures return **403**, not 401 | 2026-11-28 | D2, D6, D9 | agrees (9.2) |
| Error body is `{"error": {"message", "code", "request_id"}}`; 402 = `insufficient_quota_error` ("No credits available", do not retry) | 2026-11-28 | D9 | agrees (9.2). 402 is listed only in D9, not in the endpoint references |
| 429 has several codes: `rate_limit_exceeded_error`, `model_rate_limit_exceeded_error` (honour Retry-After), `seat_budget_exhausted_error` (top-up needed; retry will not clear it), `audio_duration_busy_error` | 2026-11-28 | D9 | PLAN retries every 429 up to 2 times; `seat_budget_exhausted_error` retries are wasted (bounded at 2). Refine in B5 by reading `error.code` [VERIFY] |
| D9 recommends retrying 429, 500, 502 and 503; PLAN retries only 429/503 and timeouts | 2026-11-28 | D9 | we follow PLAN 9.2 (fewer paid calls, fail safe); DEC-12 |

## 2. Speech-to-text (Saaras)

| Fact | Date | Source | vs PLAN |
|---|---|---|---|
| `POST https://api.sarvam.ai/speech-to-text`, multipart/form-data | 2026-11-28 | D2; live 200 in smoke-b0.json | agrees |
| Fields: `file`, `model` (`saaras:v4` default and recommended, `saaras:v3` legacy), `mode` (`transcribe` default, `translate`, `verbatim`, `translit`, `codemix`), `language_code` (optional; omitted or `unknown` = auto-detect; `ta-IN`, `hi-IN`, …), `keyterms`, `timestamp_granularity` (`word`/`segment`), `with_timestamps` (to be deprecated), `input_audio_codec` (PCM only) | 2026-11-28 | D2, D3 | agrees |
| `keyterms`: one form field holding a JSON-encoded array; up to 50 terms, each ≤ 64 chars; **only with `saaras:v4`**; biases recognition, does not force a term; do not use the old `keyterm`/`hotwords` fields | 2026-11-28 | D2, D3 | agrees (9.1) |
| Outgoing multipart field names actually sent: `file, model, mode, language_code, keyterms` (auto-detect run: `file, model, mode, keyterms`); 19 keyterms | 2026-11-28 | smoke-b0.json `stages[].params.multipart_fields` | proves keyterms was sent (9.1) |
| REST max audio 30 s; longer audio needs the Batch API (≤ 2 h) | 2026-11-28 | D2, D3 | agrees (≤30 s) |
| Formats include WAV, MP3, AAC, M4A, MP4, OGG, OPUS, FLAC, WebM. **M4A (AAC, sent as `audio/mp4`) accepted live**; the 10.6 s B0 clip returned 200 | 2026-11-28 | D3; smoke-b0.json | – |
| Response: `request_id`, `transcript`, `language_code`, `language_probability`. Live: `language_probability` is **null** when `language_code` is sent, and **1** when it is omitted | 2026-11-28 | D2 (D3 says "always present"; live behaviour matches D2) | agrees (9.3: not an accuracy gate) |
| Validation errors are 400, not 422 | 2026-11-28 | D9 | – |
| Diarization not available on REST | 2026-11-28 | D2 | – |
| Same clip, same parameters: transcripts were identical in run 1 and run 2 | 2026-11-28 | smoke-b0.json vs smoke-b0-run1.json | – |

### 2.1 Transcripts of `samples/a1_mechanic_ta.m4a` (language_code ta-IN, keyterms sent)

| mode | transcript |
|---|---|
| transcribe | அண்ணா, ஃபிரண்ட் பிரேக் பேட் ரொம்ப தேஞ்சிருக்கு, இதை அர்ஜெண்ட் மாற்றணும். செயின் லூசாக இருக்கு, செயின் செட் மாற்றினா ரொம்ப நல்லது. ஹாரன் ஒர்க் ஆகல, அதை அப்புறம் பார்த்துக்கலாம். |
| codemix | அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு. இதை urgent மாற்றணும். chain loose-ஆக இருக்கு. chain set மாற்றினா ரொம்ப நல்லது. horn work ஆகல. அதை அப்புறம் பார்த்துக்கலாம். |
| auto-detect (no language_code, mode transcribe) | identical to transcribe; detected `ta-IN`, `language_probability` 1 |

### 2.2 Recommended STT mode (based only on the two transcripts): **codemix** (provisional, DEC-13)
- **English part names.** codemix keeps them in Latin script exactly as spoken: "front brake pad", "chain set", "chain", "horn", plus "urgent", "loose", "work". transcribe writes them in Tamil script: ஃபிரண்ட் பிரேக் பேட், செயின் செட், ஹாரன், அர்ஜெண்ட், லூசாக, ஒர்க். The Latin forms match the rate-card English keys and aliases directly (Appendix A), so lookup and GL-17 source-phrase matching need no transliteration. The Tamil-script forms match only the Tamil aliases (பிரேக் பேட், செயின், ஹாரன்), and ஃபிரண்ட் is not in any alias list yet.
- **Tamil words.** Both modes produce the same Tamil words: அண்ணா, ரொம்ப தேஞ்சிருக்கு, இதை … மாற்றணும், இருக்கு, மாற்றினா ரொம்ப நல்லது, ஆகல, அதை அப்புறம் பார்த்துக்கலாம். codemix splits the text into more sentences (". " where transcribe uses ", ").
- **Both are faithful** to what the user recorded, as far as can be checked without a native review [VERIFY: user validates Tamil].
- **Caveat that crosses stages (not part of the mode choice):** Mayura translated the codemix transcript **worse** than the transcribe transcript (section 3.2). Before B2 freezes the pipeline, decide between: codemix for STT and translating it anyway; transcribe for everything; or codemix for extraction and display plus the transcribe text for translation (two STT calls). Open item [VERIFY].

## 3. Translation (Mayura)

| Fact | Date | Source | vs PLAN |
|---|---|---|---|
| `POST https://api.sarvam.ai/translate`, JSON | 2026-11-28 | D4; live 200 | agrees |
| Body: `input`, `source_language_code` (`auto` allowed with mayura:v1), `target_language_code`, `model` (`mayura:v1`, `sarvam-translate:v1`; no default documented, so always set it), `mode` (`formal` default, `modern-colloquial`, `classic-colloquial`, `code-mixed`; all four on mayura:v1; sarvam-translate supports formal only), `speaker_gender` (`Male`/`Female`), `output_script` (`roman`, `fully-native`, `spoken-form-in-native`; default null), `numerals_format` (`international` default, `native`) | 2026-11-28 | D4 | agrees; `speaker_gender` and `output_script` were not in PLAN |
| `mayura:v1` input cap 1,000 characters per request (sarvam-translate:v1: 2,000); mayura:v1 covers 11 languages including ta, hi, en | 2026-11-28 | D4, D5 | agrees (9.1) |
| Response: `request_id`, `translated_text`, `source_language_code` | 2026-11-28 | D4; live | – |
| Output is **not deterministic**: identical requests gave different A1 and A2 outputs in run 1 and run 2 | 2026-11-28 | smoke-b0.json vs smoke-b0-run1.json | the UI must show the translation that was actually sent, stored in the ledger (later steps) |
| Hindi output from both modes is **Hinglish with Latin-script English words** ("front brake pad", "change", "urgently") | 2026-11-28 | smoke-b0.json | how Bulbul voices Latin words in Hindi is untested [VERIFY in B3]; `output_script` may help |

### 3.1 Outputs (run 2 = smoke-b0.json; all calls used `speaker_gender: "Male"`, DEC-08)

| Input | modern-colloquial | code-mixed |
|---|---|---|
| A1 transcribe (ta→hi) | यार, front brake pad ख़राब हो गया है, इसे immediately change करवाना है। Chain loose है, और chain change करना best रहेगा। Horn काम नहीं कर रहा है, हम इसे बाद में check करेंगे। | यार, front brake pad बहुत worn out है, इसे urgently change करना पड़ेगा। Chain loose है, और chain change करना best रहेगा। Horn काम नहीं कर रहा है, तो हम इसे बाद में देखेंगे। |
| A1 codemix (ta→hi) | Broken front brake pad है। यह immediately change होना चाहिए। Chain loose है। Worn या damaged chains replace करना भी एक अच्छा idea है। Horns काम नहीं करते। हम इसे बाद में देख सकते हैं। | Broken front brake pad है। यह immediately change होना चाहिए। Chain loose है। Worn या damaged chains replace करना भी एक अच्छा idea है। Horns काम नहीं करते। हम इसे बाद में देख सकते हैं। |
| A2 (hi→ta) | நீங்க இப்பவே brake மாத்தணுமா? அப்பறம் horns-அ அப்பறமா மாத்த முடியுமா? | இப்போ brake மாத்தணுமா? அப்பறம் horns-அ அப்பறமா மாத்த முடியுமா? |
| A3 (ta→hi) | आप break पहले ही change कर सकते हैं। हम horn बाद में देख सकते हैं। | अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं। |

Run 1 differed only in: A1 transcribe modern-colloquial began "Bro," and ended "तो हम इसे बाद में देखेंगे।"; A1 transcribe code-mixed said "और इसे new से replace करना best रहेगा" and "हम इसे बाद में check करेंगे"; A1 codemix code-mixed said "Horn काम नहीं कर रहा है।"; A2 code-mixed began "நீங்க இப்பவே". A3 was identical in both runs.

### 3.2 Meaning errors noted (my reading; needs native Hindi and Tamil validation [VERIFY])
- **A3 modern-colloquial (both runs): meaning error.** "आप break पहले ही change कर सकते हैं" means "you can already change the *break*". The instruction to change the brake **now** has become a permission, and brake is spelled "break". code-mixed is correct: "अभी brake change कर दीजिए" ("change the brake now"), matching the expected draft "ब्रेक अभी बदल दीजिए".
- **A1 from the codemix transcript (both modes): meaning drift.** "ரொம்ப தேஞ்சிருக்கு" (badly worn) became "Broken". The specific "changing the chain set would be good" became the generic "replacing worn or damaged chains is also a good idea", which adds "worn or damaged" that the mechanic did not say. "horn work ஆகல" became the generic "Horns काम नहीं करते" ("horns don't work") in both run 2 outputs.
- **A1 from the transcribe transcript:** closer to the meaning. code-mixed keeps "बहुत worn out" and "urgently". modern-colloquial weakens "worn" to "ख़राब हो गया है" (gone bad). Both drop "set" from "chain set". "அண்ணா" (Anna, a respectful address) became "यार"/"Bro", which is too casual for a customer [VERIFY register].
- **A2 (both modes):** understandable. "ज़रूरी है क्या" (is it necessary) became "மாத்தணுமா" (must it be changed?). "horns" is plural, and "அப்பறம் … அப்பறமா" repeats "later". The expected draft was "பிரேக்கை இப்போதே மாற்ற வேண்டுமா? ஹாரனை பிறகு மாற்றலாமா?".

### 3.3 Mayura mode comparison and recommendation: **code-mixed** for ta↔hi (provisional, DEC-14)
code-mixed produced no meaning error on A2 or A3 and kept "worn out" and "urgently" for A1. modern-colloquial reproduced the A3 error in both runs. Both modes are weak on the Latin-script codemix transcript. Native-speaker validation is still required.

## 4. Text-to-speech (Bulbul)

| Fact | Date | Source | vs PLAN / prompt |
|---|---|---|---|
| `POST https://api.sarvam.ai/text-to-speech`, JSON; body field for the language is **`language_code`** (not `target_language_code`) | 2026-11-28 | D6; live 200 with `language_code` | **differs from the B0 prompt's recollection**; DEC-06 |
| Body: `text` (1–2,500 chars REST), `language_code` (11 languages incl. hi-IN, ta-IN), `model` (`bulbul:v3` **default when omitted**, `bulbul:v4-flash`), `speaker` (case-sensitive), `pace` 0.5–2.0 (default 1.0), `pitch` −0.5–0.5, `loudness` 0.1–2.5, `temperature` 0.01–1.0 (default 0.6), `speech_sample_rate` (default 22050), `enable_preprocessing`, `output_audio_codec` (default wav), `dict_id` | 2026-11-28 | D6, D7 | agrees with 9.1 (always set model; ≤ 2,500 chars; pace 0.5–2.0) |
| Default speaker on v4-flash is `shubh_enhi_ads`; a speaker that does not match the model returns 400 | 2026-11-28 | D6 | agrees (9.1: always set speaker) |
| Response: `request_id`, `audios` (list of base64 strings; WAV by default). Live: 1 item, RIFF/WAVE | 2026-11-28 | D6; live | – |
| `shubh_hi_customer`, `ritu_hi_customer`, `aparna_hi_customer` **exist** on bulbul:v4-flash (Hindi has 116 personas) | 2026-11-28 | D8; all three returned 200 live | confirms 9.1 [REPORTED] names |
| Tamil v4-flash personas: `aravind_ta_ads`, `aravind_ta_suspense`, `gokul_ta_narration`, `vijay_ta_narration` (no Tamil "customer" persona) | 2026-11-28 | D8 | B0 used `gokul_ta_narration` (DEC-16) |
| **`pace` works on v4-flash:** pace 0.8 gave longer audio than pace 1.0 for the same text and speaker in both runs | 2026-11-28 | smoke-b0.json and smoke-b0-run1.json `pace_test` (`slower_audio_is_longer: true`) | agrees (Slower control) |
| Output length varies between runs for identical requests (sampling `temperature`) | 2026-11-28 | `tts_outputs[].duration_s` in the two results files | – |

### 4.1 Speaker findings
Generated files (git-ignored, `out/`): `tts_hi_shubh_hi_customer.wav`, `tts_hi_ritu_hi_customer.wav`, `tts_hi_aparna_hi_customer.wav` (same read-back sentence), `tts_hi_ritu_hi_customer_pace0.8.wav`, `answer_hi.wav` (A3 code-mixed translation, provisional speaker ritu_hi_customer), `tts_ta.wav` (gokul_ta_narration). Sizes and durations are in `results/smoke-b0.json` → `tts_outputs`. **The final Hindi voice is chosen by the user by listening; nothing is chosen yet** [VERIFY].

## 5. HTTPS tunnel (phone microphone path)

| Fact | Date | Source |
|---|---|---|
| `cloudflared` 2026.11.2 (Homebrew) is installed; `cloudflared tunnel --url http://localhost:3000` gives a `https://<words>.trycloudflare.com` quick tunnel; it registered at edge `bom03` over QUIC; all connectivity pre-checks PASS | 2026-11-28 | `scripts/tunnel.sh --verify` output |
| First verify attempt: tunnel up, but `curl: (6) Could not resolve host: <name>.trycloudflare.com`. The local resolver cached the early "not found" answer for the brand-new hostname | 2026-11-28 | same |
| Fix: the verify mode waits 5 s, then resolves through Cloudflare DNS-over-HTTPS (`curl --doh-url`). Second attempt: `GET https://…trycloudflare.com/api/health -> {"status":"ok",…}`, **TUNNEL VERIFY PASSED** | 2026-11-28 | same |
| iPhone test of `/diag/mic` over the tunnel: **not yet done** (needs the user's phone) | – | [VERIFY] |

## 6. Not verified yet
- Prices (PLAN 9.1 [REPORTED]): not re-read; no cost figure may be published until `scripts/cost.ts` exists.
- Rate limits (RPM): D2 links to the pricing page, which was not read.
- How Bulbul pronounces Latin-script English inside Hindi text (relevant if code-mixed Mayura output is spoken).

## 7. Number words (B1, `src/render/numbers.ts`)

### 7.1 Hindi 1-99: checked against a published list
| Fact | Date | Source |
|---|---|---|
| Hindi cardinal words 1-99 (Devanagari) taken from https://beelinguapp.com/blog/how-to-count-from-1-to-100-in-hindi (HTTP 200), kept verbatim in `src/render/hindi-numbers-source.ts` | 2026-11-28 | fetched page |
| Tried first, without a usable list: en.wiktionary.org/wiki/Appendix:Hindi_numbers (404); learning-hindi.com numbers page (404); blogs.transparent.com/hindi/hindi-numbers-1-100/ (504 twice); en.wikipedia.org/wiki/Hindustani_numerals (200, but romanised only) | 2026-11-28 | fetch results |
| `numbers.test.ts` asserts that all of 1-99 equal the source except 4 documented deviations: **5** पाँच (page: पांच; the B1 prompt and PLAN 9.4 expect पाँच), **38** अड़तीस (page: अढ़तीस, but the page's own 48 and 68 use ड़), **49** उनचास (page text "उनचाas" contains Latin letters), **75** पचहत्तर (page: पचहतर, but its own 76 and 77 end in -हत्तर) | 2026-11-28 | test |
| Kept from the source although other spellings exist: 29 उन्तीस (also written उनतीस) | 2026-11-28 | – |
| The PLAN 9.4 rows (120, 250, 450, 480, 570, 600, 700, 820) match exactly in Hindi | 2026-11-28 | test |
| Hindi number words reviewed by a native Hindi speaker | – | – |

### 7.2 Tamil: reviewed by a native Tamil speaker (the maintainer)
- The PLAN 9.4 rows match the B1 expectations exactly: நூற்று இருபது, இருநூற்று ஐம்பது, நானூற்று ஐம்பது, நானூற்று எண்பது, ஐநூற்று எழுபது, அறுநூறு, எழுநூறு, எண்ணூற்று இருபது.
- Composition rules:
  - Hundreds use the sandhi forms when more follows: நூற்று, இருநூற்று, முந்நூற்று, நானூற்று, ஐநூற்று, அறுநூற்று, எழுநூற்று, எண்ணூற்று, தொள்ளாயிரத்து.
  - Thousands use the *-ஆயிரம் forms (ஆயிரம், இரண்டாயிரம், மூவாயிரம் …), which become *-ஆயிரத்து when more follows.
  - Tens before units are joined as separate words: இருபத்து ஒன்று, not the merged இருபத்தொன்று.
- No external source was used for Tamil; the values were reviewed by a native Tamil speaker (the maintainer).
- The quantity word எண்ணம் and the Hindi नग in templates were reviewed with the strings.

### 7.3 Engine property
For each of hi, ta and en, every amount 0-99,999 gives a distinct word string, so the spoken amount is unambiguous. This is tested.

## 8. B3 speech loop (measured with the real APIs, 2026-11-28)

Sources: `results/b3-eval.json` (`npm run eval:b3` plus `--probes`; estimated 251 paise in total), `results/b3-latency-local.json` and `results/b3-latency-tunnel.json` (`scripts/browser-check-b3.ts`). Synthetic audio is Bulbul output and is labelled as such in the results file.

### 8.1 Recommended settings (`config/speech.json`)
| Setting | Choice | Evidence |
|---|---|---|
| Mechanic display STT | saaras:v4 codemix, ta-IN, **no keyterms** | With the 50 rate-card keyterms, codemix heard "Headlight bulb work ஆகல" instead of "horn work ஆகல" in 2 of 2 calls. Without keyterms: "horn work ஆகல" (DEC-60) |
| Translation source | parallel saaras:v4 **transcribe**, ta-IN, with keyterms | Transcribe heard "ஹார்ன்" correctly in 2 of 2 calls, and its text translated more faithfully (DEC-61) |
| Customer STT | saaras:v4 transcribe, **auto-detect** | A2/A4/A5 synthetic Hindi: detected hi-IN (p=1), same transcripts as forced hi-IN; the Tamil clip was detected as ta-IN (DEC-62) |
| Customer mode | transcribe | codemix was not better for Hindi item names (A5 identical; A4 gave "₹700" vs "700 रुपये"; both parse to 70000 paise) |
| Translation | mayura:v1 code-mixed, speaker_gender Male | Still inverts some meanings (8.3) |

### 8.2 What the providers did
- **Forced language_code translates.** saaras:v4 with `language_code=hi-IN` turned the Tamil A1 clip into fluent Hindi. A wrong language is only detectable with auto-detect.
- **Silence becomes "yes".** 11 s of silence (headless Chrome's fake device) was transcribed as "ஆமாம்" (DEC-73).
- **The transcript varies with the container.** The A1 clip re-encoded by Chrome's MediaRecorder (WebM/Opus) gave codemix "ஆனால் work ஆகல" ("but work…") for "horn work ஆகல". The matcher sent it to Needs attention rather than dropping it.
- **Chrome's `audio/mp4` is Opus-in-MP4** with a broken duration header (afinfo reports ~900,000 s), hence the MIME order in DEC-69.
- **The Cloudflare quick tunnel buffers SSE completely.** The headers arrive but no event does, not even the 15 s heartbeat; localhost streams at once. The client falls back to 2 s polling (DEC-68).
- **Headless Chrome's file-backed fake microphone gives silence** (level 0.00), so the browser check injects a WebAudio stream instead (DEC-71).

### 8.3 Translation quality (my reading; native validation still needed [VERIFY])
- **A1 reasons from the transcribe source (B3):**
  - "Front brake pad खराब हो गया है और उसे immediately replace करना ज़रूरी है"
  - "Chain loose है, एक chain set better रहेगा"
  - "Horn काम नहीं कर रहा है, हम इसे बाद में देखेंगे"

  Faithful. Note that "एक" here is the article "a", which the number guard correctly does not count.
- **A1 reasons from the codemix source:**
  - "Front brake pad worn हो गया है। यह urgent है कि हम" (truncated)
  - "Chain replace करना एक major service है।" (invented)
- **A3 answer:** "आप brake पहले ही change कर सकते हैं" ("you can already change the brake"). This is a **meaning inversion even in code-mixed mode**, seen in the B3 eval and in both browser-check runs; in B0, code-mixed got it right once. The back-translation preview made it visible: "நீங்க brake-அ முன்னாடியே மாத்திக்கலாம்" (DEC-63).
- **A2 question (hi->ta):** "நீங்க இப்பவே brake மாத்தணுமா? அப்பறம் horn-அ அப்பறமா மாத்த முடியுமா?" Understandable; the plural is now fixed by normalisation.

### 8.4 Latency (tap to updated view, headless Chrome)
| Action | localhost | HTTPS tunnel |
|---|---:|---:|
| budget | 10 ms | 108 ms |
| selection (create snapshot) | 17 / 13 ms | 86 / 131 ms |
| confirm | 9 / 9 ms | 171 / 166 ms |
| read-back audio ready (TTS, from Review) | 2108 ms | 3589 ms |
| mechanic send (with reason translation) | 1418 ms | 1695 ms |
| mechanic answer send (after preview) | 10 ms | 103 ms |

Not measured on a real iPhone. Updates across devices over the tunnel arrive by 2 s polling (DEC-68).

## 9. B4: demo answer phrasings and the receipt path (2026-11-28)

Sources: `results/answers-eval.json` (`npm run eval:answers`, then `--rescore` and `--repeat-top 3`; estimated 282 paise in total, cap 300), `results/b3-latency-local.json` and `results/b3-latency-tunnel.json` (the B4 runs of `scripts/browser-check-b3.ts`).

### 9.1 Mayura code-mixed is not deterministic
- The same Tamil text, `பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்.`, went to mayura:v1 code-mixed (speaker_gender Male) 3 times in one evaluation. It came back as "आप brake पहले ही change कर सकते हैं…" ("you can already change") twice and as "अभी brake change कर दीजिए। हम horn बाद में देख सकते हैं।" once. (Two of the three calls were the "with vocative" variant; the vocative is stripped before sending, so the sent text was identical: `sent_text` in the results file.)
- The Tanglish phrasing `Brake-ஐ இப்பவே change பண்ணிடுங்க. Horn-ஐ அப்புறம் பார்த்துக்கலாம்.` gave the same Hindi in 2 of 2 runs: "Brake - इसे अभी change करो। हम horn को बाद में देखेंगे।"
- Other phrasings produced: invented content ("Brake fail होने वाले हैं", "Brake का time ख़त्म हो गया है"), a wrong verb ("अब brake लगाओ", "apply the brake"), and a dropped "later" ("Horn बज जाएगा"). Full table: `results/answers-eval.json`.
- The meaning check is code only (`src/understand/answer-meaning.ts`): a now/immediately word and a change verb in the brake sentence, no already/earlier form, both item names, and a later word. A pass is a screening result, not a quality claim. A native speaker must read the outputs [VERIFY].

### 9.2 Receipt path latency (headless Chrome; same runs as the B3 loop)
| Action | localhost | HTTPS tunnel |
|---|---:|---:|
| budget | 12 ms | 124 ms |
| selection (create snapshot) | 10 / 14 ms | 231 / 219 ms |
| confirm | 9 / 10 ms | 217 / 632 ms |
| read-back audio ready | 2707 ms | 3710 ms |
| mechanic send (with reason translation) | 1500 ms | 1684 ms |
| mechanic answer send (after preview) | 10 ms | 130 ms |

The receipt, download and /verify steps were checked for correctness, not timed. The browser computes the /verify hashes with WebCrypto; the seed record has 12 entries and a live case had 18.

### 9.3 Browser facts used by B4
- Headless Chrome saves a blob download to the directory set by CDP `Browser.setDownloadBehavior`. The check reads the file and verifies it in /verify.
- Observed: in Chrome a closed `<details>` keeps its content out of `innerText` (browser-check step 28). The technical details are also rendered in a print-only block, on the assumption that a closed `<details>` stays collapsed when printed. Print output was not checked [VERIFY].

## 10. B5 (2026-11-29)

### 10.1 The B4 typed-run failure (DEC-91)
- Case ledger (typed turn, 2026-11-28 17:30:05-15 UTC): three parallel mayura:v1 calls failed with fetch errors that were not timeouts, after 5047 ms, 5011 ms and 10014 ms (the configured timeout was 30 s). The sent texts were the mechanic's corrected Tamil phrases. `data/usage.jsonl` shows mayura:v1 and bulbul:v4-flash calls succeeding at 17:32-17:36.
- The underlying error code was not logged then, so it **cannot be determined**. The client now logs `cause=<code>` (for example ENOTFOUND, EAI_AGAIN, UND_ERR_CONNECT_TIMEOUT) and retries a connection error once.

### 10.2 Live meaning gate (browser check run 2, over the Cloudflare tunnel)
- Answer "பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்." → mayura:v1 code-mixed again gave "आप brake पहले ही change कर सकते हैं। हम horn बाद में देख सकते हैं।"; Tamil read-back: "நீங்க brake-அ beforehand மாத்திக்கலாம். நம்ம horn-அ அப்பறமா observe பண்ணலாம்." The gate showed inversion, urgency lost and read-back urgency lost, and kept Send disabled (out/b3/4-garage-preview.png, git-ignored). "beforehand" was then added to the Tamil "already" list (DEC-98).
- In live run 1 (localhost) the same sentence translated correctly ("अभी brake change कर दीजिए…"), and the gate passed. This matches DEC-87: the output varies between calls.
- Reason Tamil check seen live: "Chain loose है, chain set change कर दीजिए तो better रहेगा" → "Slight chain slack, chain set-ல work பண்ணணும்". The meaning is preserved and the gate passed.

### 10.3 Latency (browser check run 1, localhost, headless Chrome)
| Action | ms |
|---|---:|
| budget | 11 |
| selection | 12 / 13 |
| confirm | 8 / 9 |
| read-back audio ready | 2415 |
| mechanic send (with reason translation) | 1442 |
| mechanic answer send (after preview) | 17 |

Source: results/b3-latency-local.json (run 1 wrote it before the receipt steps). Run 2 over the tunnel stopped before writing timings, so results/b3-latency-tunnel.json is still the B4 run.

### 10.4 Accessibility and layout (scripts/screens.ts, stub providers)
- axe-core 4.14.1 on 38 screens (390x844 and 1440x900): 0 violations of any impact in the final round (round 1: 3 moderate "page-has-heading-one", fixed). Results: docs/screens/axe.json.
- No horizontal overflow at 320 px on the landing page, /verify, garage findings, or customer findings, review and receipt.

## 11. Telugu voice (DEC-371, 2026-12-11)
| Fact | Checked | Source | Note |
|---|---|---|---|
| Bulbul `bulbul:v3` and `bulbul:v4-flash` accept `te-IN`; v4-flash has dedicated Telugu personas | 2026-12-11 | docs.sarvam.ai/api/getting-started/models/bulbul (Language Support table) | persona names are on the voices page |
| v4-flash Telugu personas: `kavitha_te_conversation`, `kavitha_te_narration`, `pooja_te_conversation`, `tarun_te_narration` | 2026-12-10 | docs.sarvam.ai TTS voices page (as recorded in the upgrade plan) | `kavitha_te_conversation` returned 200 live on 2026-12-11 |
| Saaras v4 accepts `language_code: te-IN` (transcribe mode) and reports `te-IN` | 2026-12-11 | one live call (lane note telugu-voice-smoke.md) | clean synthetic audio only |
