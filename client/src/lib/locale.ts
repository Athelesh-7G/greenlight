// UI locale (A1): a per-device screen-language setting. It never changes the case's customer_language, the
// selection or the audio; it is not sent to the server.
import { useCallback, useState } from 'react';

export type UiLocale = 'hi' | 'en';
const KEY = 'gl_ui_locale';
let memory: UiLocale | null = null;

export function readLocale(fallback: UiLocale): UiLocale {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === 'hi' || v === 'en') return v;
  } catch {
    /* storage unavailable (private mode): fall back to memory */
  }
  return memory ?? fallback;
}

export function useUiLocale(fallback: UiLocale = 'hi'): [UiLocale, (l: UiLocale) => void] {
  const [locale, setLocale] = useState<UiLocale>(() => readLocale(fallback));
  const set = useCallback((l: UiLocale) => {
    memory = l;
    try {
      window.localStorage.setItem(KEY, l);
    } catch {
      /* memory only */
    }
    setLocale(l);
  }, []);
  return [locale, set];
}
