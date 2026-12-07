# Known limits

What Greenlight does not do, or does not do well yet. Each limit is stated as plainly as we can. Where the limit is visible in the repository, the file or check that shows it is named.

## The record
- **Tail truncation cannot be detected on its own.** The record is a hash chain. A changed, moved, added or removed *middle* entry fails `/verify`. Removing the *newest* entries leaves a shorter chain that is still valid. It can be detected only against an external reference: the fingerprint (record code) shown on the receipt at the time, which `/verify?code=` compares.
- **The record does not prove identity.** It shows that the confirm tap came through the customer's link (an HttpOnly cookie session), not who held the phone.
- **It is not a bill, a contract or proof of payment.** It records what was explained and approved.
- **Anyone with full file access could rewrite the whole chain.** The chain shows tampering, it does not prevent it. The only defence against a rewrite is a fingerprint someone kept from before.

## Speech recognition and translation
- **Mayura (translation) is not deterministic and can be wrong in ways the meaning check misses.** The recorded library keeps real cases. The automatic check is a list of known patterns, not an understanding of meaning; on these it did not warn, or not for this reason:
  - S3 clutch reason: "tight" (இறுக்கமா) became "crack".
  - S4 brake reason: "worn" (தேஞ்சிருக்கு) became "brake applied".
  - S3 spark-plug reason: the translated reason is muddled.
- **A translation can add words the mechanic never said (7 Dec 2026).** In a synthetic Live test, Selvam's reviewed Tamil answer ("Yes, it must be changed today, it is very urgent") was clean, but the Hindi preview carried a garbled phrase ("प्रेमालर देवरा सागरदे बटर") and the Tamil read-back a Tanglish phrase meaning "better to die than to live like this". He caught it in the read-back and discarded the draft; the retry was clean. The automatic check had passed it. The code shows that an answer's translation input is exactly the text he reviewed (the hidden second transcript is never used for answers), so the phrase entered at or after the Mayura translation; no stored copy of that preview exists (previews are kept in memory only), so this is not reproduced. Deterministic screens added afterwards (DEC-172: sensitive wording per concept, added content, romanised Tamil or Tamil letters in the output, and source consistency) flag both phrases as he reported them (tests use them as fixtures), and reduce but do not remove the risk: a garbled insertion without a listed word, extra length or foreign script would still pass. The Tamil read-back and Deepak's explicit confirmation remain the safeguards.
- **An override caused by the new screens is recorded without its reason.** The sent answer's record says `override`, but its issue list can name only the original seven kinds (the engine's record schema is frozen; DEC-173).
- **The translation risk screens use fixed thresholds** (DEC-172, DEC-180): added content is flagged only when the Hindi or the Tamil read-back has more than 2.0 times the letters of what Selvam said and at least 25 more; the source-consistency screen at a word ratio above 1.5 with at least 3 words of difference. They were calibrated on 48 real pairs; an inserted phrase shorter than that passes the length screen (the 7 Dec incident did: it is caught by the sensitive-wording and script-leak screens).
- **Every reason's Tamil check costs a translation call** (DEC-184): about one Mayura call per reason, automatically, up to 500 Hindi characters; a longer reason shows "Tamil check unavailable · Retry".
- **The meaning check is a list of known patterns.** It can pass a changed action verb, for example "change" rendered as "repair"; the speaker must catch that in the Tamil read-back before sending.
- **Cases the check does catch.** S2's answer: the negation "don't postpone" came out as "push मत करो". The meaning check flags it, and Selvam has to translate again, reword, or send anyway; an override is recorded. GATE keeps a real inversion ("already" for "now") from the B4 evaluation.
- **Saaras (speech-to-text) mishears.** Recorded examples:
  - S3: "ஓட்டலாம்" (can ride) was heard as "hotel".
  - S2: "Battery" was dropped.
  - S1's synthetic customer question: "अभी" (now) was heard as "कभी" in 6 of 6 attempts on the first generation.
  Every transcript is shown to its speaker for correction before it is used (Selvam reviews Tamil; Deepak checks "What I heard").
- **No accuracy claim is made** for any model or language.
- **The mechanic's language is configured (Tamil), not detected.** The customer's language is detected, and unsupported languages are refused.
- **Selvam's own answer preview has no English gloss** before it is sent (DEC-149). English glosses are made for sent content only, to avoid a translation call per draft.

## The keyless demo (guided demo, "Interactive Replay")
- **It replays recorded provider outputs.** Transcripts, translations, read-backs and glosses were recorded once from Sarvam and are replayed by exact match. Greenlight's own logic runs live: extraction, prices, budget, selections, versions, the confirm tap, the meaning check, the ledger, the receipt and /verify. New text or a new recording cannot be translated without a key; the app says so.
- **Hindi audio is not bundled in the public clone.** Sarvam's terms do not allow distributing generated audio on its own (docs/ASSETS.md). Deepak's lines are text cards (with English). An optional on-device voice appears only when the device reports a local Hindi voice. The full voice loop with Hindi audio is in the demo video, recorded in Live mode.
- **Deepak's lines are synthetic customer speech**, never a real customer recording. Selvam's voice notes are the maintainer's own voice.

## Language and text
- **Tested today:** a Tamil/Tanglish mechanic and a Hindi customer, with English as a companion. Other pairings are available in code but untested.
- **Rules, not an LLM, turn speech into items.** Parts not on the rate card must be mapped or dismissed by the mechanic; free-text custom items are not supported. Rate-card prices are illustrative and synthetic, not market prices (DEC-32); the 15 items are listed in [RATE-CARD.md](RATE-CARD.md).
- **The five items added in the finale (water wash, general service, tube puncture repair, accelerator cable, carburettor cleaning) were checked against real speech recognition on one synthetic clip only**: a Bulbul Tamil voice reading one Tanglish sentence with two of them. Both items were heard and matched in both Saaras modes (DEC-177). No human speaker, accent or noise was tested, and their prices are synthetic.
- **Needs attention keeps only clauses with a part word or a repair word** (DEC-181). The part and repair word lists are fixed; an unknown part named with words on neither list, in a clause with no fault word, makes no entry (its words stay in the transcript and the record). A second, separate mention of the same unknown part adds no second entry.
- **A Tamil alias that ends in a virama does not match its suffixed forms** ("பஞ்சர்" does not match "பஞ்சரும்"). This applies to the original items too. Such a clause goes to Needs attention or joins the item before it, and the mechanic reviews it.
- **The sensitive-wording screen ignores garage idioms about a part** ("battery dead", "बैटरी मर गई", applying the brake, tyre burst, engine seize: a part word, at most one filler word, then the verb; DEC-175). If the wording is put differently, it can still raise a warning, and an idiom is missed if its wording is not on the list.

## Running it
- **Single process, single instance.** The per-case write queue is in memory. Running two containers on one data volume is not supported.
- **No hosted deployment.** The app runs locally with Docker. A Live deployment link appears on the home page only if `GL_LIVE_DEMO_URL` is set; none is configured.
- **amd64 was verified only under emulation.** The image was built for linux/amd64 with buildx on Apple silicon (B6); it has not been run on native amd64 hardware. arm64 is the platform it was developed and checked on.
- **A phone microphone needs HTTPS** (Live mode only). `npm run tunnel` gives a Cloudflare quick tunnel. Behind it, live updates use 2-second polling because the tunnel buffers server-sent events.
- **Quick-tunnel links.** A quick tunnel gets a new random address each time it starts, and a link made earlier stops working when the tunnel stops. Deepak's link uses `GL_PUBLIC_URL` when it is set and valid (a Host header never overrides it); otherwise the address the laptop used to open /garage. A link made from `localhost` cannot open on a phone; a private LAN address may open only on the same Wi-Fi or hotspot, and iPhone Safari allows the microphone only over https. The garage screen shows which case applies before the link is made. A brand-new tunnel name can take a minute to resolve, and a resolver may cache the miss (`npm run preflight -- --tunnel <url>` checks the system resolver and 1.1.1.1).
- **Recorded clip (`GL_LIVE_CLIP=1`).** "Send the recorded clip" sends the maintainer's committed Tamil recording (A1) through the real speech-to-text path of a Live case. It is a recording, not live speech: the screen says "Recorded clip", and the record's provenance says source live, voice maintainer, step `recorded-clip:a1`. It is reviewed and submitted like any recording; the microphone stays available.
- **Speech waits are bounded, not instant.** Speech-to-text waits at most 15 s per attempt with one retry (about 31 s worst case); the browser stops waiting at 35 s and offers Retry (same recording, no second charge when the server already has the result) or typing. Cancel only stops the browser waiting ("Stopped waiting. No transcript was added to this case."); a speech call already started on the server runs on, and a Retry with the same recording joins it instead of paying again. Each mechanic recording makes two parallel speech-to-text calls (the reviewed transcript and the native-script text used for translation); when one fails, or after 32 s, the other makes no further attempt, though a request it already sent may still be billed by the provider. Failed calls are not written to the usage log (the caps count completed calls). A translation waits at most 4.5 s per attempt with one retry, so Send takes about 10 s at worst when translation hangs; the reason then shows "not available yet" on the phone and Selvam can Translate again.
- **Drafts survive a refresh in the same tab only.** Unsent text (Selvam's reviewed transcript and answer preview, Deepak's question) is kept in the tab's sessionStorage for up to 2 hours, text only (never audio, keys or passcodes), and is cleared on send, case change and logout.
- **Retention:** cases are deleted after `GL_RETENTION_DAYS` (default 7) or when the mechanic deletes them. Audio is never stored. A speech-usage log with estimates only (no case data) is kept for the spend caps.
- **Spend caps pause Live speech** when reached. The app then says only "Live speech is paused on this server"; spend is never shown in the app.

## The engine's edit fold and the finding link (B8, DEC-141)
When Selvam edits an item that he accepted from a finding, the engine builds the new item version without the `finding_id` link. Greenlight's view layer (`server/views.ts`, `findingsFor`) therefore also treats every finding named in a recorded `ITEM_PROPOSED` entry as accepted. This view-level fix stays. The engine was **not** changed (its diff against B7 and B8 is empty). Changing the fold itself would be an engine change and needs the maintainer's decision.

## Layout
- **The resizable divider between the garage workspace and the phone (B9 2.3 / A8, P2) was not built.** The fixed layout gives the phone `clamp(420px, 33vw, 540px)` and the workspace the rest. It was checked at the A6 viewports (`scripts/b9-audit.ts`, `results/b9-audit.json`). See DEC-150.

## Repository history
- `scripts/history-scan.sh` reports one rule only: 10 screenshots between 1.0 and 1.7 MB in the git history (9 from B5–B8, 1 from the B9 checkpoint). They are rendered app screens with no secrets, personal data or audio; the history is kept as it is rather than rewritten. The exposure sweep (`node scripts/exposure-scan.ts`) found no secret in any of the repository's blobs.
