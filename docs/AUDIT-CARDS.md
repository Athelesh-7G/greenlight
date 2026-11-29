# Audit cards: disclosures and labels changed in B8

These are the user-facing disclosures a reviewer should check. Each one says what it shows, where it shows, and the rule behind it.

| Card / label | Where | Text (exact) | Rule |
|---|---|---|---|
| Guided-demo banner | Guided demo top bar; /sample; customer pages outside the demo | "Guided demo. Recorded AI responses. Greenlight's consent and decision logic runs live." + "How the demo works" | Replaces "Sample mode: AI results are recorded real outputs…" (B8 Task 1) |
| How the demo works | Panel from the banner and the home page | "Recorded speech (real Sarvam outputs, captured once)" / "What runs live"; says Selvam's clips are the maintainer's own voice, Deepak's lines are synthetic speech, never a real customer recording, and the device voice is offered only when the device reports it as local | A2, A3 |
| Maintainer clip | Selvam's workspace, next to "Play the Tamil recording" | "Original mechanic recording (maintainer's own voice)" (Tamil line pending review) | B8 Task 3; docs/AUDIO-INVENTORY.md |
| Clip audio absent | Selvam's workspace, when a clip's file is not in this copy | "Audio not in this copy: its recorded transcript is used" | Never implies audio exists |
| Customer line provenance | Deepak's phone, under the recorded line | "Synthetic customer voice (audio not bundled)" or "Synthetic customer voice (recorded from Sarvam, this copy only)" | A3 |
| S1 question selection | Deepak's phone, S1/GATE question line | "Synthetic customer voice. Selected from 2 recorded speech generations (the earlier one was transcribed differently)." | A3; DEC-139 |
| Chip details: selection | Any recorded chip, expanded | "Selected from N recorded transcription attempts" / "… translation candidates" | Never the generic "takes" when the kind is known |
| Device voice | Deepak's phone, when no Bulbul file exists and the device has a local Hindi voice | "Hear it in this device's voice (not Sarvam)" | A2; DEC-142 |
| Coach at the confirm step | Guided-demo coach | "Only Deepak's own tap confirms", with "The walkthrough cannot press it." | A1; DEC-138 |
| Do this step for me | Guided-demo coach, whitelisted steps only | Tooltip states exactly what is pressed (for example "Feeds Selvam's recorded Tamil clip through the normal upload path. The transcript then waits for review.") | A1 |
| Tamper demonstration | /verify inside the demo | Existing B4 copy: "Changes one price in a copy of the file inside this tab…" | A1 (e): copy only |
| Home hero | / | Eyebrow, headline, bridge copy, "Selvam speaks Tamil. Deepak hears Hindi. Only Deepak's tap approves."; no "key not set" chip | DEC-140 |
| Open live workspace | / | Shown only when GL_LIVE_DEMO_URL is an https URL (none configured) | DEC-140 |
| Retention and link facts | Garage → Customer & session | "Each link works for {hours} hours." / "This case and its record are deleted automatically after {days} days." / "Recording audio stays in memory only; it is not stored." | Configuration facts from the server |
