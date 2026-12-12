// Finale Phase 4 D4: the preflight's network probe. fetch + AbortSignal.timeout only (no https.get, no custom lookup:
// the old code passed the system resolver's IPv6 answer to a lookup that said "family 4", Node destroyed the socket
// synchronously and tls.connect threw "Cannot read properties of null (reading 'setServername')" inside a Promise
// executor, which crashed the whole preflight). Every failure comes back as a plain reason for a WARN or FAIL line.
import dns from 'node:dns';
import net from 'node:net';

export type HealthProbe =
  | { readonly ok: true; readonly status: number; readonly mode: string | null; readonly ms: number; readonly via: 'default' | 'ipv4'; readonly first_error?: string }
  | { readonly ok: false; readonly error: string; readonly ms: number; readonly via: 'default' | 'ipv4'; readonly first_error?: string };

const codeOf = (e: unknown): string => {
  const c = (e as { cause?: { code?: unknown } })?.cause?.code ?? (e as { code?: unknown })?.code;
  return typeof c === 'string' ? c : '';
};

/** A short, key-free reason for a failed request. */
export function failureReason(e: unknown, timeoutMs: number): string {
  const name = (e as { name?: string })?.name ?? '';
  if (name === 'TimeoutError' || name === 'AbortError') return `no answer in ${timeoutMs / 1000} s`;
  const code = codeOf(e);
  const msg = String((e as { cause?: { message?: string } })?.cause?.message ?? '');
  if (code === 'ECONNREFUSED') return 'connection refused';
  if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET' || code === 'EPIPE') return 'connection dropped';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'name does not resolve';
  if (code === 'ENETUNREACH' || code === 'EHOSTUNREACH' || code === 'EADDRNOTAVAIL' || code === 'EINVAL') return 'network unreachable';
  if (code.startsWith('ERR_TLS') || code.startsWith('ERR_SSL') || code === 'EPROTO' || /CERT|SSL|TLS|certificate/i.test(code + msg)) return 'TLS failed';
  return 'not reachable';
}

export async function healthOnce(url: string, timeoutMs: number, fetchImpl: typeof fetch = fetch): Promise<HealthProbe> {
  const t0 = performance.now();
  try {
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'cache-control': 'no-store' }, redirect: 'manual' });
    const text = await r.text().catch(() => '');
    let mode: string | null = null;
    try {
      const m = (JSON.parse(text) as { mode?: unknown }).mode;
      mode = typeof m === 'string' ? m : null;
    } catch {
      /* not JSON */
    }
    return { ok: true, status: r.status, mode, ms: Math.round(performance.now() - t0), via: 'default' };
  } catch (e) {
    return { ok: false, error: failureReason(e, timeoutMs), ms: Math.round(performance.now() - t0), via: 'default' };
  }
}

/** Prefer IPv4 for every later lookup in this process (the preflight is a short CLI run). */
export function preferIpv4(): void {
  dns.setDefaultResultOrder('ipv4first');
  net.setDefaultAutoSelectFamily(false);
}

/** One request; if it fails for any reason, ONE more with IPv4 preferred (a network with a broken IPv6 route). */
export async function probeHealth(url: string, o: { timeoutMs?: number; fetchImpl?: typeof fetch; ipv4?: () => void } = {}): Promise<HealthProbe> {
  const timeoutMs = o.timeoutMs ?? 8000;
  const first = await healthOnce(url, timeoutMs, o.fetchImpl);
  if (first.ok) return first;
  (o.ipv4 ?? preferIpv4)();
  const second = await healthOnce(url, timeoutMs, o.fetchImpl);
  return { ...second, via: 'ipv4', first_error: first.error };
}

/** The process-level safety net: anything unexpected prints ONE FAIL line (no stack, no environment) and exits 1. */
export function safetyNet(log: (s: string) => void = console.log, exit: (code: number) => void = (c) => process.exit(c)): (e: unknown) => void {
  return (e: unknown) => {
    const name = (e as { name?: string })?.name ?? 'Error';
    const msg = String((e as { message?: string })?.message ?? e).split('\n')[0]!.slice(0, 160);
    log(`FAIL  preflight              internal error (${name}: ${msg}); the checks above still stand. NOT READY.`);
    exit(1);
  };
}
export function installSafetyNet(): void {
  const h = safetyNet();
  process.on('uncaughtException', h);
  process.on('unhandledRejection', h);
}
