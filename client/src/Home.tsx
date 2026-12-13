// Home (DEC-385): the voice-first consent layer, its wedges (garage and RO live; electrician and plumber next), the
// actions and the animation in the first screen; then a proof strip, the problem, voice and tap, how it works, and a
// record anyone can verify. Only claims the code supports (docs/CLAIMS.md). No remote asset.
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { BusinessSection, DemoJobSection, HandsFreeSection } from './home-sections.tsx';
import { FOOTER_CREDIT, HOSTED_DEMO_LABEL, HOSTED_DEMO_TITLE, HOSTED_DEMO_URL, hostedDemoLink, publicSafeHref, REPO_URL } from '../../config/branding.ts';
import { Icon, type IconName } from './ui/Icon.tsx';
import { AppBar } from './ui/components.tsx';
import { HeroDemo } from './ui/HeroDemo.tsx';
import { scheduleVadPreload } from './lib/voice/vad-preload.ts';
import { Mark } from './ui/Wordmark.tsx';

export const HEADLINE = "The voice-first consent layer for Bharat's service jobs.";
export const SUBHEAD = "Explain in your language. Hear in theirs. Every choice priced by rules, confirmed by the customer's own tap, and sealed in a record anyone can verify.";
export const BENEFITS: ReadonlyArray<{ icon: IconName; title: string; text: string }> = [
  { icon: 'wrench', title: 'Hands-free for the mechanic or technician', text: 'Keeps listening while hands are busy. Speak findings and commands; a tap sends and sets prices.' },
  { icon: 'user', title: 'Understood by the customer', text: 'Hears the reasons in Hindi or Telugu, asks by voice, chooses within a budget.' },
  { icon: 'receipt', title: 'Confirmed by tap, proven by record', text: "Only the customer's tap authorises work. Anyone can verify the record." },
];
export const OPEN_LIVE_RO = 'Open the live RO service';
export interface EntryCard {
  readonly key: 'live-garage' | 'live-ro';
  readonly href: string;
  readonly title: string;
  readonly icon: IconName;
}
/** DEC-236: the two Live entries of equal weight (garage first), only on a Live server with GL_DOMAIN_RO=1; else null. */
export function entryCards(live: LiveState): EntryCard[] | null {
  if (live.kind !== 'known' || live.mode !== 'live' || !live.domainRo) return null;
  return [
    { key: 'live-garage', href: '/garage', title: OPEN_LIVE_GARAGE, icon: 'wrench' },
    { key: 'live-ro', href: '/garage?domain=ro', title: OPEN_LIVE_RO, icon: 'wrench' },
  ];
}

/** The repository README, copied into the client build (client/vite.config.ts), so it works offline and keyless. */
const README_URL = '/README.md';

const PublicConfig = z.object({ liveAvailable: z.boolean(), mode: z.enum(['live', 'sample']).optional(), sampleEnabled: z.boolean().optional(), liveDemoUrl: z.string().nullable().optional(), domainRo: z.literal(true).optional(), voice: z.literal(true).optional() });
export type LiveState = { kind: 'checking' } | { kind: 'known'; liveAvailable: boolean; mode: 'live' | 'sample'; sampleEnabled: boolean; liveDemoUrl: string | null; domainRo?: boolean } | { kind: 'unreachable' };

function useLiveState(initialLive: boolean | null): LiveState {
  const [state, setState] = useState<LiveState>(initialLive === null ? { kind: 'checking' } : { kind: 'known', liveAvailable: initialLive, mode: initialLive ? 'live' : 'sample', sampleEnabled: !initialLive, liveDemoUrl: null });
  useEffect(() => {
    let cancelled = false;
    let cancelPreload = () => undefined as void;
    fetch('/api/config', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const parsed = PublicConfig.parse(await res.json());
        const url = parsed.liveDemoUrl && /^https:\/\//.test(parsed.liveDemoUrl) ? publicSafeHref(parsed.liveDemoUrl, window.location.origin) : null;
        // DEC-389: with voice commands on, a desktop homepage warms the voice detector's files for the garage.
        if (!cancelled && parsed.voice) cancelPreload = scheduleVadPreload('home');
        if (!cancelled) setState({ kind: 'known', liveAvailable: parsed.liveAvailable, mode: parsed.mode ?? (parsed.liveAvailable ? 'live' : 'sample'), sampleEnabled: parsed.sampleEnabled ?? !parsed.liveAvailable, liveDemoUrl: url, ...(parsed.domainRo ? { domainRo: true } : {}) });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: 'unreachable' });
      });
    return () => {
      cancelled = true;
      cancelPreload();
    };
  }, []);
  return state;
}

/** Proof strip: each line is checkable in the repository (docs/CLAIMS.md, LICENSE). */
const PROOF = ['Tamil · Hindi · Telugu · English', 'Garage and RO service working', 'Rules price the work, never AI', 'Open source, MIT'];

const PROBLEM_COLS: ReadonlyArray<{ title: string; text: string }> = [
  { title: "Why it's a problem", text: 'The mechanic explains in one language; the customer hears another. A nod becomes a price only half understood, and afterwards nobody holds a clear record of what was agreed.' },
  { title: "Who it's for", text: 'Mechanics and technicians who explain the work, customers who decide what to fix and what to pay, and service businesses that want a clear record of both.' },
  { title: 'What changes', text: "Findings understood in the customer's language, questions that travel both ways, an explicit choice within a budget, and a record anyone can verify." },
];

const VOICE_CARDS: ReadonlyArray<{ icon: IconName; title: string; text: string }> = [
  { icon: 'mic', title: 'Always listening, never in the way', text: 'Once started, it keeps listening while hands are busy and pauses while the app is speaking. Say “stop listening” or tap; it also stops after 20 minutes without a command. Audio is not stored.' },
  { icon: 'chat', title: "Say it, don't tap it", text: 'Choose work, move between screens, accept findings and start a question by voice, with commands in Tamil, Hindi or English. A Telugu customer listens and asks questions in Telugu.' },
  { icon: 'check', title: 'Tap where it counts', text: 'Sending and confirming are always a deliberate tap, because consent must be.' },
];

const STEPS: ReadonlyArray<{ who: 'mechanic' | 'customer' | 'conversation' | 'consent'; icon: IconName; title: string; text: string }> = [
  { who: 'mechanic', icon: 'mic', title: 'The mechanic explains', text: 'The mechanic or technician speaks Tamil or Tanglish, reviews the transcript and findings, accepts them by tap or voice, and shares the reasons and rate-card items.' },
  { who: 'customer', icon: 'phone', title: 'The customer understands and asks', text: 'The customer hears the explanation in Hindi or Telugu, with English, reviews the work and asks questions by voice. Each question reaches the mechanic or technician in Tamil.' },
  { who: 'conversation', icon: 'chat', title: 'The reply comes back', text: "The mechanic or technician answers in Tamil and checks the answer's Tamil read-back before it goes. The customer receives the reply in their own language." },
  { who: 'consent', icon: 'check', title: 'The customer chooses and confirms', text: 'The customer chooses work within a budget, reviews the exact items, prices and versions, and confirms with their own tap. The decision is recorded and can be verified.' },
];

export interface HeroCta {
  readonly key: 'live-garage' | 'open-sample';
  readonly href: string;
  readonly label: string;
  readonly icon: IconName;
  readonly variant: 'primary' | 'secondary';
}
export const OPEN_LIVE_GARAGE = 'Open the live garage';

/** The hero's actions. Batch G (G1, DEC-200; was F2, DEC-198): on a Live server "Open the Live garage", with
 * "Explore the demo" beside it only when the Guided demo is enabled (GL_SAMPLE_ENABLED=1; /sample is a 404 otherwise).
 * The keyless app, or while the mode is unknown: only "Explore the demo", as before. */
export function heroCtas(live: LiveState): HeroCta[] {
  const isLive = live.kind === 'known' && live.mode === 'live';
  const sampleOn = live.kind !== 'known' || live.sampleEnabled;
  const demo = (variant: HeroCta['variant']): HeroCta => ({ key: 'open-sample', href: '/sample', label: 'Go to the guided demo', icon: 'play', variant });
  if (!isLive) return sampleOn ? [demo('primary')] : [];
  const out: HeroCta[] = [{ key: 'live-garage', href: '/garage', label: OPEN_LIVE_GARAGE, icon: 'wrench', variant: 'primary' }];
  if (sampleOn) out.push(demo('secondary'));
  return out;
}

export function Home({ initialLive }: { initialLive: boolean | null }) {
  const live = useLiveState(initialLive);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const hostedRaw = hostedDemoLink(HOSTED_DEMO_URL, origin);
  const hostedDemo = hostedRaw && publicSafeHref(hostedRaw, origin);
  const entries = entryCards(live);
  const all = heroCtas(live);
  const open = entries ?? all.filter((c) => c.key === 'live-garage').map((c) => ({ key: c.key, href: c.href, title: c.label, icon: c.icon }));
  const demo = all.find((c) => c.key === 'open-sample');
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
            <ul className="wedges" aria-label="Services">
              <li className="wedge wedge-live">
                Garage <span>Working</span>
              </li>
              <li className="wedge wedge-live">
                RO service <span>Working</span>
              </li>
              <li className="wedge">
                Electrician <span className="roadmap-tag">Next</span>
              </li>
              <li className="wedge">
                Plumber <span className="roadmap-tag">Next</span>
              </li>
            </ul>
            <h1 id="hero-title">{HEADLINE}</h1>
            <p className="hero-lede">{SUBHEAD}</p>
            <ul className="hero-benefits">
              {BENEFITS.map((b) => (
                <li key={b.title}>
                  <span className="hero-benefit-icon" aria-hidden="true">
                    <Icon name={b.icon} size={18} />
                  </span>
                  <span>
                    <strong>{b.title}</strong>
                    <span>{b.text}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="hero-actions">
              <div className="hero-ctas">
                {open.map((e) => (
                  <a key={e.key} className="button primary" href={e.href} data-action={e.key}>
                    <Icon name={e.icon} size={18} />
                    <span>{e.title}</span>
                  </a>
                ))}
                {demo && (
                  <a className={`button ${demo.variant} hero-row-start`} href={demo.href} data-action={demo.key}>
                    <Icon name={demo.icon} size={18} />
                    <span>{demo.label}</span>
                  </a>
                )}
                <a className={`button secondary${demo ? '' : ' hero-row-start'}`} href="#how">
                  <span>See how it works</span>
                  <Icon name="arrow-right" size={18} />
                </a>
              </div>
              <p className="hero-links">
                <a className="button quiet" href={REPO_URL} target="_blank" rel="noopener noreferrer" data-action="view-code">
                  <Icon name="github" size={18} />
                  <span>View on GitHub</span>
                </a>
                {hostedDemo && (
                  <a className="button quiet" href={hostedDemo} target="_blank" rel="noopener noreferrer" data-action="hosted-demo" title={HOSTED_DEMO_TITLE}>
                    <Icon name="link" size={18} />
                    <span>{HOSTED_DEMO_LABEL}</span>
                  </a>
                )}
                {live.kind === 'known' && live.liveDemoUrl && (
                  <a className="button quiet" href={live.liveDemoUrl} target="_blank" rel="noopener noreferrer" data-action="open-live">
                    <Icon name="bolt" size={18} />
                    <span>Live demo</span>
                  </a>
                )}
              </p>
            </div>
            {live.kind === 'unreachable' && (
              <p className="status status-stale" role="status">
                <Icon name="alert" size={18} className="status-icon" />
                <span>Could not reach the Greenlight server. Check that it is running, then reload.</span>
              </p>
            )}
          </div>
          <div className="hero-visual">
            <p className="hero-concrete">
              <strong>Speak Tamil. Heard in Hindi or Telugu. Only the customer's tap approves.</strong>
            </p>
            <HeroDemo />
          </div>
        </section>

        <ul className="proof-strip" aria-label="At a glance">
          {PROOF.map((p) => (
            <li key={p}>
              <Icon name="check" size={16} />
              <span>{p}</span>
            </li>
          ))}
        </ul>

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
            <strong>Working today:</strong> a mechanic or technician speaking Tamil or Tanglish (with a Hindi, Telugu or English customer), Hindi (with Telugu or English) or English (with Hindi or Telugu), in garages and RO service.{' '}
            <span className="roadmap-tag">Roadmap</span> Next: electricians and plumbers, and more languages one pair at a time, each reviewed by native speakers.
          </p>
        </section>

        <section className="home-section voice-band" aria-labelledby="voice-title">
          <h2 id="voice-title">Speak naturally. Tap where it counts.</h2>
          <div className="voice-cards">
            {VOICE_CARDS.map((c) => (
              <div key={c.title} className="voice-card">
                <span className="hero-benefit-icon" aria-hidden="true">
                  <Icon name={c.icon} size={18} />
                </span>
                <h3>{c.title}</h3>
                <p>{c.text}</p>
              </div>
            ))}
          </div>
        </section>

        <HandsFreeSection />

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
            <p>Every confirmation is sealed in a hash-chained record with a fingerprint and QR the customer can check. Download it, drop it on /verify, and it is checked in your browser; nothing is uploaded. Change any entry and the check fails.</p>
            <a className="button secondary" href="/verify">
              <Icon name="shield" size={18} />
              <span>Verify a record</span>
            </a>
          </div>
          <figure className="mini-receipt" aria-label="Example Decision Receipt (values from the sample record on /verify)">
            <header>
              <Mark size={22} />
              <strong>Decision Receipt</strong>
              <span className="mini-sample">Example · from the sample record</span>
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
            <figcaption>A tamper-evident record of what the customer authorised by tapping Confirm. Not a bill, invoice, contract or proof of payment. The values are those of the sample record (samples/receipt-seed.json) that /verify loads.</figcaption>
          </figure>
        </section>

        <DemoJobSection />

        <BusinessSection />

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
