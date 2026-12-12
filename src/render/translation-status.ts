// B5 (B4 fix 3): translation failure categories and the plain messages shown to the mechanic. The ledger's
// REASON_TRANSLATED.detail holds "category[@http][: info][; note]"; older details (B3/B4: "provider network",
// "PROVIDER_CAP", "number not in the source: 450") are mapped too. No raw provider text ever reaches a screen.

export type TranslationCategory =
  | 'ok'
  | 'no_source'
  | 'not_configured'
  | 'no_response'
  | 'rate_limited'
  | 'spend_cap'
  | 'service_account'
  | 'service_refused'
  | 'guard_number'
  | 'empty'
  /** B6 Sample mode: no recorded result for this exact text (never a fuzzy or near hit). */
  | 'needs_key';

export const CATEGORIES: readonly TranslationCategory[] = ['ok', 'no_source', 'not_configured', 'no_response', 'rate_limited', 'spend_cap', 'service_account', 'service_refused', 'guard_number', 'empty', 'needs_key'];

export interface ParsedDetail {
  readonly category: TranslationCategory;
  readonly http: number | null;
  readonly info: string | null;
  readonly note: string | null;
}

export function formatDetail(category: TranslationCategory, http: number | null, info: string | null, note: string | null = null): string {
  const head = `${category}${http !== null ? `@${http}` : ''}${info ? `: ${info}` : ''}`;
  return (note ? `${head}; ${note}` : head).slice(0, 300);
}

function legacy(d: string): TranslationCategory {
  if (/^provider (rate_limited)/.test(d) || d === 'RATE_LIMITED') return 'rate_limited';
  if (/^provider (balance_exhausted|auth)/.test(d)) return 'service_account';
  if (/^provider request/.test(d)) return 'service_refused';
  if (/^provider|provider error/.test(d)) return 'no_response';
  if (d === 'PROVIDER_CAP') return 'spend_cap';
  if (/^number not in the source/.test(d)) return 'guard_number';
  if (/key not set/i.test(d)) return 'not_configured';
  if (/empty translation/.test(d)) return 'empty';
  return 'no_response';
}

export function parseDetail(status: 'ok' | 'rejected' | 'failed', detail: string | null): ParsedDetail {
  if (status === 'ok') return { category: 'ok', http: null, info: null, note: detail };
  const d = detail ?? '';
  const [head = '', ...rest] = d.split('; ');
  const m = /^([a-z_]+)(?:@(\d{3}))?(?:: (.*))?$/.exec(head);
  if (m && (CATEGORIES as readonly string[]).includes(m[1]!)) return { category: m[1] as TranslationCategory, http: m[2] ? Number(m[2]) : null, info: m[3] ?? null, note: rest.join('; ') || null };
  const num = /^number not in the source: (.*)$/.exec(head);
  return { category: legacy(head), http: null, info: num ? (num[1] ?? null) : null, note: rest.join('; ') || null };
}

/** Plain English for the mechanic. Never includes provider text. */
export function translationMessage(category: TranslationCategory, info: string | null = null): string {
  switch (category) {
    case 'ok':
      return 'Translated.';
    case 'no_source':
      return 'Not translated: this item has no reason text to translate.';
    case 'not_configured':
      return 'Not translated: the speech provider key is not set on this server.';
    case 'no_response':
      return 'Not translated: the translation service did not respond. Tap Translate again.';
    case 'rate_limited':
      return 'Not translated: too many translations at once. Wait a few seconds, then tap Translate again.';
    case 'spend_cap':
      return 'Not translated: live speech is paused on this server.';
    case 'service_account':
      return 'Not translated: the translation service cannot process requests from this account right now.';
    case 'service_refused':
      return 'Not translated: the translation service could not use this text. Try simpler wording.';
    case 'guard_number':
      return `Not used: the translation contained a number you did not say${info ? ` (${info})` : ''}. Prices come only from the price list.`;
    case 'empty':
      return 'Not translated: the translation came back empty. Tap Translate again.';
    case 'needs_key':
      return 'Translating new text needs a Sarvam key. Use a recorded clip or add a key to run this live.';
  }
}
