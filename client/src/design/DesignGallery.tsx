// B7 /design: the dev-only component gallery (server answers 404 unless GL_DESIGN=1). Tokens and components in BOTH
// themes side by side, for QA and screenshots. Not linked from the product.
import { useState, type ReactNode } from 'react';
import { Icon } from '../ui/Icon.tsx';
import { AppBar, Banner, Button, Chip, StatusPill } from '../ui/components.tsx';
import { BilingualGallery } from '../ui/bilingual.tsx';
import { HeroDemo } from '../ui/HeroDemo.tsx';
import { BrandSheet } from '../ui/Brand.tsx';
import { AudioPlaying, Card, ConfirmFeedback, Disclosure, Field, Input, Panel, ProgressRail, RecordSealed, Segmented, StateIndicator, ThemeToggle, UrgencyBadge, Waveform, type ItemStateKey } from '../ui/ds.tsx';

const SWATCHES = ['bg', 'surface', 'surface-2', 'surface-3', 'divider', 'border', 'border-strong', 'ink', 'ink-2', 'muted', 'accent', 'brand', 'confirm', 'confirm-tint', 'pending-tint', 'stale', 'stale-tint', 'machine-tint', 'urgent-tint', 'later-tint', 'optional-tint', 'focus-ring'];
const STATES: ItemStateKey[] = ['proposed', 'sent', 'approved', 'declined', 'deferred', 'reauth', 'stale'];

function Sheet({ theme, children }: { theme: 'light' | 'dark'; children: ReactNode }) {
  return (
    <div data-theme={theme} className="gallery-sheet">
      <h2 className="gallery-theme">{theme === 'light' ? 'Light' : 'Dark'}</h2>
      {children}
    </div>
  );
}

function Contents({ theme }: { theme: 'light' | 'dark' }) {
  const [seg, setSeg] = useState<'both' | 'native' | 'en'>('both');
  const [fx, setFx] = useState(false);
  return (
    <div className="gallery-stack">
      <section>
        <h3>Surfaces and text tokens</h3>
        <div className="gallery-swatches">
          {SWATCHES.map((s) => (
            <div key={s} className="gallery-swatch">
              <span style={{ background: `var(--${s})` }} />
              <code>--{s}</code>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3>Type</h3>
        <p style={{ fontSize: 'var(--fs-3xl)', fontWeight: 700, letterSpacing: '-0.02em' }}>Heard, then agreed.</p>
        <p style={{ fontSize: 'var(--fs-xl)' }} lang="hi">
          ब्रेक पैड बहुत घिस गया है, इसे अभी बदलना ज़रूरी है।
        </p>
        <p style={{ fontSize: 'var(--fs-xl)' }} lang="ta">
          பிரேக் பேட் ரொம்ப தேஞ்சிருக்கு, உடனே மாத்தணும்.
        </p>
        <p className="muted">Body 17 px Inter; Hindi and Tamil use Noto Sans with taller lines (1.7).</p>
      </section>
      <section>
        <h3>Buttons</h3>
        <div className="gallery-row">
          <Button variant="primary" icon="arrow-right">
            Primary
          </Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="quiet">Quiet</Button>
          <Button variant="confirm" icon="check">
            Confirm ₹570
          </Button>
          <Button variant="secondary" loading loadingText="Working…">
            Busy
          </Button>
        </div>
      </section>
      <section>
        <h3>Cards (elevation 0 to 3)</h3>
        <div className="gallery-cards">
          {([0, 1, 2, 3] as const).map((e) => (
            <Card key={e} elevation={e} as="div">
              <strong>Elevation {e}</strong>
              <span className="muted">Card content</span>
            </Card>
          ))}
        </div>
      </section>
      <section>
        <h3>Inputs, chips, urgency, states</h3>
        <Field label="Budget (₹)" hint="Whole rupees">
          <Input inputMode="numeric" defaultValue="700" />
        </Field>
        <div className="gallery-row">
          <Chip kind="said">Selvam said</Chip>
          <Chip kind="machine">Machine-translated</Chip>
          <Chip kind="rate">From rate card</Chip>
          <Chip kind="confirmed">You confirmed</Chip>
          <StatusPill tone="pending">Waiting</StatusPill>
        </div>
        <div className="gallery-row">
          <UrgencyBadge urgency="urgent" />
          <UrgencyBadge urgency="can_wait" />
          <UrgencyBadge urgency="optional" />
          <UrgencyBadge urgency="urgent" lang="hi" />
          <UrgencyBadge urgency="can_wait" lang="ta" />
        </div>
        <div className="gallery-row">
          {STATES.map((s) => (
            <StateIndicator key={s} state={s} />
          ))}
        </div>
      </section>
      <section>
        <h3>Segmented control, theme, progress rail</h3>
        <Segmented label="English" value={seg} onChange={setSeg} options={[{ value: 'both', label: 'हिंदी + English' }, { value: 'native', label: 'हिंदी', lang: 'hi' }, { value: 'en', label: 'English' }]} />
        <ThemeToggle />
        <ProgressRail
          label={`Steps (${theme} sample)`}
          current={2}
          steps={['Records', 'Hears', 'Asks', 'Answers', 'Chooses'].map((l, i) => ({ key: l, label: l, done: i < 2 }))}
        />
      </section>
      <section>
        <h3>Banners, panel, disclosure</h3>
        <Banner tone="confirmed" title="Deepak confirmed ₹570" />
        <Banner tone="pending" title="Waiting for Deepak" />
        <Banner tone="stale" title="The price changed: confirm again" />
        <Panel title="Panel" actions={<Button variant="quiet" small>Action</Button>}>
          <p>Important information is visible by default.</p>
          <Disclosure summary="Technical details">Model mayura:v1 · code-mixed · recorded 29 Nov 2026</Disclosure>
        </Panel>
      </section>
      <section>
        <h3>Motion (B8)</h3>
        <div className="gallery-row" style={{ color: 'var(--stale-ink)' }}>
          <Waveform level={0.6} />
          <Icon name="mic" />
        </div>
        <div className="gallery-row">
          <AudioPlaying playing /> <span>Playing</span>
          <ConfirmFeedback active={fx}>Confirmed</ConfirmFeedback>
          <Button variant="secondary" small onClick={() => setFx((x) => !x)}>
            Replay confirm effect
          </Button>
        </div>
        <RecordSealed code="1f3a9c02" />
      </section>
    </div>
  );
}

export function DesignGallery() {
  return (
    <>
      <AppBar role="Design system" />
      <main className="page wide gallery">
        <h1>Greenlight design system</h1>
        <p className="muted">Tokens and components in both themes (B7). Dev-only: served when GL_DESIGN=1.</p>
        <BrandSheet />
        <BilingualGallery />
        <section className="gallery-hero-options" aria-label="Hero compositions explored in B8">
          <h2>Hero compositions (B8)</h2>
          <div data-hero-option="flow">
            <h3>Option A: workspace and phone joined by the language bridge (chosen)</h3>
            <HeroDemo variant="flow" />
          </div>
          <div data-hero-option="overlap">
            <h3>Option B: phone in front of the laptop</h3>
            <HeroDemo variant="overlap" />
          </div>
        </section>
        <div className="gallery-themes">
          <Sheet theme="light">
            <Contents theme="light" />
          </Sheet>
          <Sheet theme="dark">
            <Contents theme="dark" />
          </Sheet>
        </div>
      </main>
    </>
  );
}
