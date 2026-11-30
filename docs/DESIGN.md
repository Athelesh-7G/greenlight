# Greenlight design system (B7)

The foundation that B8 applies to every screen. Code lives in `client/src/design/` (tokens, fonts, component CSS) and `client/src/ui/` (components). The gallery is at `/design` and is served only when `GL_DESIGN=1`.

## Principles
- **Calm, exact, trustworthy.** It is a repair conversation about money. Hierarchy comes from type and space, not decoration.
  - Warm neutral surfaces; restrained borders; depth from three elevations.
  - No gradients for their own sake, no glassmorphism, no "AI purple".
- **Language first.** Hindi and Tamil are never smaller than they were before B7. English sits directly beneath, as a readable companion: the speaker's language is primary, English is support.
- **Colour has jobs.**
  - Green: confirm, success and a valid record only (plus the logo).
  - Amber: pending and urgent. Red: stale and errors. Blue: machine-translated.
  - Every state also has a shape or icon and words, never colour alone.
- **Important information is visible by default.** Disclosures (`<details>`) are only for technical metadata, such as provenance details.
- **Nothing moves without a purpose.** Motion confirms an action or shows state. It is off under `prefers-reduced-motion`.

## Tokens (`client/src/design/tokens.css`)
**Theme-independent:**
- spacing `--s1..--s8` (4/8 scale);
- type `--fs-xs..--fs-4xl`, `--lh-latin` 1.5 and `--lh-indic` 1.7;
- radii `--r-xs..--r-lg`, `--r-chip`; icon sizes 16/20/24;
- motion `--dur-1..3` (150/200/250 ms) with `--ease`; touch target `--tap` 56 px.

**Themed** (light by default; dark via `data-theme="dark"` or the system preference):

| Group | Tokens |
|---|---|
| Surfaces (elevation 0-3) | `--bg`, `--surface`, `--surface-2`, `--surface-3` |
| Lines | `--divider`, `--border`, `--border-strong` |
| Text | `--ink` (primary), `--ink-2` (secondary), `--muted` |
| Actions | `--accent` / `--on-accent` (primary is ink), `--confirm` / `--on-confirm` (the green tap) |
| Brand | `--brand`, `--brand-2` (logo only) |
| States | `--pending-*`, `--stale-*`, `--confirm-*`, `--machine-*` (fill, `-ink` text, `-tint` background, `-border`) |
| Urgency | `--urgent-*` (flag), `--later-*` (clock), `--optional-*` (dashed, minus) |
| Focus | `--focus-ring`, `--focus` (2 px gap + 2 px ring) |
| Depth | `--shadow-1..3`, `--highlight-edge` |

**Contrast:** `node scripts/contrast-report.ts` writes [docs/design/contrast.md](design/contrast.md) from the real token values: 68 pairs, every text pair at AA or better, body text at AAA, focus ring at 3:1.

## Typography
Self-hosted woff2, variable weight, only the subsets the product shows:
- Inter (Latin, plus Latin Extended for ₹);
- Noto Sans Devanagari (Hindi);
- Noto Sans Tamil (Tamil).

They come from the `@fontsource-variable/*` packages (OFL-1.1, no install scripts; see NOTICE), about 304 KB in total. Elements carry `lang="hi"`, `lang="ta"` or `lang="en"`. `:lang(hi)` and `:lang(ta)` switch to the Noto face and a 1.7 line height, so vowel signs and marks never clip; wrapping uses `overflow-wrap: anywhere` where text may be long.

## Components
- **Existing** (`ui/components.tsx`): AppBar, Button (`primary`, `secondary`, `quiet`, `confirm`, `danger`), Chip, StatusPill, Banner, Stepper, MicButton, TranscriptBox, EmptyState, Skeleton, Toast, UpdatedAgo, ErrorLine.
- **New** (`ui/ds.tsx`):
  - Card (elevations 0-3), Panel, Field and Input, Segmented (tabs), ProgressRail, Disclosure (metadata only), ThemeToggle;
  - UrgencyBadge (Urgent / Can wait / Optional, with icon and label in en, hi or ta);
  - StateIndicator (proposed, sent, approved, declined, deferred, needs re-confirmation, stale), where the dot's shape carries the state;
  - motion: Waveform (voice activity), AudioPlaying, ConfirmFeedback, RecordSealed; CSS `ds-enter` and `ds-state-change`.
- **Bilingual** (`ui/bilingual.tsx`, Task 2) and **brand** (`ui/Brand.tsx`, Task 3).

## Motion rules
- 150-250 ms, `cubic-bezier(0.2, 0.7, 0.2, 1)`.
- Only transform, opacity, clip and colour. Text never fades through a low-contrast state: the home vignette reveals each beat by clipping and movement, so any visible text is at full contrast (axe checks it mid-animation).
- No constant bouncing, pulsing or particles; the recording waveform moves only while recording.
- `prefers-reduced-motion: reduce` sets every animation and transition to 1 ms and freezes the waveform.

## Dark mode
- System by default. A manual System / Light / Dark choice (ThemeToggle) is saved in `localStorage` (`gl-theme`, inside try/catch).
- `/theme-init.js` runs from `<head>` before the first paint and sets `data-theme` on `<html>` for a saved choice. "System" needs no script (CSS media query), so the wrong theme never flashes.
- Tokens also apply to any subtree with `data-theme`, so the gallery shows both themes at once.
- The receipt keeps a light print stylesheet (`@media print`).

## Network architecture
- **Sample mode works with no outbound internet at runtime.** Fonts, icons (hand-written inline SVG), illustrations, the logo, styles and scripts are all bundled and served by the app. There are no CDNs, remote fonts, analytics or external asset URLs. The server also refuses and counts outbound requests in Sample mode (`/api/health` reports `outbound_requests_blocked`).
- **Live mode needs outbound HTTPS to Sarvam only** (`api.sarvam.ai`, server side; keys never reach the browser).
- The recorded-provider and consent-engine architecture is unchanged.

## Phones
- No page may be wider than the screen. An overflowing page makes a phone browser zoom the whole page out, and taps then land in the wrong place.
- App bar actions wrap to a second row rather than overflow. Below 520 px, secondary app-bar buttons become icon buttons (their words stay as accessible names), and the customer's receipt button keeps its Hindi label.
- `scripts/b7-check.ts` asserts that the layout width equals the device width at 320, 390, 1280 and 1920 px, including each sample side opened on its own.

## How it is checked (B7)
- `node scripts/contrast-report.ts`: every text/background token pair in both themes; 68 pairs, all AA, body AAA (`docs/design/contrast.md`).
- `node scripts/b7-check.ts [base]` against a running keyless app with GL_DESIGN=1 checks:
  - axe on every route and both sample panes, in light and dark;
  - widths, with no zoom-out;
  - zero off-origin requests, fonts included;
  - no theme flash (a saved dark choice is applied at the first animation frame);
  - the hero under reduced motion, and the favicon at 16 px.

  Screenshots: `docs/screens/b7-*.png`.
- `node scripts/offline-scan.ts [base]`: every URL in the build, the server code and the server responses is classified. Only navigational links, library strings, instruction text and the server-side Sarvam host are allowed, and no resource loads from another origin.
- `node scripts/bundle-sizes.ts`: JS/CSS/font bytes against `results/b7-sizes-before.json`.

## B8 additions

- **Bilingual text** (`client/src/ui/tx.tsx`):
  - Every fixed label is a `Pair` of exact texts: `{ hi | ta, en }`.
  - `<Tx p>` renders it per the display choice: both (native with English beneath, or inline with " · " in compact controls), native only, or English only.
  - `txs()` gives a plain string for aria-labels and placeholders.
  - Dynamic conversational text uses `GlossBlock`.
  - Primary native text 17–18 px; English 0.875em (15–16 px), never a footnote.
- **Bars.**
  - The app bar and sticky action bars are opaque (`--surface`, `--bg`), with no backdrop blur.
  - Inside framed panes (`html[data-embedded]`) the app bar is static. The garage pane drops its own bar, and the language toggle moves into the case header.
- **Segmented controls.**
  - Selected: `--accent` with `--on-accent` (ink on light, light on ink).
  - Hover: `--surface-3`.
  - Active: `--border`.
  - Focus: `var(--focus)` ring.
  - All AA in both themes. On customer screens they are at least 48 px tall.
- **Theme on phones.** The `ThemeMenu` (round button) holds System / Light / Dark next to the language toggle.
- **Garage workspace.** A case header, then a pinned `.ws-bar` (decision summary plus tabs on narrow widths), then Findings beside Conversation / Customer & session at 1100 px and wider. Finding cards: name, own words, urgency icon and words, rate-card price, state, Accept / Edit / Dismiss.
- **Voice activity.** `LevelMeter` draws the real microphone level (a rolling history from an AnalyserNode). Without Web Audio it is a flat line; it is never a generated wave.
- **Guided demo.**
  - Full-viewport layout (`.gd`), with a coach bar holding:
    - a nine-stop map;
    - the "where" pill (blue = an instruction, never green);
    - the instruction;
    - Show me;
    - "Do this step for me", only on whitelisted steps;
    - "Only Deepak's own tap confirms" at the confirm step;
    - Guided / Explore and Restart.
  - The spotlight `.guide-spot` is an outline plus a soft ring in `--focus-ring`, pulsing twice, static under reduced motion.
  - The pane holding the next action gets a ring, and the narrow tabs get a dot.
- **Hero.** The 'flow' composition: a laptop workspace and a phone joined by the language bridge. Five beats reuse the B7 clip-path keyframes and rest on the final frame under reduced motion.
- **Reflow.** No page is wider than the screen at 320 CSS px (= 400 % zoom of 1280), in any state:
  - chips and badges wrap;
  - step heads wrap;
  - the choose rows move "Later" below the details;
  - the hidden stepper labels overflow inward.

## Do / don't
- **Do:** use tokens, never hex values, in component CSS. Pair every state colour with a shape or icon and words. Keep Hindi and Tamil at full size with English beneath. Label every machine output (machine-translated, recorded or live).
- **Don't:** use green for anything but confirm, success or valid. Hide decisions or prices behind a click. Animate without purpose. Add remote assets. Show spend or credit numbers anywhere.

## B9 additions

- **One global theme, Light by default.**
  - The key `gl-theme` holds light, dark or system; when nothing is stored the theme is light.
  - The resolved theme is always set on `<html data-theme>`, with `color-scheme`, before the first paint (`/theme-init.js`).
  - Framed demo panes have no theme control; they follow the parent through the storage event (`installThemeSync`).
  - The dark tokens apply on screen only, so print is always light (DEC-148).
- **Guided demo chrome:** a top bar of 44 px or less and one coach bar of 64 px or less. Panes take the rest, and the phone column is `clamp(420px, 33vw, 540px)`. Every top-bar control is 40 px. Measured values are in `results/b9-audit.json`.
- **Workspace modules** (`.ws-mod`) have a coloured head with an icon, a title and a one-line caption.
  - Accents: Findings amber, Add a repair item and Voice notes violet, Conversation and Log blue, Customer & session teal, Decision green only when confirmed (DEC-152).
  - Tokens: `--mod-violet`, `--mod-violet-ink`, `--mod-violet-tint`, `--mod-teal`, `--mod-teal-ink`, `--mod-teal-tint` (light and dark).
  - When the workspace itself is at least 860 px wide, it shows two columns that scroll independently, with scroll-shadow cues.
- **Bilingual minimums:** Tamil/Hindi primary text is 17–18 px and English companions at least 15 px. Short labels may share one line ("தமிழ் · English"); everything else stacks. Density comes from removing chrome, never from shrinking type (A7).
- **Info tips (ⓘ):** provenance sits behind one tap. Targets are 40 px (mechanic) and 48 px (customer), and a closed tip has no box.
- **Receipt "Record sealed" band:** confirm-green left edge, the fingerprint in monospace, and Copy and Verify buttons of 48 px. In print it is black on white (`client/src/design/b9.css`).
- All B9 styles are in `client/src/design/b9.css`, loaded after `hero.css`.

## B10 changes

- **Workspace density (DEC-154).** `WORKSPACE_SCALE = 0.8` in `client/src/lib/workspace-scale.ts`, applied with CSS `zoom` on the two-pane demo (window ≥ 1024 px) and the standalone garage (≥ 1100 px). It matches what 80% browser zoom showed before. Viewport units are divided by the scale (`client/src/design/b10.css`). Rendered floors on these routes: English ≥ 12 px, Tamil/Hindi ≥ 13.6 px, targets ≥ 36 px (garage, demo bars) and ≥ 40 px (phone).
- **Display (DEC-155).** Both sides start in English when nothing is stored. A one-line hint in each display switcher says the originals are one tap away; it goes away once the display is changed or the hint is dismissed.
- **Theme (DEC-156).** System is the default (it follows `prefers-color-scheme` live); Light and Dark are explicit, persisted choices. Print stays light.
- **Attention cue.** After a price change the phone's re-confirm banner and the phone tab pulse briefly; under reduced motion they show a static outline instead.
- **Voice notes.** The cards use flex-wrap: the title keeps at least ~14 rem, and the actions wrap below it rather than overlapping.
