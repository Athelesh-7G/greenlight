// Shared Sarvam HTTP client implementing the provider error taxonomy (PLAN 9.2).
//   402 -> balance exhausted, never retried
//   403 -> key problem, never retried
//   429 / 503 -> at most 2 retries with jittered backoff (not 429 seat_budget_exhausted_error: no retry)
//   timeout or connection error -> one retry with jittered backoff (B5); 402/403/seat budget -> never retried
//   anything else -> surfaced with its body, no retry
// It never falls back to another model, and the API key never appears in errors or logs.

export const SARVAM_BASE_URL = 'https://api.sarvam.ai';

export type ProviderErrorKind =
  | 'balance_exhausted'
  | 'auth'
  | 'rate_limited'
  | 'timeout'
  | 'request'
  | 'server'
  | 'network'
  | 'bad_response'
  /** Phase 1.1: the caller's operation already ended (a sibling call failed, or its deadline passed); no further
   * attempt was made. Says nothing about the provider side of a request already sent. */
  | 'aborted';

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status: number | null;
  readonly body: string | null;
  readonly attempts: number;

  constructor(kind: ProviderErrorKind, message: string, status: number | null, body: string | null, attempts: number) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
    this.status = status;
    this.body = body;
    this.attempts = attempts;
  }
}

export interface HttpDeps {
  readonly fetch: typeof globalThis.fetch;
  readonly sleep: (ms: number) => Promise<void>;
  readonly random: () => number;
}

export const defaultHttpDeps: HttpDeps = {
  fetch: (input, init) => globalThis.fetch(input, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
};

export interface SarvamRequest {
  readonly path: string;
  readonly apiKey: string;
  /** JSON object (sent as application/json) or FormData (multipart). A fresh body is built per attempt. */
  readonly body: () => FormData | Record<string, unknown>;
  readonly timeoutMs: number;
  /** Phase 1.1: the operation's signal. Once aborted, no new attempt starts (also after a backoff) and an attempt in
   * flight is aborted locally. */
  readonly signal?: AbortSignal;
}

export interface SarvamResponse {
  readonly status: number;
  readonly json: unknown;
  readonly attempts: number;
}

export const MAX_RATE_LIMIT_RETRIES = 2;
/** One retry in total for a timeout or a connection (network) error. */
export const MAX_TIMEOUT_RETRIES = 1;

/** Sarvam error code from a body like {"error":{"code":"..."}}, if present. */
export function errorCode(body: string | null): string | null {
  if (!body) return null;
  try {
    const parsed = JSON.parse(body) as { error?: { code?: unknown } };
    return typeof parsed.error?.code === 'string' ? parsed.error.code : null;
  } catch {
    return null;
  }
}

export function classifyStatus(status: number, body: string | null = null): ProviderErrorKind {
  if (status === 402) return 'balance_exhausted';
  // A 429 that means "top up needed" is not cleared by retrying (docs: errors-troubleshooting).
  if (status === 429 && errorCode(body) === 'seat_budget_exhausted_error') return 'balance_exhausted';
  if (status === 401 || status === 403) return 'auth';
  if (status === 429 || status === 503) return 'rate_limited';
  if (status >= 500) return 'server';
  return 'request';
}

/** Jittered exponential backoff: base 500 ms, 1000 ms, ... plus up to 50% jitter. */
export function backoffMs(retryIndex: number, random: () => number): number {
  const base = 500 * 2 ** retryIndex;
  return Math.round(base + base * 0.5 * random());
}

/** A short code for a fetch failure (for example ENOTFOUND, ECONNRESET, UND_ERR_CONNECT_TIMEOUT); never a body. */
export function causeCode(err: unknown): string {
  const cause = (err as { cause?: { code?: unknown; name?: unknown } } | null)?.cause;
  if (cause && typeof cause.code === 'string') return cause.code;
  if (cause && typeof cause.name === 'string') return cause.name;
  return err instanceof Error ? err.name : 'unknown';
}

function isTimeout(err: unknown): boolean {
  return err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
}

export async function sarvamRequest(req: SarvamRequest, deps: HttpDeps = defaultHttpDeps): Promise<SarvamResponse> {
  let rateLimitRetries = 0;
  let timeoutRetries = 0;
  let attempts = 0;

  const stopped = () => new ProviderError('aborted', `${req.path} not attempted again: the operation already ended`, null, null, attempts);
  for (;;) {
    if (req.signal?.aborted) throw stopped();
    attempts += 1;
    const body = req.body();
    const headers: Record<string, string> = { 'api-subscription-key': req.apiKey };
    let payload: FormData | string;
    if (body instanceof FormData) {
      payload = body;
    } else {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    let res: Response;
    try {
      res = await deps.fetch(`${SARVAM_BASE_URL}${req.path}`, {
        method: 'POST',
        headers,
        body: payload,
        signal: req.signal ? AbortSignal.any([AbortSignal.timeout(req.timeoutMs), req.signal]) : AbortSignal.timeout(req.timeoutMs),
      });
    } catch (err) {
      if (req.signal?.aborted) throw stopped();
      const timeout = isTimeout(err);
      if (timeoutRetries < MAX_TIMEOUT_RETRIES) {
        await deps.sleep(backoffMs(0, deps.random));
        timeoutRetries += 1;
        continue;
      }
      if (timeout) throw new ProviderError('timeout', `${req.path} timed out after ${req.timeoutMs} ms`, null, null, attempts);
      throw new ProviderError('network', `${req.path} network error: ${causeCode(err)}`, null, null, attempts);
    }

    const text = await res.text();
    if (res.ok) {
      try {
        return { status: res.status, json: JSON.parse(text) as unknown, attempts };
      } catch {
        throw new ProviderError('bad_response', `${req.path} returned non-JSON`, res.status, text, attempts);
      }
    }

    const kind = classifyStatus(res.status, text);
    if (kind === 'rate_limited' && rateLimitRetries < MAX_RATE_LIMIT_RETRIES) {
      await deps.sleep(backoffMs(rateLimitRetries, deps.random));
      rateLimitRetries += 1;
      continue;
    }
    throw new ProviderError(kind, `${req.path} failed with HTTP ${res.status}`, res.status, text, attempts);
  }
}
