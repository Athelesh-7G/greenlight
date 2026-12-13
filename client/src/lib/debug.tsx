// ?debug=1 overlay (B3 fix 7): tap-to-view time per action, measured in the browser. Kept for the session so it
// survives the /c/<token> -> /c redirect. Also exposed as window.__glDebug for the scripted browser check.
import { useEffect, useState } from 'react';

export interface Timing {
  readonly action: string;
  readonly ms: number;
  readonly at: number;
}

const KEY = 'gl_debug';
export function readEnabled(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get('debug') === '1') sessionStorage.setItem(KEY, '1');
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return new URLSearchParams(window.location.search).get('debug') === '1';
  }
}

const timings: Timing[] = [];
const listeners = new Set<() => void>();
declare global {
  interface Window {
    __glDebug?: Timing[];
  }
}

export function startTiming(action: string): () => void {
  const t0 = performance.now();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    timings.push({ action, ms: Math.round(performance.now() - t0), at: Date.now() });
    if (timings.length > 50) timings.shift();
    window.__glDebug = [...timings];
    for (const l of listeners) l();
  };
}

export function DebugOverlay() {
  const [enabled] = useState(readEnabled);
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  if (!enabled) return null;
  return (
    <aside className="debug-overlay" aria-label="Debug timings">
      <strong>tap → view (ms) · {window.__glTransport ?? 'sse'}</strong>
      {timings.slice(-8).map((t) => (
        <div key={`${t.at}-${t.action}`}>
          {t.action}: {t.ms}
        </div>
      ))}
    </aside>
  );
}

/** taps-and-stats Task D: the last measured round trip of an action on this device (ms), or null if none yet. */
export function lastTiming(action: string): number | null {
  for (let i = timings.length - 1; i >= 0; i -= 1) if (timings[i]!.action === action) return timings[i]!.ms;
  return null;
}

/** Re-renders the caller whenever a new timing is recorded on this device. */
export function useTimingsTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return tick;
}
