// B7 home. In five seconds: what Greenlight does (headline, one line, the five-beat product vignette) and how to try
// it without a key. Real content only: no statistics, testimonials or market figures (PLAN 17). Live mode keeps its
// affordances (provider status, the garage workspace). No remote asset: the vignette is CSS/SVG.
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { DISCLAIMER } from '../../src/render/receipt.ts';
import { Icon } from './ui/Icon.tsx';
import { AppBar } from './ui/components.tsx';
import { HeroDemo } from './ui/HeroDemo.tsx';
import { RunItLive, WhatsReal } from './ui/Provenance.tsx';
import { Mark } from './ui/Wordmark.tsx';

export const PRODUCT_LINE = 'Greenlight bridges the language gap between mechanics and customers. It turns spoken repair conversations into clear findings, translated explanations and a tamper-evident record of exactly what the customer chooses to approve.';
export const EYEBROW = 'A voice-first repair dialogue and consent protocol for multilingual garages.';
export const HEADLINE = 'Every repair should be understood. Every approval should be explicit.';

/** The repository README, copied into the client build (client/vite.config.ts), so it works offline and keyless. */
const README_URL = '/README.md';
const REPO_URL = 'https://github.com/Athelesh-7G/greenlight';

const PublicConfig = z.object({ liveAvailable: z.boolean(), mode: z.enum(['live', 'sample']).optional(), sampleEnabled: z.boolean().optional(), liveDemoUrl: z.string().nullable().optional() });
type LiveState = { kind: 'checking' } | { kind: 'known'; liveAvailable: boolean; mode: 'live' | 'sample'; sampleEnabled: boolean; liveDemoUrl: string | null } | { kind: 'unreachable' };

function useLiveState(initialLive: boolean | null): LiveState {
  const [state, setState] = useState<LiveState>(initialLive === null ? { kind: 'checking' } : { kind: 'known', liveAvailable: initialLive, mode: initialLive ? 'live' : 'sample', sampleEnabled: !initialLive, liveDemoUrl: null });
  useEffect(() => {
    let cancelled = false;
    fetch('/api/config', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const parsed = PublicConfig.parse(await res.json());
        const url = parsed.liveDemoUrl && /^https:\/\//.test(parsed.liveDemoUrl) ? parsed.liveDemoUrl : null;
        if (!cancelled) setState({ kind: 'known', liveAvailable: parsed.liveAvailable, mode: parsed.mode ?? (parsed.liveAvailable ? 'live' : 'sample'), sampleEnabled: parsed.sampleEnabled ?? !parsed.liveAvailable, liveDemoUrl: url });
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

const PROBLEMS = [
  { icon: 'chat' as const, text: 'Repair findings are explained in a language the customer may not share.' },
  { icon: 'info' as const, text: 'The customer is unsure what exactly was agreed: which repairs, at what price.' },
  { icon: 'receipt' as const, text: 'Afterwards, there is no clear record of what was approved.' },
];
const STEPS = [
  { title: "The mechanic's view", text: 'Selvam speaks Tamil or Tanglish. He checks the transcript, and each finding arrives with his own words, his urgency and the rate-card price for him to accept or dismiss.' },
  { title: 'The language bridge', text: "Selvam's reasons reach Deepak in Hindi, labelled machine-translated, with English beneath. Deepak's spoken questions reach Selvam in Tamil, and every answer is checked by a Tamil read-back before it is sent." },
  { title: "The customer's view", text: 'Deepak sees each repair, why it is needed and what it costs. He sets a budget if he wants one, and Greenlight computes what fits from the rate card, never from a translation.' },
  { title: 'Explicit selection', text: 'Deepak picks what to do now and what can wait, then reviews the exact items, prices and versions. Only his deliberate tap on Confirm authorises work; speech never does.' },
  { title: 'The recorded consent', text: 'Every step is appended to a hash-chained record. The Decision Receipt shows what was approved, and anyone can check the record at /verify. Change a price afterwards and the approval must be given again.' },
];

export function Home({ initialLive }: { initialLive: boolean | null }) {
  const live = useLiveState(initialLive);
  const [whatsReal, setWhatsReal] = useState(false);
  const sampleOn = live.kind !== 'known' || live.sampleEnabled;
  const isLive = live.kind === 'known' && live.mode === 'live';
  return (
    <>
      <AppBar>
        <a className="button quiet small" href="/verify">
          <Icon name="shield" size={18} />
          <span>Verify a record</span>
        </a>
      </AppBar>
      <main className="home">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="hero-eyebrow">{EYEBROW}</p>
            <h1 id="hero-title">{HEADLINE}</h1>
            <p className="hero-lede">{PRODUCT_LINE}</p>
            <div className="hero-ctas">
              {sampleOn ? (
                <a className="button primary large" href="/sample" data-action="open-sample">
                  <Icon name="play" />
                  <span>Explore the guided demo</span>
                </a>
              ) : (
                isLive && (
                  <a className="button primary large" href="/garage">
                    <Icon name="wrench" />
                    <span>Open the garage workspace</span>
                  </a>
                )
              )}
              <a className="button quiet large" href="#how">
                <span>See how it works</span>
                <Icon name="arrow-right" />
              </a>
              {live.kind === 'known' && live.liveDemoUrl && (
                <a className="button secondary large" href={live.liveDemoUrl} rel="noreferrer" data-action="open-live">
                  <Icon name="bolt" />
                  <span>Open live workspace</span>
                </a>
              )}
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
              <strong>Selvam speaks Tamil. Deepak hears Hindi. Only Deepak's tap approves.</strong>
            </p>
            <HeroDemo />
          </div>
        </section>

        <section className="home-section" aria-labelledby="problem-title">
          <h2 id="problem-title">The problem</h2>
          <ul className="problem-list">
            {PROBLEMS.map((p) => (
              <li key={p.text}>
                <span className="problem-icon" aria-hidden="true">
                  <Icon name={p.icon} />
                </span>
                <span>{p.text}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="home-section" id="how" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <p className="how-principle">
            <strong>Rules decide. AI proposes. Customer confirms.</strong> Speech recognition and translation propose; Greenlight's rules price, total and record; only the customer's tap approves.
          </p>
          <ol className="how-steps">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="how-n">{i + 1}</span>
                <strong>{s.title}</strong>
                <span className="hint">{s.text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="home-section try" aria-labelledby="try-title">
          <div>
            <h2 id="try-title">Explore the guided demo</h2>
            <p>
              Five recorded Tamil-Hindi conversations run in this app, and a coach walks you through each one on the real screens: Selvam's workspace and Deepak's phone, side by side on one case. <strong>Recorded AI responses. Greenlight's consent and decision logic runs live.</strong> Every speech and translation result says where it came from.
            </p>
            <div className="hero-ctas">
              {sampleOn ? (
                <a className="button primary" href="/sample">
                  <Icon name="play" />
                  <span>Explore the guided demo</span>
                </a>
              ) : (
                <p className="hint">The guided demo is off on this server (it runs Live).</p>
              )}
              <button type="button" className="quiet" onClick={() => setWhatsReal((x) => !x)} aria-expanded={whatsReal} data-action="whats-real">
                <Icon name="info" size={18} />
                <span>How the demo works</span>
              </button>
            </div>
            {whatsReal && <WhatsReal onClose={() => setWhatsReal(false)} />}
            <details className="run-live-disclosure">
              <summary>Run it live with your own Sarvam key</summary>
              <RunItLive />
            </details>
          </div>
        </section>

        <section className="home-section verify-teaser" aria-labelledby="record-title">
          <div>
            <h2 id="record-title">A record anyone can verify</h2>
            <p>Every confirmation is appended to a hash-chained record. Download it from the receipt and check it at /verify, in the browser: changing any entry makes the check fail.</p>
            <a className="button secondary" href="/verify">
              <Icon name="shield" size={18} />
              <span>Open /verify</span>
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
            <span>Built with Sarvam Saaras, Mayura and Bulbul.</span>
          </div>
          <nav aria-label="Links">
            <a href={REPO_URL} rel="noreferrer">
              <Icon name="github" size={16} /> GitHub
            </a>
            <a href={README_URL}>README and limitations</a>
            <a href="/verify">Verify a record</a>
            <a href="/LICENSE.txt">Licence and NOTICE</a>
            <a href="/diag/mic">Microphone check</a>
          </nav>
          <p className="hint">Tested pair: Tamil/Tanglish mechanic and Hindi customer. Other language pairs are available but untested.</p>
        </footer>
      </main>
    </>
  );
}
