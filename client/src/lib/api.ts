// Fetch helpers. Every change carries a fresh client-generated command_id (idempotency, A2).
import { reportVoiceResult } from './voice/source.ts';
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; code: string; message: string };

export function newCommandId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: Record<string, unknown>): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body ? { 'content-type': 'application/json' } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) return { ok: false, status: res.status, code: String(json['code'] ?? 'ERROR'), message: String(json['message'] ?? 'Something went wrong') };
    return { ok: true, status: res.status, data: json as T };
  } catch {
    return { ok: false, status: 0, code: 'NETWORK', message: 'No connection. Check the network and try again.' };
  }
}

/** A state-changing call: adds a new command_id, or the given one (finale Phase 1: a send restored after a
 * refresh reuses the id it was first sent with, so the server treats a repeat as a duplicate). */
export async function command<T>(method: 'POST' | 'PATCH' | 'DELETE', url: string, body: Record<string, unknown> = {}, commandId?: string): Promise<ApiResult<T>> {
  const r = await api<T>(method, url, { ...body, command_id: commandId ?? newCommandId() });
  // DEC-305: a voice-cited request reports its outcome to the voice queue (per-action done / failed in the feed).
  const voiceId = body['source'] === 'stt' && typeof body['commandId'] === 'string' ? body['commandId'] : null;
  if (voiceId) reportVoiceResult(voiceId, r.ok ? { ok: true } : { ok: false, code: r.code, message: r.message });
  return r;
}

export function navigate(path: string): void {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
