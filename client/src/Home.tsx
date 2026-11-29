// B7 home. In five seconds: what Greenlight does (headline, one line, the five-beat product vignette) and how to try
// it without a key. Real content only: no statistics, testimonials or market figures (PLAN 17). Live mode keeps its
// affordances (provider status, the garage workspace). No remote asset: the vignette is CSS/SVG.
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { DISCLAIMER } from '../../src/render/receipt.ts';
import { Icon } from './ui/Icon.tsx';
import { AppBar, StatusPill } from './ui/components.tsx';
import { HeroDemo } from './ui/HeroDemo.tsx';
import { RunItLive, WhatsReal } from './ui/Provenance.tsx';
import { Mark } from './ui/Wordmark.tsx';

export const PRODUCT_LINE = 'Greenlight helps mechanics explain repair findings in their own language, lets customers understand and question the work in theirs, and records exactly what they approve.';

/** The repository README, copied into the client build (client/vite.config.ts), so it works offline and keyless. */
const README_URL = '/README.md';
const REPO_URL = 'https://github.com/Athelesh-7G/greenlight';

const PublicConfig = z.object({ liveAvailable: z.boolean(), mode: z.enum(['live', 'sample']).optional(), sampleEnabled: z.boolean().optional() });
type LiveState = { kind: 'checking' } | { kind: 'known'; liveAvailable: boolean; mode: 'live' | 'sample'; sampleEnabled: boolean } | { kind: 'unreachable' };

function useLiveState(initialLive: boolean | null): LiveState {
  const [state, setState] = useState<LiveState>(initialLive === null ? { kind: 'checking' } : { kind: 'known', liveAvailable: initialLive, mode: initialLive ? 'live' : 'sample', sampleEnabled: !initialLive });
  useEffect(() => {
    let cancelled = false;
    fetch('/api/config', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const parsed = PublicConfig.parse(await res.json());
        if (!cancelled) setState({ kind: 'known', liveAvailable: parsed.liveAvailable, mode: parsed.mode ?? (parsed.liveAvailable ? 'live' : 'sample'), sampleEnabled: parsed.sampleEnabled ?? !parsed.liveAvailable });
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

function LiveStatus({ state }: { state: LiveState }) {
  // Neutral, never green: "connected" is a configuration fact, not a confirmation.
  if (state.kind === 'checking') return <StatusPill tone="muted" icon="clock">Checking speech provider…</StatusPill>;
  if (state.kind === 'unreachable')
    return (
      <p className="status status-stale" role="status">
        <Icon name="alert" size={18} className="status-icon" />
        <span>Could not reach the Greenlight server. Check that it is running, then reload.</span>
      </p>
    );
  return (
    <span role="status" data-live={String(state.liveAvailable)}>
      {state.liveAvailable ? (
        <StatusPill tone="neutral" icon="shield">
          Speech provider connected
        </StatusPill>
      ) : (
        <StatusPill tone="pending" icon="alert">
          Speech provider key not set
        </StatusPill>
      )}
    </span>
  );
}

const PROBLEMS = [
  { icon: 'chat' as const, text: 'Repair findings are explained in a language the customer may not share.' },
  { icon: 'info' as const, text: 'The customer is unsure what exactly was agreed: which repairs, at what price.' },
  { icon: 'receipt' as const, text: 'Afterwards, there is no clear record of what was approved.' },
];
const STEPS = [
  { title: 'Selvam speaks Tamil', text: 'The mechanic records what he found, checks the Tamil transcript and decides each item from the price list.' },
  { title: 'Deepak hears it in Hindi', text: 'The reasons arrive in Hindi, labelled machine-translated, with an English line beneath. He can ask questions by voice.' },
  { title: 'Deepak chooses within a budget', text: 'Prices and totals come from the rate card, never from a translation. He picks what to do now and what can wait.' },
  { title: 'One tap approves; the record is sealed', text: 'Only a deliberate tap on Confirm authorises the exact items, prices and versions. Every step is in a tamper-evident record.' },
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
            <h1 id="hero-title">Say it in Tamil. They hear it in Hindi. They approve it with one tap.</h1>
            <p className="hero-lede">{PRODUCT_LINE}</p>
            <p className="hero-hi" lang="hi">
              तमिल में बोलिए। ग्राहक हिंदी में सुनें। एक टैप में मंज़ूरी।
            </p>
            <div className="hero-ctas">
              {sampleOn && (
                <a className={`button ${isLive ? 'secondary' : 'primary'} large`} href="/sample" data-action="open-sample">
                  <Icon name="play" />
                  <span>Try it now (no key needed)</span>
                </a>
              )}
              {isLive && (
                <a className="button primary large" href="/garage">
                  <Icon name="wrench" />
                  <span>Open the garage workspace</span>
                </a>
              )}
              <a className="button quiet large" href="#how">
                <span>See how it works</span>
                <Icon name="arrow-right" />
              </a>
            </div>
            <div className="hero-status">
              <LiveStatus state={live} />
              <span className="hero-pair">
                <span lang="ta">தமிழ்</span> mechanic · <span lang="hi">हिन्दी</span> customer
              </span>
            </div>
          </div>
          <HeroDemo />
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
            <h2 id="try-title">What you can try right now</h2>
            <p>
              Sample mode runs five recorded Tamil-Hindi conversations in this app. Greenlight's own logic runs live here: extraction, prices, budget options, the confirm tap, the record and its verification. The Sarvam speech and translation results are real outputs recorded once, and every one is labelled with where it came from.
            </p>
            <div className="hero-ctas">
              {sampleOn ? (
                <a className="button primary" href="/sample">
                  <Icon name="play" />
                  <span>Try it now (no key needed)</span>
                </a>
              ) : (
                <p className="hint">Sample mode is off on this server (it runs Live).</p>
              )}
              <button type="button" className="quiet" onClick={() => setWhatsReal((x) => !x)} aria-expanded={whatsReal} data-action="whats-real">
                <Icon name="info" size={18} />
                <span>What's real here</span>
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
