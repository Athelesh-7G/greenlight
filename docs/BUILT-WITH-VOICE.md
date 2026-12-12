# Built by voice with Wispr Flow

Voice-directed development with Wispr Flow.

Greenlight was engineered by voice. The maintainer directed the whole build by dictating with Wispr Flow: the product decisions, the specification and its invariants, each build instruction, the reviews of what came back, and the fixes. An AI coding agent carried out the instructions, and every result was checked by the project's tests and audits before it counted.

| **54,999** | **159** | **10,164** | **103** |
|:---:|:---:|:---:|:---:|
| words dictated | words per minute (shown as top 0.1%) | fixes made by Flow (7,709 words corrected, 2,455 dictionary fixes) | AI prompts, 94% of desktop usage |

Flow's voice profile for the maintainer: **"Implementation Navigator"**. These are account-wide desktop totals from the maintainer's Wispr Flow Insights page, captured 12 Dec 2026.

<p align="center"><img src="screens/wispr-flow-insights.png" alt="Wispr Flow Insights, Your usage: 159 words per minute (top 0.1%), 10,164 fixes made by Flow, 54,999 total words dictated, 103 AI prompts at 94% of desktop usage" width="720"></p>

<p align="center"><img src="screens/wispr-flow-voice-profile.png" alt="Wispr Flow Insights, Your voice: the voice profile Implementation Navigator" width="720"></p>

## The loop

1. **Dictate the intent.** The maintainer speaks the next step with Wispr Flow: what to build, which rules must hold, and how the result will be checked.
2. **An AI coding agent executes.** It reads the plan and the code, makes the change, and runs the checks.
3. **Tests and audits verify.** The unit and property tests, the keyless Docker check, the browser walkthroughs with real clicks, the accessibility audits and the fresh-clone check decide whether the step is done, not the agent's own report.
4. **Review by voice, again.** The maintainer reads the result, tries it on a laptop and a phone, and dictates the corrections. The loop repeats until every check is green.

The product's own rule shaped the build too: rules decide, AI proposes, a person confirms.

## Where Wispr Flow fits

Wispr Flow is the maintainer's development tool: it is how the build was directed (see `docs/CLAIMS.md`). The Greenlight product's own voice features (Tamil, Hindi and Telugu speech) run on Sarvam's APIs in Live mode, and the product carries no Wispr code or API call; no partnership or endorsement is implied.
