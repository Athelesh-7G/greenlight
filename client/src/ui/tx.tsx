// B8: one bilingual text helper for every fixed UI string on both sides. A string is a Pair of exact, hand-written
// texts (never machine-translated): Hindi or Tamil, with its English. The display preference decides what shows:
//   both    native text with the English directly beneath (or beside it, `inline`)
//   native  native text only
//   en      English only
// Dynamic conversational content (reasons, questions, answers) uses GlossBlock instead.
import type { ReactNode } from 'react';
import { useDisplay, type DisplayPref } from './bilingual.tsx';

export interface Pair {
  readonly en: string;
  readonly hi?: string;
  readonly ta?: string;
  /** Lane T: Telugu (a Telugu customer case). */
  readonly te?: string;
}

/** Fills {name}-style slots in both languages (values are names and amounts, never translated). */
export function fill(p: Pair, vars: Readonly<Record<string, string | number>>): Pair {
  const f = (s: string | undefined) => (s === undefined ? undefined : s.replace(/\{(\w+)\}/g, (_m, k: string) => String(vars[k] ?? `{${k}}`)));
  return { en: f(p.en)!, ...(p.hi !== undefined ? { hi: f(p.hi)! } : {}), ...(p.ta !== undefined ? { ta: f(p.ta)! } : {}), ...(p.te !== undefined ? { te: f(p.te)! } : {}) };
}

/** For Telugu, server content arrives in the customer slot (`hi` field of a {hi, en} twin), so it is read as Telugu. */
export const nativeOf = (p: Pair, native: 'hi' | 'ta' | 'te'): string | undefined => (native === 'te' ? (p.te ?? p.hi) : p[native]);

/** A plain string (aria-label, placeholder, title): the native text unless the display is English-only. */
export function txs(p: Pair, pref: DisplayPref, native: 'hi' | 'ta' | 'te'): string {
  return pref === 'en' ? p.en : (nativeOf(p, native) ?? p.en);
}
export function useTxs(): (p: Pair) => string {
  const d = useDisplay();
  return (p) => txs(p, d.pref, d.native);
}

export function Tx({ p, inline = false, className }: { p: Pair; inline?: boolean; className?: string }): ReactNode {
  const d = useDisplay();
  const n = nativeOf(p, d.native);
  const cls = (base: string) => `${base}${className ? ` ${className}` : ''}`;
  if (d.pref === 'en' || n === undefined) {
    return (
      <span lang="en" className={cls('tx tx-only')}>
        {p.en}
      </span>
    );
  }
  if (d.pref === 'native') {
    return (
      <span lang={d.native} className={cls('tx tx-only')}>
        {n}
      </span>
    );
  }
  return (
    <span className={cls(`tx tx-both${inline ? ' tx-inline' : ''}`)} data-tx="both">
      <span lang={d.native} className="tx-n">
        {n}
      </span>
      <span lang="en" className="tx-en">
        {p.en}
      </span>
    </span>
  );
}
