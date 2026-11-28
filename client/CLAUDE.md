# client: mechanic and customer interfaces (loaded when you work in this directory)

PLAN section 8 is the specification (FR-M#, FR-C#, FR-S#). Re-read the rows for the task before building.

- Two products in one app: the **mechanic workspace** (default Tamil, English toggle) and the **customer experience** (default Hindi, mobile web). Both must feel finished; neither is a side screen.
- Design tokens (CSS variables): `--bg #FAFAF7`, `--ink #1B1F23`, `--muted #5B6470`, `--border #D9DCE1`, `--confirm #0F7B4F` (confirm control only), `--pending #B7791F`, `--stale #B42318`, `--machine #1D4ED8` (machine-translated or AI-derived content). Radius 14px. Tap targets at least 56px. Never rely on colour alone; add an icon and text.
- Fonts are self-hosted via `@fontsource` (Inter, Noto Sans Devanagari, Noto Sans Tamil) so the keyless offline container renders Hindi and Tamil.
- Attribution chips on every content block: **Selvam said**, **Machine-translated**, **From rate card**, **You confirmed**. Spoken answers are labelled "Selvam's answer, machine-translated, spoken by Greenlight".
- The confirm control: large green button showing the exact total. Its state never depends on any speech result. Speech replies appear as a transcript with the neutral line "Review what I heard. Tap Confirm only if the selection and amount are correct."
- Audio capture: probe `MediaRecorder.isTypeSupported` at runtime (audio/mp4, audio/webm;codecs=opus, others); never hardcode a type. Cap clips at 28 seconds with a visible timer. Microphone requires HTTPS or localhost; request permission only when first needed, with a plain explanation.
- Every provider error shows a plain-language message, a retry, and a "type instead" path. No dead ends, no jargon.
- Show every transcript to its speaker for correction before it is used. The mechanic reviews Tamil only.
- Realtime via SSE with reconnect and catch-up from the last event id. Never put tokens in SSE payloads or URLs after the cookie exchange.
- Money shown as numerals (₹570); spoken amounts come from the server's number-to-words.
