// Landing (B5): what Greenlight is in one line, the two ways in, how it works, the tested language pair, and links
// to /verify and the README. Claims discipline (PLAN 17): no superlatives, no accuracy or legal claims.
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Icon } from './ui/Icon.tsx';
import { AppBar, StatusPill } from './ui/components.tsx';

export const PRODUCT_LINE =
  'Greenlight lets a customer hear a repair explained in their own language, ask the mechanic questions, choose individual repairs within a budget, and authorise the exact items, prices and versions, with every decision recorded.';

/** The repository README, copied into the client build (client/vite.config.ts), so it works offline and keyless. */
const README_URL = '/README.md';

const PublicConfig = z.object({ liveAvailable: z.boolean() });

type LiveState = { kind: 'checking' } | { kind: 'known'; liveAvailable: boolean } | { kind: 'unreachable' };

function useLiveState(initialLive: boolean | null): LiveState {
  const [state, setState] = useState<LiveState>(initialLive === null ? { kind: 'checking' } : { kind: 'known', liveAvailable: initialLive });
  useEffect(() => {
    let cancelled = false;
    fetch('/api/config', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const parsed = PublicConfig.parse(await res.json());
        if (!cancelled) setState({ kind: 'known', liveAvailable: parsed.liveAvailable });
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
  // Neutral, never green: "connected" is a configuration fact, not a confirmation (B5 colour rule).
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

export function Home({ initialLive }: { initialLive: boolean | null }) {
  const live = useLiveState(initialLive);
  return (
    <>
      <AppBar>
        <a className="button secondary small" href="/verify">
          <Icon name="shield" size={18} />
          <span>Verify a record</span>
        </a>
      </AppBar>
      <main className="page landing">
        <section className="hero">
          <h1>A repair, explained in the customer's language. Authorised by a deliberate tap.</h1>
          <p className="lede">{PRODUCT_LINE}</p>
          <p className="langs">
            <span className="chip" lang="ta">
              தமிழ் · Tamil mechanic
            </span>
            <span className="chip" lang="hi">
              हिन्दी · Hindi customer
            </span>
          </p>
        </section>

        <div className="mode-grid">
          <section className="card mode-card disabled" aria-labelledby="sample-title">
            <h2 id="sample-title">Try the sample conversation</h2>
            <p className="card-sub">A recorded Tamil-Hindi dialogue you can step through without any key. It is labelled as a sample and never mixed with a live case.</p>
            <StatusPill tone="muted" icon="clock">
              Available in the next build
            </StatusPill>
          </section>

          <section className="card mode-card" aria-labelledby="live-title">
            <h2 id="live-title">Live mode</h2>
            <p className="card-sub">Real microphone and speech provider. The mechanic uses a laptop or phone; the customer opens the link or QR code the garage shares.</p>
            <LiveStatus state={live} />
            {live.kind === 'known' && !live.liveAvailable && <p className="hint">To enable Live mode, set SARVAM_API_KEY in .env and restart. Typing works without a key.</p>}
            <a className="button primary" href="/garage">
              <Icon name="wrench" />
              <span>Open the garage workspace</span>
            </a>
          </section>
        </div>

        <section aria-labelledby="how-title" className="screen">
          <h2 id="how-title">How it works</h2>
          <ol className="how">
            <li>
              <span className="how-n">1</span>
              <span>
                <strong>Selvam speaks Tamil</strong>
                <span className="hint">The mechanic records what he found, checks the Tamil transcript and decides each item from the price list.</span>
              </span>
            </li>
            <li>
              <span className="how-n">2</span>
              <span>
                <strong>Deepak hears Hindi</strong>
                <span className="hint">The customer hears the reasons in Hindi, asks questions by voice and gets the mechanic's answer, labelled as machine-translated.</span>
              </span>
            </li>
            <li>
              <span className="how-n">3</span>
              <span>
                <strong>Deepak taps to confirm</strong>
                <span className="hint">Only a tap on Confirm authorises the exact items, prices and versions. Speech never approves anything.</span>
              </span>
            </li>
          </ol>
        </section>

        <p className="scope">
          <Icon name="info" size={18} />
          <span>Tested pair: Tamil/Tanglish mechanic and Hindi customer. Other language pairs are available but untested.</span>
        </p>

        <footer className="foot">
          <a href="/verify">Check a record (/verify)</a>
          <a href={README_URL}>README and limitations</a>
          <a href="/diag/mic">Microphone check</a>
        </footer>
      </main>
    </>
  );
}
