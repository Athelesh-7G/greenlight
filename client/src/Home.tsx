// B9 home: what Greenlight is (a two-sided repair dialogue and explicit-consent protocol for India's two-wheeler
// garages), who it serves, and the product in five beats, all in the first screen; then the problem, how it works in
// four steps, and a record anyone can verify. Only verified, scoped figures (docs/CLAIMS.md). No remote asset.
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { FOOTER_CREDIT, HOSTED_DEMO_LABEL, HOSTED_DEMO_TITLE, HOSTED_DEMO_URL, hostedDemoLink, REPO_URL } from '../../config/branding.ts';
import { DISCLAIMER } from '../../src/render/receipt.ts';
import { Icon, type IconName } from './ui/Icon.tsx';
import { AppBar } from './ui/components.tsx';
import { HeroDemo } from './ui/HeroDemo.tsx';
import { Mark } from './ui/Wordmark.tsx';

export const EYEBROW = "An explicit-consent protocol for India's two-wheeler garages";
export const HEADLINE = 'India runs on two wheels. Repair conversations need to work both ways.';
export const PROBLEM = "A repair is often agreed in a language one side doesn't fully share: a finding, a nod, a price and a guess.";
export const PRODUCT_LINE = PROBLEM;
export const BENEFITS: ReadonlyArray<{ icon: IconName; who: string; text: string }> = [
  { icon: 'wrench', who: 'The mechanic', text: 'explains findings and reasons in his own language.' },
  { icon: 'user', who: 'The rider', text: 'understands, asks questions, chooses within a budget and approves exact work.' },
  { icon: 'receipt', who: 'The garage', text: 'keeps a structured record of what was discussed and authorised.' },
];

/** DEC-236 (GL_DOMAIN_RO=1 only): the home leads with the layer and offers the garage and the RO service as two
 * entries of equal weight, garage first. With the flag off every line above is shown exactly as before. */
export const EYEBROW_LAYER = "The voice-first consent layer for Bharat's service jobs";
export const HEADLINE_LAYER = 'Service work in Bharat is agreed by conversation. It needs to work both ways.';
export const PROBLEM_LAYER = "A repair or a service visit is often agreed in a language one side doesn't fully share: a finding, a nod, a price and a guess.";
export const BENEFITS_LAYER: ReadonlyArray<{ icon: IconName; who: string; text: string }> = [
  { icon: 'wrench', who: 'The mechanic or technician', text: 'explains findings and reasons in his own language.' },
  { icon: 'user', who: 'The customer', text: 'understands, asks questions, chooses within a budget and approves exact work.' },
  { icon: 'receipt', who: 'The garage or service centre', text: 'keeps a structured record of what was discussed and authorised.' },
];
export const OPEN_LIVE_RO = 'Open the Live RO service';
export interface EntryCard {
  readonly key: 'live-garage' | 'live-ro';
  readonly href: string;
  readonly title: string;
  readonly text: string;
  readonly icon: IconName;
}
/** The two Live entries (garage first), only on a Live server with GL_DOMAIN_RO=1; otherwise null. */
export function entryCards(live: LiveState): EntryCard[] | null {
  if (live.kind !== 'known' || live.mode !== 'live' || !live.domainRo) return null;
  return [
    { key: 'live-garage', href: '/garage', title: 'Open the Live garage', text: 'Two-wheeler repairs. The mechanic explains in Tamil; the rider decides in Hindi.', icon: 'wrench' },
    { key: 'live-ro', href: '/garage?domain=ro', title: OPEN_LIVE_RO, text: 'RO / water-purifier service. The technician explains in Tamil; the customer decides in Hindi.', icon: 'wrench' },
  ];
}

/** The repository README, copied into the client build (client/vite.config.ts), so it works offline and keyless. */
const README_URL = '/README.md';

const PublicConfig = z.object({ liveAvailable: z.boolean(), mode: z.enum(['live', 'sample']).optional(), sampleEnabled: z.boolean().optional(), liveDemoUrl: z.string().nullable().optional(), domainRo: z.literal(true).optional() });
export type LiveState = { kind: 'checking' } | { kind: 'known'; liveAvailable: boolean; mode: 'live' | 'sample'; sampleEnabled: boolean; liveDemoUrl: string | null; domainRo?: boolean } | { kind: 'unreachable' };

function useLiveState(initialLive: boolean | null): LiveState {
  const [state, setState] = useState<LiveState>(initialLive === null ? { kind: 'checking' } : { kind: 'known', liveAvailable: initialLive, mode: initialLive ? 'live' : 'sample', sampleEnabled: !initialLive, liveDemoUrl: null });
  useEffect(() => {
    let cancelled = false;
    fetch('/api/config', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const parsed = PublicConfig.parse(await res.json());
        const url = parsed.liveDemoUrl && /^https:\/\//.test(parsed.liveDemoUrl) ? parsed.liveDemoUrl : null;
        if (!cancelled) setState({ kind: 'known', liveAvailable: parsed.liveAvailable, mode: parsed.mode ?? (parsed.liveAvailable ? 'live' : 'sample'), sampleEnabled: parsed.sampleEnabled ?? !parsed.liveAvailable, liveDemoUrl: url, ...(parsed.domainRo ? { domainRo: true } : {}) });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: 'unreachable' });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}

/** Exactly two verified, scoped proof points (A1); sources in docs/CLAIMS.md. */
const EVIDENCE = [
  {
    figure: '28,24,79,760',
    text: 'two-wheelers registered in India (about 28.25 crore, electric and ICE combined), Vahan data as of 4 Dec 2024.',
    scope: 'A registration count, not active vehicles, riders, garages or a market size.',
    source: 'Lok Sabha Unstarred Q.2303, answered 10 Dec 2024',
  },
  {
    figure: '121',
    text: 'languages with 10,000 or more speakers in Census 2011: 22 scheduled and 99 non-scheduled.',
    scope: 'A Census classification, not the languages Greenlight supports.',
    source: 'Census of India 2011, Language (Paper 1 of 2018), C-16 general note',
  },
];

const PROBLEM_COLS: ReadonlyArray<{ title: string; text: string }> = [
  { title: "Why it's a problem", text: 'The findings are explained in one language and heard in another. The rider nods to a price he only half follows; afterwards nobody holds a clear record of what was agreed.' },
  { title: "Who it's for", text: 'The mechanic who explains the work, the rider who decides what to fix and what to pay for, and the garage that wants a clear record of both.' },
  { title: 'What changes', text: 'Findings the rider understands in his language, questions that travel both ways, an explicit choice within a budget, and a record anyone can verify.' },
];

const STEPS: ReadonlyArray<{ who: 'mechanic' | 'customer' | 'conversation' | 'consent'; icon: IconName; title: string; text: string }> = [
  { who: 'mechanic', icon: 'mic', title: 'The mechanic explains', text: 'Selvam speaks Tamil or Tanglish, reviews his transcript and findings, and shares the repair reasons and rate-card items.' },
  { who: 'customer', icon: 'phone', title: 'The customer understands and asks', text: 'Deepak hears the explanation in Hindi, with English, reviews the work and asks questions in Hindi. His question reaches Selvam in Tamil.' },
  { who: 'conversation', icon: 'chat', title: 'The mechanic replies', text: "Selvam answers in Tamil and checks the answer's Tamil read-back before it goes. Deepak receives the reply in Hindi." },
  { who: 'consent', icon: 'check', title: 'The customer chooses and confirms', text: 'Deepak chooses work within a budget, reviews the exact items, prices and versions, and confirms with his own tap. The decision is recorded and can be verified.' },
];

export interface HeroCta {
  readonly key: 'live-garage' | 'open-sample';
  readonly href: string;
  readonly label: string;
  readonly icon: IconName;
  readonly variant: 'primary' | 'secondary';
}
export const OPEN_LIVE_GARAGE = 'Open the Live garage';

/** The hero's actions. Batch G (G1, DEC-200; was F2, DEC-198): on a Live server "Open the Live garage", with
 * "Explore the demo" beside it only when the Guided demo is enabled (GL_SAMPLE_ENABLED=1; /sample is a 404 otherwise).
 * The keyless app, or while the mode is unknown: only "Explore the demo", as before. */
export function heroCtas(live: LiveState): HeroCta[] {
  const isLive = live.kind === 'known' && live.mode === 'live';
  const sampleOn = live.kind !== 'known' || live.sampleEnabled;
  const demo = (variant: HeroCta['variant']): HeroCta => ({ key: 'open-sample', href: '/sample', label: 'Explore the demo', icon: 'play', variant });
  if (!isLive) return sampleOn ? [demo('primary')] : [];
  const out: HeroCta[] = [{ key: 'live-garage', href: '/garage', label: OPEN_LIVE_GARAGE, icon: 'wrench', variant: 'primary' }];
  if (sampleOn) out.push(demo('secondary'));
  return out;
}

export function Home({ initialLive }: { initialLive: boolean | null }) {
  const live = useLiveState(initialLive);
  const hostedDemo = hostedDemoLink(HOSTED_DEMO_URL, typeof window === 'undefined' ? '' : window.location.origin);
  const entries = entryCards(live);
  const ctas = entries ? heroCtas(live).filter((c) => c.key !== 'live-garage') : heroCtas(live);
  const layer = entries !== null;
  return (
    <>
      <AppBar>
        <a className="button quiet small" href="/verify">
          <Icon name="shield" size={18} />
          <span>Verify a record</span>
        </a>
      </AppBar>
      <main className="home">
        <section className="hero hero9" aria-labelledby="hero-title">
          <div className="hero-field" aria-hidden="true">
            {Array.from({ length: 48 }, (_, i) => (
              <i key={i} style={{ animationDelay: `${(i % 12) * 0.35}s`, height: `${18 + ((i * 37) % 60)}%` }} />
            ))}
          </div>
          <div className="hero-copy">
            <p className="hero-eyebrow">{layer ? EYEBROW_LAYER : EYEBROW}</p>
            <h1 id="hero-title">{layer ? HEADLINE_LAYER : HEADLINE}</h1>
            <p className="hero-lede">{layer ? PROBLEM_LAYER : PROBLEM}</p>
            <ul className="hero-benefits">
              {(layer ? BENEFITS_LAYER : BENEFITS).map((b) => (
                <li key={b.who}>
                  <span className="hero-benefit-icon" aria-hidden="true">
                    <Icon name={b.icon} size={18} />
                  </span>
                  <span>
                    <strong>{b.who}</strong> {b.text}
                  </span>
                </li>
              ))}
            </ul>
            {entries && (
              <ul className="hero-entries" aria-label="Open a Live workspace">
                {entries.map((e) => (
                  <li key={e.key}>
                    <a className="hero-entry" href={e.href} data-action={e.key}>
                      <span className="hero-entry-icon" aria-hidden="true">
                        <Icon name={e.icon} size={20} />
                      </span>
                      <span className="hero-entry-body">
                        <strong>{e.title}</strong>
                        <span>{e.text}</span>
                      </span>
                      <Icon name="arrow-right" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <div className="hero-ctas">
              {ctas.map((c) => (
                <a key={c.key} className={`button ${c.variant} large`} href={c.href} data-action={c.key}>
                  <Icon name={c.icon} />
                  <span>{c.label}</span>
                </a>
              ))}
              <a className="button quiet large" href="#how">
                <span>See how it works</span>
                <Icon name="arrow-right" />
              </a>
            </div>
            <p className="hero-links">
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" data-action="view-code">
                <Icon name="github" size={18} />
                <span>View the code on GitHub</span>
              </a>
              {hostedDemo && (
                <a href={hostedDemo} target="_blank" rel="noopener noreferrer" data-action="hosted-demo" title={HOSTED_DEMO_TITLE}>
                  <Icon name="link" size={18} />
                  <span>{HOSTED_DEMO_LABEL}</span>
                </a>
              )}
              {live.kind === 'known' && live.liveDemoUrl && (
                <a href={live.liveDemoUrl} target="_blank" rel="noopener noreferrer" data-action="open-live">
                  <Icon name="bolt" size={18} />
                  <span>Live demo</span>
                </a>
              )}
            </p>
            {live.kind === 'unreachable' && (
              <p className="status status-stale" role="status">
                <Icon name="alert" size={18} className="status-icon" />
                <span>Could not reach the Greenlight server. Check that it is running, then reload.</span>
              </p>
            )}
          </div>
          <div className="hero-visual">
            <p className="hero-concrete">
              <strong>Selvam speaks Tamil. Deepak hears Hindi. Only Deepak's tap approves.</strong>
            </p>
            <HeroDemo />
          </div>
        </section>

        <section className="evidence" aria-label="Context, with sources">
          {EVIDENCE.map((e) => (
            <div key={e.figure} className="evidence-item" data-evidence={e.figure}>
              <p>
                <strong className="evidence-figure num">{e.figure}</strong> {e.text}
              </p>
              <p className="evidence-note">
                {e.scope} <span className="evidence-source">Source: {e.source}.</span>
              </p>
            </div>
          ))}
        </section>

        <section className="home-section problem-band" aria-labelledby="problem-title">
          <h2 id="problem-title">The problem</h2>
          <div className="problem-cols">
            {PROBLEM_COLS.map((c) => (
              <div key={c.title}>
                <h3>{c.title}</h3>
                <p>{c.text}</p>
              </div>
            ))}
          </div>
          <p className="scope-line" data-scope="languages">
            <strong>Tested today:</strong> Tamil/Tanglish mechanic and Hindi customer, with English as a companion.{' '}
            <span className="roadmap-tag">Roadmap</span> Designed to extend to more Indian languages, one pair at a time, as each is tested and reviewed by native speakers.
          </p>
        </section>

        <section className="home-section" id="how" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <p className="how-principle">
            <strong>Rules decide. AI proposes. Customer confirms.</strong> Speech recognition and translation propose; Greenlight's rules price, total and record; only the customer's tap approves.
          </p>
          <ol className="how4">
            {STEPS.map((s, i) => (
              <li key={s.title} className={`how4-card how4-${s.who}`} data-step={i + 1}>
                <span className="how4-top">
                  <span className="how4-n">{i + 1}</span>
                  <span className="how4-icon" aria-hidden="true">
                    <Icon name={s.icon} size={18} />
                  </span>
                </span>
                <strong>{s.title}</strong>
                <span className="how4-text">{s.text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="home-section verify-teaser" aria-labelledby="record-title">
          <div>
            <h2 id="record-title">A record anyone can verify</h2>
            <p>Every confirmation is appended to a hash-chained record. Download it from the receipt and check it at /verify, in the browser: changing any entry makes the check fail.</p>
            <a className="button secondary" href="/verify">
              <Icon name="shield" size={18} />
              <span>Verify a record</span>
            </a>
          </div>
          <figure className="mini-receipt" aria-label="Example Decision Receipt (sample values from scenario S1)">
            <header>
              <Mark size={22} />
              <strong>Decision Receipt</strong>
              <span className="mini-sample">Example · sample values</span>
            </header>
            <dl>
              <div>
                <dt>Brake pad set (front)</dt>
                <dd>₹480</dd>
              </div>
              <div>
                <dt>Chain set</dt>
                <dd>₹120</dd>
              </div>
              <div className="mini-total">
                <dt>Confirmed by tap</dt>
                <dd>₹600</dd>
              </div>
            </dl>
            <p className="mini-later">Later: Horn ₹250</p>
            <figcaption>{DISCLAIMER.en}</figcaption>
          </figure>
        </section>

        <footer className="home-foot">
          <div className="home-foot-brand">
            <Mark size={20} />
            <span data-credit="footer">{FOOTER_CREDIT}</span>
          </div>
          <nav aria-label="Links">
            <a href={REPO_URL} rel="noreferrer">
              <Icon name="github" size={16} /> GitHub
            </a>
            <a href={README_URL}>README</a>
            <a href="/verify">Verify a record</a>
            <a href="/LICENSE.txt">Licence and NOTICE</a>
            <a href="/diag/mic">Microphone check</a>
            <a href="/diag">Status</a>
          </nav>
        </footer>
      </main>
    </>
  );
}
