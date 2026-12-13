// @vitest-environment jsdom
// B9 Phase 1: one global theme. Nothing stored means Dark (DEC-412); Dark and System are explicit choices; the resolved theme is
// always on <html data-theme> with color-scheme; another pane or tab changing it repaints this document.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, effectiveTheme, installThemeSync, paintTheme, readTheme } from './theme.ts';

const media = (dark: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: dark && q.includes('dark'), media: q, addEventListener: () => {}, removeEventListener: () => {} }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('B9 theme', () => {
  // DEC-412 (maintainer's decision) replaces DEC-410's "Light by default": nothing stored means Dark.
  it('DEC-412: nothing stored means Dark, even on a light OS; a stored System still follows the OS', () => {
    media(false);
    expect(readTheme()).toBe('dark');
    paintTheme(readTheme());
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    paintTheme('system');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    media(true);
    paintTheme('system');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
  it('an explicit Light choice is stored and wins over the Dark default', () => {
    media(false);
    localStorage.setItem('gl-theme', 'light');
    expect(readTheme()).toBe('light');
  });
  it('an explicit Light choice wins over a dark OS', () => {
    media(true);
    applyTheme('light');
    expect(readTheme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
  it('an explicit Dark choice is stored and applied; System follows the OS only while selected', () => {
    media(true);
    applyTheme('dark');
    expect(localStorage.getItem('gl-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    applyTheme('system');
    expect(effectiveTheme('system')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    media(false);
    paintTheme(readTheme());
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    applyTheme('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
  it('a change made in another pane or tab (storage event) repaints this document', () => {
    media(false);
    installThemeSync();
    localStorage.setItem('gl-theme', 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: 'gl-theme' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    localStorage.setItem('gl-theme', 'light');
    window.dispatchEvent(new StorageEvent('storage', { key: 'gl-theme' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
