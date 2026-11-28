import { useEffect, useState } from 'react';
import { z } from 'zod';

export const PRODUCT_LINE =
  'Greenlight lets a customer hear a repair explained in their own language, ask the mechanic questions, choose individual repairs within a budget, and authorise the exact items, prices and versions, with every decision recorded.';

const PublicConfig = z.object({ liveAvailable: z.boolean() });

type LiveState = { kind: 'checking' } | { kind: 'known'; liveAvailable: boolean } | { kind: 'unreachable' };

function useLiveState(initialLive: boolean | null): LiveState {
  const [state, setState] = useState<LiveState>(
    initialLive === null ? { kind: 'checking' } : { kind: 'known', liveAvailable: initialLive },
  );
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

function LiveCard({ state }: { state: LiveState }) {
  let icon = '…';
  let text = 'Checking speech provider…';
  let tone = 'muted';
  if (state.kind === 'known' && state.liveAvailable) {
    icon = '✓';
    text = 'Speech provider connected';
    tone = 'ok';
  } else if (state.kind === 'known') {
    icon = '!';
    text = 'Speech provider key not set';
    tone = 'pending';
  } else if (state.kind === 'unreachable') {
    icon = '!';
    text = 'Could not reach the Greenlight server. Check that it is running, then reload.';
    tone = 'stale';
  }
  return (
    <section className="card" aria-labelledby="live-title">
      <h2 id="live-title">Live mode</h2>
      <p className="card-sub">Real microphone, real speech provider. A mechanic and a customer on two devices.</p>
      <p className={`status status-${tone}`} role="status" data-live={state.kind === 'known' ? String(state.liveAvailable) : undefined}>
        <span className="status-icon" aria-hidden="true">
          {icon}
        </span>
        <span>{text}</span>
      </p>
      {state.kind === 'known' && !state.liveAvailable && (
        <p className="hint">To enable Live mode, set SARVAM_API_KEY in .env and restart. Sample mode needs no key.</p>
      )}
    </section>
  );
}

export function Home({ initialLive }: { initialLive: boolean | null }) {
  const live = useLiveState(initialLive);
  return (
    <main className="page">
      <header className="masthead">
        <h1>Greenlight</h1>
        <p className="lede">{PRODUCT_LINE}</p>
        <p className="langs" lang="hi">
          हिंदी
          <span aria-hidden="true"> · </span>
          <span lang="ta">தமிழ்</span>
        </p>
      </header>

      <button type="button" className="primary" disabled aria-describedby="sample-note">
        Sample mode (arrives in B6)
      </button>
      <p id="sample-note" className="hint">
        Sample mode will play a recorded dialogue. It is labelled as a sample and never mixed with a live session.
      </p>

      <LiveCard state={live} />

      <a className="button primary" href="/garage">
        Garage workspace (Live)
      </a>
      <p className="hint">For the mechanic. The customer opens the link or QR code the garage shares.</p>

      <footer className="foot">
        <a href="/diag/mic">Microphone check</a>
      </footer>
    </main>
  );
}
