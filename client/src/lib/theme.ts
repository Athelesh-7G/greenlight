// B7/B9/B10 theme: one global theme. Choices: System (the default when nothing is stored, B10 DEC-156: follows
// prefers-color-scheme, including live OS changes), Light or Dark (explicit, persisted, wins). One localStorage key ('gl-theme', try/catch). The RESOLVED theme is always on
// <html data-theme> with color-scheme, set before first paint by /theme-init.js; framed panes (the guided demo) follow
// the parent through the storage event (installThemeSync), so the garage, the phone and /verify can never differ.
import { useCallback, useEffect, useState } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'gl-theme';

export function readTheme(): ThemeChoice {
  try {
    const v = window.localStorage.getItem(KEY);
    // DEC-410: nothing stored (or no storage) means Light; a stored choice still wins.
    return v === 'dark' || v === 'light' || v === 'system' ? v : 'light';
  } catch {
    return 'light';
  }
}

/** The theme actually showing (System resolves through the media query). */
export function effectiveTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Puts the resolved theme on <html> (no storage write). */
export function paintTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  const t = effectiveTheme(choice);
  root.setAttribute('data-theme', t);
  root.setAttribute('data-theme-choice', choice);
  root.style.colorScheme = t;
}

export function applyTheme(choice: ThemeChoice): void {
  paintTheme(choice);
  try {
    window.localStorage.setItem(KEY, choice);
  } catch {
    /* not saved; still applied for this page */
  }
  window.dispatchEvent(new CustomEvent('gl-theme', { detail: choice }));
}

let installed = false;
/** Once per document: follow another tab or pane (storage event) and, while System is chosen, the OS setting. */
export function installThemeSync(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  paintTheme(readTheme());
  window.addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === null) {
      paintTheme(readTheme());
      window.dispatchEvent(new CustomEvent('gl-theme', { detail: readTheme() }));
    }
  });
  window.addEventListener('pageshow', () => paintTheme(readTheme())); // back/forward cache
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (readTheme() === 'system') paintTheme('system');
  });
}

export function useTheme(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>(() => (typeof window === 'undefined' ? 'system' : readTheme()));
  useEffect(() => {
    const on = () => setChoice(readTheme());
    window.addEventListener('gl-theme', on);
    return () => window.removeEventListener('gl-theme', on);
  }, []);
  const set = useCallback((c: ThemeChoice) => {
    applyTheme(c);
    setChoice(c);
  }, []);
  return [choice, set];
}
