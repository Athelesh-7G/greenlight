// B7 theme: System (follow prefers-color-scheme), Light or Dark. Saved in localStorage (inside try/catch: storage can
// be unavailable); applied to <html data-theme> here and, before first paint, by /theme-init.js.
import { useCallback, useEffect, useState } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'gl-theme';

export function readTheme(): ThemeChoice {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  try {
    if (choice === 'system') window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, choice);
  } catch {
    /* not saved; still applied for this page */
  }
}

/** The theme actually showing (System resolves through the media query). */
export function effectiveTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function useTheme(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>(() => (typeof window === 'undefined' ? 'system' : readTheme()));
  useEffect(() => {
    // Another tab or a pane in the sample split screen changed it.
    const on = (e: StorageEvent) => {
      if (e.key === KEY) {
        const c = readTheme();
        applyTheme(c);
        setChoice(c);
      }
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  const set = useCallback((c: ThemeChoice) => {
    applyTheme(c);
    setChoice(c);
  }, []);
  return [choice, set];
}
