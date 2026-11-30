# Audit cards: every disclosure and card a judge sees (B9)

The B9 rule: each card or label on a judge-facing screen has one job and says it once. Explanations live in **one** place, "How the demo works". Provenance is one tap away behind ⓘ instead of a chip on every block. The table lists what remains and why; the second table lists what B9 removed as redundant.

## What remains

| Card / label | Where | Text or content (exact where it matters) | Why it is there |
|---|---|---|---|
| Top bar | Guided demo, ≤ 44 px | Greenlight mark, scenario name (e.g. "Scooter: brake pad, chain and horn"), **How the demo works**, **Leave**, theme (the only theme control) | Orientation and exit; one global theme |
| Coach bar | Guided demo, ≤ 64 px | Nine-step map; the current instruction (≤ 2 lines, e.g. "Selvam has checked the scooter. Hear his voice note, then send it."), a "where" pill naming the pane, **Show me**, **Do this step for me**, Guided / Explore, Restart | The walkthrough in one bar |
| "Do this step for me" tooltip | Coach bar, whitelisted steps only | States exactly what is pressed (e.g. "Feeds Selvam's recorded Tamil clip through the normal upload path. The transcript then waits for review.") | A1: the walkthrough never approves |
| Real-tap note | Coach bar at the confirm step | "Only Deepak's own tap confirms." / "The walkthrough cannot press it." | GL-1, A1 |
| How the demo works | Panel from the top bar (and the home page) | What you're seeing / What runs live / Recorded speech / Technical details (Saaras v4, Mayura v1, Bulbul v4 Flash). Says Selvam's clips are the maintainer's own voice and Deepak's lines are synthetic speech, never a real customer recording. Optional collapsed "Use your own voice with live speech" | The single disclosure surface (B9 5.x, A5) |
| ⓘ info tip | Beside transcripts, translations, glosses, voice notes, customer lines | Source, model, when captured, scenario/step, selection kind ("Selected from N recorded translation candidates" / "transcription attempts"), note | Provenance one tap away, never repeated chips |
| Workspace modules | Selvam's workspace | Each has an icon, title, colour accent and one-line caption: Findings (amber), Add a repair item (violet; one-tap chips), Voice notes (violet), Conversation (blue), Conversation log (blue), Decision summary (green only when confirmed), Customer & session (teal) | Discoverability (B9 3.x); colour is never the only cue (DEC-152) |
| Voice note row | Voice notes module, Findings | "Hear Selvam · 0:11" with a waveform that moves only while playing; "Send this voice note" | A9: a play control only where audio exists |
| Direction lines | Garage questions and answers; phone conversation | "Deepak asked in Hindi → shown to you in Tamil" / "You answered in Tamil → Deepak reads it in Hindi"; on the phone, the matching Hindi + English lines | Two-way flow made visible (B9 4.3) |
| Customer line cards | Deepak's phone (keyless demo) | Mic icon, label ("Your question" / "Your budget" / "Your choice"), the Hindi line with English beneath, a "hearing" state; a device-voice button only when the device reports a local Hindi voice | Voice-first without phantom audio (B9 4.4, A2) |
| Decision summary bar | Top of the workspace pane | Sent · Selection total · Authorised | The state at a glance |
| Record sealed | Receipt (phone, garage, /verify) | "Record sealed", "Approved by the customer's own confirm tap", fingerprint with Copy and "Check it at /verify", "A tamper-evident record of what was approved. Not a bill or a contract." | B9 Phase 8; DEC-145 |
| Disclaimer | Receipt footer | The full disclaimer (tail-truncation limit; not a bill, invoice, contract or proof of payment) | DEC-76 |
| /verify limits | /verify | Two lists: **Checked** and **Not checked**; with `?code=`, "Expected fingerprint from the receipt" and match / mismatch | DEC-146 |
| /diag | /diag | Version, mode, key set (yes/no), passcode set (yes/no), library counts, storage health, outbound requests blocked | DEC-147 |
| Keyless /garage | /garage without a key | "The live workspace needs a speech key" + "The guided demo shows the full flow with no key." + Explore the demo | Calm keyless state (A10) |
| Home evidence strip | / | Exactly two figures, each with its scope and source (see docs/CLAIMS.md) | A1 |
| Language scope | / | "Tested today: …" + **Roadmap** tag on the extension sentence | A4 (never "validated") |
| Footer credit | / | "Voice-directed development with Wispr Flow." | A5 (maintainer's statement) |
| Retention and link facts | Customer & session | "Each link works for {hours} hours." / "This case and its record are deleted automatically after {days} days." / "Recording audio stays in memory only; it is not stored." | Server configuration facts |

## Removed in B9 (redundant or unexplained)

| Removed | Replaced by |
|---|---|
| Always-on banner "Guided demo. Recorded AI responses. …" | "How the demo works" in the top bar |
| Fake window chrome rows (three dots, "Selvam · garage workspace") and the phone notch row | Pane titles on the iframes; the right pane's switch "Deepak's phone / Verify the record" |
| Separate progress row and instruction row | One coach bar |
| A provenance chip on every block ("Recorded from Sarvam · Mayura v1", …) | ⓘ info tips |
| Per-line notes "Synthetic customer voice (audio not bundled)" and "Hindi voice from Sarvam plays in Live mode and in the demo video" | The voice card's ⓘ and "How the demo works" |
| Theme controls inside each pane (mixed themes) | One theme control in the top bar |
| The workspace header inside the demo pane (title, chips, display toggle) | A compact summary bar with the display toggle |
| "Limitations" link on the home page | README → docs/KNOWN-LIMITS.md |
