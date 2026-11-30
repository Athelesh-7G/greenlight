# Built by voice with Wispr Flow

Voice-directed development with Wispr Flow.

Greenlight was engineered by voice. The maintainer directed the whole build by dictating with Wispr Flow: the product decisions, the specification and its invariants, each build instruction, the reviews of what came back, and the fixes. An AI coding agent carried out the instructions, and every result was checked by the project's tests and audits before it counted.

<p align="center"><img src="screens/wispr-flow-insights.png" alt="Wispr Flow Insights page showing 17,202 words dictated, 153 words per minute and 2,585 fixes made by Flow" width="720"></p>

<em>My own Wispr Flow Insights page, captured 30 Nov 2026. It shows all of my Flow dictation on desktop (17,202 words in total), not only the prompts for this repository.</em>

<p align="center"><img src="screens/wispr-flow-voice-profile.png" alt="Wispr Flow Insights page, Your voice tab: the voice profile Flow generated from the author's dictation" width="720"></p>

<em>The same Insights page, "Your voice" tab, captured 30 Nov 2026: the voice profile Flow generated from my dictation.</em>

## The loop

1. **Dictate the intent.** The maintainer speaks the next step with Wispr Flow: what to build, which rules must hold, and how the result will be checked.
2. **An AI coding agent executes.** It reads the plan and the code, makes the change, and runs the checks.
3. **Tests and audits verify.** The unit and property tests, the keyless Docker check, the browser walkthroughs with real clicks, the accessibility audits and the fresh-clone check decide whether the step is done, not the agent's own report.
4. **Review by voice, again.** The maintainer reads the result, tries it on a laptop and a phone, and dictates the corrections. The loop repeats until every check is green.

The product's own rule shaped the build too: rules decide, AI proposes, a person confirms.

## What this is, and what it is not

This describes the maintainer's own working process (see `docs/CLAIMS.md`). The Greenlight product has no Wispr integration and calls no Wispr API, and no partnership or endorsement is implied. Greenlight's own voice features (Tamil and Hindi speech) use Sarvam's APIs in Live mode.
