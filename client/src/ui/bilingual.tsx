// B7 bilingual components. Customer side: Hindi primary with English directly beneath, Hindi only, or English only
// (B10, DEC-155: English is the default when nothing is stored; the originals are one tap away). Mechanic side: Tamil primary with English beneath, Tamil only, or English only. The display choice is
// a per-device preference: it never changes customer_language (what is spoken), never reaches the server, never calls
// a provider. English is a supporting aid: never the authority for decisions, prices, urgency or consent.
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { GlossView } from '../../../server/view-types.ts';
import { api } from '../lib/api.ts';
import { Icon } from './Icon.tsx';
import { InfoTip } from './InfoTip.tsx';
import { ProvChip } from './Provenance.tsx';
import { Segmented } from './ds.tsx';

export type DisplayPref = 'both' | 'native' | 'en';
export type Side = 'customer' | 'mechanic';
const KEY: Record<Side, string> = { customer: 'gl_display_customer', mechanic: 'gl_display_mechanic' };
const memory: Partial<Record<Side, DisplayPref>> = {};

export function readDisplay(side: Side): DisplayPref {
  try {
    const v = window.localStorage.getItem(KEY[side]);
    if (v === 'both' || v === 'native' || v === 'en') return v;
  } catch {
    /* storage unavailable: memory only */
  }
  return memory[side] ?? DEFAULT_DISPLAY;
}

/** B10 (DEC-155): judges may read only English, so both workspaces start in English when nothing is stored. */
export const DEFAULT_DISPLAY: DisplayPref = 'en';
const HINT_DISMISSED = 'gl_display_hint_dismissed';

/** True until this side's display has been chosen once (stored) or the hint was dismissed. */
function hintWanted(side: Side): boolean {
  try {
    if (window.localStorage.getItem(HINT_DISMISSED) === 'yes') return false;
    const v = window.localStorage.getItem(KEY[side]);
    return !(v === 'both' || v === 'native' || v === 'en') && memory[side] === undefined;
  } catch {
    return memory[side] === undefined;
  }
}

export function useDisplayPref(side: Side): [DisplayPref, (p: DisplayPref) => void] {
  const [pref, setPref] = useState<DisplayPref>(() => (typeof window === 'undefined' ? DEFAULT_DISPLAY : readDisplay(side)));
  const set = useCallback(
    (p: DisplayPref) => {
      memory[side] = p;
      try {
        window.localStorage.setItem(KEY[side], p);
      } catch {
        /* memory only */
      }
      setPref(p);
    },
    [side],
  );
  return [pref, set];
}

interface DisplayCtx {
  readonly side: Side;
  readonly pref: DisplayPref;
  readonly native: 'hi' | 'ta' | 'te';
}
const Ctx = createContext<DisplayCtx>({ side: 'customer', pref: 'both', native: 'hi' });
export const useDisplay = () => useContext(Ctx);
/** English shown beside the native text (both) or alone (en); hidden for the native-only choice. */
export const useShowEn = () => useContext(Ctx).pref !== 'native';

/** Wraps a screen: data-display drives the CSS (English-only hides the native-script half of bilingual elements). */
/** DEC-387: `mechanicNative` is 'hi' in a Hindi-speaking mechanic's case (the workspace reads Hindi); default Tamil. */
export function DisplayProvider({ side, pref, children, customerNative = 'hi', mechanicNative = 'ta' }: { side: Side; pref: DisplayPref; children: ReactNode; customerNative?: 'hi' | 'te'; mechanicNative?: 'ta' | 'hi' }) {
  return (
    <Ctx.Provider value={{ side, pref, native: side === 'customer' ? customerNative : mechanicNative }}>
      <div className="bi-root" data-display={pref} data-side={side}>
        {children}
      </div>
    </Ctx.Provider>
  );
}

export function DisplayToggle({ side, pref, onChange, customerNative = 'hi', mechanicNative = 'ta' }: { side: Side; pref: DisplayPref; onChange: (p: DisplayPref) => void; customerNative?: 'hi' | 'te'; mechanicNative?: 'ta' | 'hi' }) {
  // Lane T: a Telugu case mirrors the Hindi toggle (తెలుగు + English, తెలుగు, English).
  // DEC-387: a Hindi-speaking mechanic's case reads हिंदी + English, हिंदी, English (same stored preference).
  const native = side === 'customer' ? (customerNative === 'te' ? { label: 'తెలుగు', lang: 'te' } : { label: 'हिंदी', lang: 'hi' }) : mechanicNative === 'hi' ? { label: 'हिंदी', lang: 'hi' } : { label: 'தமிழ்', lang: 'ta' };
  const [hint, setHint] = useState(() => (typeof window === 'undefined' ? false : hintWanted(side)));
  const change = (p: DisplayPref) => {
    setHint(false);
    onChange(p);
  };
  const dismiss = () => {
    setHint(false);
    try {
      window.localStorage.setItem(HINT_DISMISSED, 'yes');
    } catch {
      /* memory only */
    }
  };
  return (
    <span className="display-toggle" data-display-toggle={side}>
      <DisplaySegments side={side} native={native} pref={pref} onChange={change} />
      {hint && (
        <span className="display-hint" role="note" data-display-hint="yes">
          <span lang="en">{side === 'mechanic' && mechanicNative === 'hi' ? 'Hindi originals are one tap away' : 'Tamil and Hindi originals are one tap away'}</span>
          <button type="button" className="display-hint-close" onClick={dismiss} aria-label="Dismiss the hint">
            <Icon name="x" size={14} />
          </button>
        </span>
      )}
    </span>
  );
}

function DisplaySegments({ side, native, pref, onChange }: { side: Side; native: { label: string; lang: string }; pref: DisplayPref; onChange: (p: DisplayPref) => void }) {
  return (
    <Segmented
      size="sm"
      label={side === 'customer' ? 'Screen language' : 'Display language'}
      value={pref}
      onChange={onChange}
      options={[
        // DEC-390: the customer's choices carry data-action so a voice command can press them (navigation only).
        { value: 'both', label: <span><span lang={native.lang}>{native.label}</span> + <span className="seg-long">English</span><span className="seg-short" aria-hidden="true">EN</span></span>, ...(side === 'customer' ? { action: 'display-both' } : {}) },
        { value: 'native', label: native.label, lang: native.lang, ...(side === 'customer' ? { action: 'display-native' } : {}) },
        { value: 'en', label: <span><span className="seg-long">English</span><span className="seg-short" aria-hidden="true">EN</span></span>, lang: 'en', ...(side === 'customer' ? { action: 'display-en' } : {}) },
      ]}
    />
  );
}

/** Native text with its English directly beneath (or one of them, per the preference). */
export function BiText({ native, en, as = 'span', className, lang }: { native: ReactNode; en?: ReactNode | null; as?: 'span' | 'p' | 'div'; className?: string; lang?: 'hi' | 'ta' | 'te' }) {
  const d = useDisplay();
  const nl = lang ?? d.native;
  const Tag = as;
  const showNative = d.pref !== 'en' || en == null;
  const showEn = en != null && d.pref !== 'native';
  return (
    <Tag className={`bi${className ? ` ${className}` : ''}`}>
      {showNative && (
        <span lang={nl} className="bi-native">
          {native}
        </span>
      )}
      {showEn && (
        <span lang="en" className={d.pref === 'en' ? 'bi-en-only' : 'bi-en'}>
          {en}
        </span>
      )}
    </Tag>
  );
}

export function BiHeading({ level = 2, native, en, lang, id }: { level?: 1 | 2 | 3; native: ReactNode; en?: ReactNode | null; lang?: 'hi' | 'ta' | 'te'; id?: string }) {
  const H = `h${level}` as 'h1' | 'h2' | 'h3';
  return (
    <H className="bi-heading" {...(id ? { id } : {})}>
      <BiText native={native} en={en ?? null} {...(lang ? { lang } : {})} />
    </H>
  );
}

/** Inline variant for buttons and chips: "हिंदी · English" on one line. */
export function BiInline({ native, en, lang }: { native: ReactNode; en?: ReactNode | null; lang?: 'hi' | 'ta' | 'te' }) {
  const d = useDisplay();
  const nl = lang ?? d.native;
  if (d.pref === 'en' && en != null) return <span lang="en">{en}</span>;
  return (
    <span className="bi-inline">
      <span lang={nl}>{native}</span>
      {d.pref === 'both' && en != null && (
        <span lang="en" className="bi-inline-en">
          {en}
        </span>
      )}
    </span>
  );
}

export function BiStatus({ tone = 'neutral', icon = 'info', native, en, lang }: { tone?: 'neutral' | 'pending' | 'stale' | 'valid'; icon?: 'info' | 'alert' | 'check' | 'clock'; native: ReactNode; en?: ReactNode | null; lang?: 'hi' | 'ta' | 'te' }) {
  return (
    <p className={`status status-${tone} bi-status`} role="status">
      <Icon name={icon} size={18} className="status-icon" />
      <BiText native={native} en={en ?? null} {...(lang ? { lang } : {})} />
    </p>
  );
}

/** Budget / confirmation summary: native item names with English beneath; amounts from the ledger (never translated). */
export function BiSummary({ rows, total, lang }: { rows: readonly { key: string; native: string; en: string; amount: string }[]; total?: { native: string; en: string; amount: string }; lang?: 'hi' | 'ta' | 'te' }) {
  return (
    <dl className="bi-summary">
      {rows.map((r) => (
        <div key={r.key} className="bi-summary-row">
          <dt>
            <BiText native={r.native} en={r.en} {...(lang ? { lang } : {})} />
          </dt>
          <dd className="num">{r.amount}</dd>
        </div>
      ))}
      {total && (
        <div className="bi-summary-row bi-summary-total">
          <dt>
            <BiText native={total.native} en={total.en} {...(lang ? { lang } : {})} />
          </dt>
          <dd className="num">{total.amount}</dd>
        </div>
      )}
    </dl>
  );
}

export const GLOSS_CAVEAT = 'This English gloss may not match the original. Rely on the original text.';

/**
 * Free text (a reason, a question, an answer) in its own language, with the English gloss beneath. The gloss arrives
 * on its own; pending shows a quiet line, a failure shows "English gloss unavailable — retry". Never blocks anything.
 */
export function GlossBlock({ text, lang, gloss, retryUrl, className }: { text: string; lang: 'hi' | 'ta' | 'te' | 'en'; gloss: GlossView | null; retryUrl: string; className?: string }) {
  const d = useDisplay();
  const [retrying, setRetrying] = useState(false);
  const englishFirst = d.pref === 'en' && gloss?.status === 'ok' && gloss.text;
  const showGloss = d.pref !== 'native' && gloss !== null;
  return (
    <div className={`gloss-block${className ? ` ${className}` : ''}`} data-gloss={gloss?.status ?? 'none'}>
      {!englishFirst && (
        <p lang={lang} className="gloss-native">
          {text}
        </p>
      )}
      {showGloss && gloss.status === 'ok' && gloss.text && (
        <div className={englishFirst ? 'gloss-en gloss-en-first' : 'gloss-en'}>
          <p lang="en">{gloss.text}</p>
          <span className="gloss-label">
            English gloss · Machine-translated{' '}
            {/* Phase 4 D5: the caveat lives in the (i) popup, not in the flow */}
            {gloss.provenance ? <ProvChip p={gloss.provenance} note={GLOSS_CAVEAT} /> : <InfoTip label="About this English gloss">{GLOSS_CAVEAT}</InfoTip>}
          </span>
          {gloss.check_ok === false && <span className="gloss-warn">May not match</span>}
        </div>
      )}
      {showGloss && gloss.status === 'pending' && (
        <p className="gloss-pending" aria-live="polite">
          <span className="spinner" aria-hidden="true" /> English gloss…
        </p>
      )}
      {showGloss && gloss.status === 'failed' && (
        <p className="gloss-failed">
          <span>{gloss.message ?? 'English gloss unavailable.'}</span>{' '}
          <button
            type="button"
            className="link-inline"
            disabled={retrying}
            data-action="gloss-retry"
            onClick={async () => {
              setRetrying(true);
              await api('POST', retryUrl, { hash: gloss.hash });
              setRetrying(false);
            }}
          >
            {retrying ? 'Retrying…' : 'Retry'}
          </button>
        </p>
      )}
    </div>
  );
}

// ---------------- /design ----------------
const GLOSS_OK: GlossView = { status: 'ok', text: 'The front brake pad is worn and needs to be replaced immediately.', provenance: { source: 'recorded', label: 'Recorded from Sarvam · Mayura v1', match_label: null, voice_label: null, voice: null, takes: null, model: 'mayura:v1', mode: 'code-mixed', captured_at: '2026-11-29T06:30:00.000Z', scenario_id: 'S1', step_id: 'gloss:reason', stage: 'translation' }, message: null, hash: '0'.repeat(32), check_ok: true };

export function BilingualGallery() {
  const [cp, setCp] = useDisplayPref('customer');
  const [mp, setMp] = useDisplayPref('mechanic');
  return (
    <section className="gallery-bilingual">
      <h2>Bilingual components</h2>
      <div className="gallery-themes">
        <DisplayProvider side="customer" pref={cp}>
          <div className="gallery-sheet">
            <DisplayToggle side="customer" pref={cp} onChange={setCp} />
            <BiHeading native="सेल्वम के बताए काम" en="Work Selvam found" />
            <GlossBlock text="आगे का ब्रेक पैड खराब हो गया है और उसे तुरंत बदलना ज़रूरी है।" lang="hi" gloss={GLOSS_OK} retryUrl="/api/me/gloss/retry" />
            <GlossBlock text="क्या हॉर्न बाद में बदल सकते हैं?" lang="hi" gloss={{ ...GLOSS_OK, status: 'failed', text: null, message: 'English gloss unavailable.' }} retryUrl="/api/me/gloss/retry" />
            <BiStatus tone="pending" icon="clock" native="सेल्वम का जवाब आ रहा है" en="Waiting for Selvam's answer" />
            <BiSummary rows={[{ key: 'b', native: 'ब्रेक पैड सेट', en: 'Brake pad set', amount: '₹450' }, { key: 'c', native: 'चेन सेट', en: 'Chain set', amount: '₹120' }]} total={{ native: 'कुल', en: 'Total', amount: '₹570' }} />
            <button type="button" className="secondary">
              <BiInline native="काम चुनिए" en="Choose work" />
            </button>
          </div>
        </DisplayProvider>
        <DisplayProvider side="mechanic" pref={mp}>
          <div className="gallery-sheet">
            <DisplayToggle side="mechanic" pref={mp} onChange={setMp} />
            <BiHeading native="செல்வம் சொன்னது" en="What Selvam said" lang="ta" />
            <GlossBlock text="front brake pad ரொம்ப தேஞ்சிருக்கு, இதை urgent மாற்றணும்" lang="ta" gloss={GLOSS_OK} retryUrl="/api/cases/x/gloss/retry" />
            <GlossBlock text="ஹாரனை அப்புறம் பார்க்கலாம்" lang="ta" gloss={{ ...GLOSS_OK, status: 'pending', text: null }} retryUrl="/api/cases/x/gloss/retry" />
          </div>
        </DisplayProvider>
      </div>
    </section>
  );
}
