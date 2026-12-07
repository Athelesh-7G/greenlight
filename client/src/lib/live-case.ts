// Phase 2 (B1): the Live case this browser last had open, so the home page can offer "Back to the Live garage".
// Only the case id is kept (no names, no text); the home page shows the link only if the case still opens with the
// garage session cookie this browser holds. Guided-demo (sample) cases are never remembered.
const KEY = 'gl-live-case';
const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function rememberLiveCase(caseId: string): void {
  if (!ID.test(caseId)) return;
  try {
    window.localStorage.setItem(KEY, caseId);
  } catch {
    /* storage disabled: the home page simply shows no shortcut */
  }
}

export function rememberedLiveCase(): string | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return v && ID.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function forgetLiveCase(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* nothing to forget */
  }
}

/** The case URL to return to, or null when there is no active garage session for it (or it is not a Live case). */
export async function activeLiveCase(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const id = rememberedLiveCase();
  if (!id) return null;
  try {
    const r = await fetchImpl(`/api/cases/${id}`, { cache: 'no-store', credentials: 'same-origin' });
    // 401/403/404: no garage session for it in this browser (or a guided-demo session): show nothing, keep the id.
    if (!r.ok) return null;
    const body = (await r.json()) as { view?: { mode?: string } };
    return body.view?.mode === 'live' ? `/garage/case/${id}` : null;
  } catch {
    return null;
  }
}
