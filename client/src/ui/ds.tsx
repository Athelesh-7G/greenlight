// B7 design-system components (reusable; B8 applies them across the screens). Styles: client/src/design/components.css.
// Every state carries words and an icon or shape, never colour alone. Motion is 150-250 ms and switched off under
// prefers-reduced-motion.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTheme, type ThemeChoice } from '../lib/theme.ts';
import { Icon, type IconName } from './Icon.tsx';

// ---------------- Card (3 elevations) ----------------
export function Card({ elevation = 1, as = 'section', className, children, ...rest }: { elevation?: 0 | 1 | 2 | 3; as?: 'section' | 'div' | 'article' | 'li'; className?: string; children: ReactNode } & Omit<React.HTMLAttributes<HTMLElement>, 'children'>) {
  const Tag = as;
  return (
    <Tag className={`ds-card ds-elev-${elevation}${className ? ` ${className}` : ''}`} {...rest}>
      {children}
    </Tag>
  );
}

export function Panel({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`ds-panel${className ? ` ${className}` : ''}`}>
      {(title || actions) && (
        <header className="ds-panel-head">
          {title && <h2 className="ds-panel-title">{title}</h2>}
          {actions && <div className="ds-panel-actions">{actions}</div>}
        </header>
      )}
      <div className="ds-panel-body">{children}</div>
    </section>
  );
}

// ---------------- Input ----------------
export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode }) {
  return (
    <label className="ds-field">
      <span className="ds-field-label">{label}</span>
      {children}
      {hint && <span className="ds-field-hint">{hint}</span>}
      {error && (
        <span className="ds-field-error" role="alert">
          <Icon name="alert" size={16} /> {error}
        </span>
      )}
    </label>
  );
}
export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`ds-input${props.className ? ` ${props.className}` : ''}`} />;
}

// ---------------- Urgency and item state ----------------
export type Urgency = 'urgent' | 'can_wait' | 'optional';
const URGENCY: Record<Urgency, { icon: IconName; en: string; hi: string; ta: string }> = {
  urgent: { icon: 'flag', en: 'Urgent', hi: 'अर्जेंट', ta: 'அவசரம்' },
  can_wait: { icon: 'clock', en: 'Can wait', hi: 'रुक सकता है', ta: 'காத்திருக்கலாம்' },
  optional: { icon: 'minus', en: 'Optional', hi: 'ज़रूरी नहीं', ta: 'விருப்பம்' },
};
export function UrgencyBadge({ urgency, lang = 'en' }: { urgency: Urgency; lang?: 'en' | 'hi' | 'ta' }) {
  const u = URGENCY[urgency];
  return (
    <span className={`ds-badge ds-urgency-${urgency}`} data-urgency={urgency}>
      <Icon name={u.icon} size={14} />
      <span lang={lang}>{u[lang]}</span>
    </span>
  );
}

export type ItemStateKey = 'proposed' | 'sent' | 'approved' | 'declined' | 'deferred' | 'reauth' | 'stale';
/** The dot's SHAPE carries the state (dashed, ring, filled, square, dotted, diamond) together with the words. */
const STATE: Record<ItemStateKey, { icon: IconName; en: string }> = {
  proposed: { icon: 'edit', en: 'Draft' },
  sent: { icon: 'clock', en: 'Sent, waiting' },
  approved: { icon: 'check', en: 'Confirmed by tap' },
  declined: { icon: 'x', en: 'Declined' },
  deferred: { icon: 'clock', en: 'Later' },
  reauth: { icon: 'alert', en: 'Needs re-confirmation' },
  stale: { icon: 'alert', en: 'Out of date' },
};
/** A state indicator: a shaped dot (filled, ring, hollow, struck) plus an icon and words. */
export function StateIndicator({ state, label }: { state: ItemStateKey; label?: ReactNode }) {
  const s = STATE[state];
  return (
    <span className={`ds-state ds-state-${state}`} data-state={state}>
      <span className="ds-state-dot" aria-hidden="true" />
      <span>{label ?? s.en}</span>
    </span>
  );
}

// ---------------- Segmented control (tabs) ----------------
export function Segmented<T extends string>({ label, value, options, onChange, size = 'md' }: { label: string; value: T; options: readonly { value: T; label: ReactNode; lang?: string; action?: string }[]; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div className={`ds-segmented ds-segmented-${size}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} {...(o.lang ? { lang: o.lang } : {})} {...(o.action ? { 'data-action': o.action } : {})}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------- Progress rail ----------------
export function ProgressRail({ steps, current, label }: { steps: readonly { key: string; label: ReactNode; done: boolean }[]; current: number; label: string }) {
  const done = steps.filter((s) => s.done).length;
  return (
    <nav className="ds-rail" aria-label={label}>
      <div className="ds-rail-track" aria-hidden="true">
        <span className="ds-rail-fill" style={{ width: `${steps.length > 1 ? (Math.min(done, steps.length - 1) / (steps.length - 1)) * 100 : 0}%` }} />
      </div>
      <ol>
        {steps.map((s, i) => (
          <li key={s.key} className={s.done ? 'done' : i === current ? 'current' : ''} aria-current={i === current ? 'step' : undefined} data-step={s.key} data-done={s.done ? 'yes' : 'no'}>
            <span className="ds-rail-dot" aria-hidden="true">
              {s.done ? <Icon name="check" size={14} /> : i + 1}
            </span>
            <span className="ds-rail-label">{s.label}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Disclosure for technical metadata only (important information is never hidden behind it). */
export function Disclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="ds-disclosure">
      <summary>
        <Icon name="info" size={16} /> {summary}
      </summary>
      <div className="ds-disclosure-body">{children}</div>
    </details>
  );
}

// ---------------- Theme toggle ----------------
export function ThemeToggle({ compact = false, onPick }: { compact?: boolean; onPick?: () => void }) {
  const [choice, setChoiceRaw] = useTheme();
  const setChoice = (c: ThemeChoice) => {
    setChoiceRaw(c);
    onPick?.();
  };
  const opts: { value: ThemeChoice; label: ReactNode }[] = [
    { value: 'system', label: compact ? <span className="sr-only">System</span> : 'System' },
    { value: 'light', label: compact ? <span className="sr-only">Light</span> : 'Light' },
    { value: 'dark', label: compact ? <span className="sr-only">Dark</span> : 'Dark' },
  ];
  const icons: Record<ThemeChoice, IconName> = { system: 'laptop', light: 'sun', dark: 'moon' };
  return (
    <div className={`ds-segmented ds-segmented-sm ds-theme${compact ? ' compact' : ''}`} role="radiogroup" aria-label="Colour theme">
      {opts.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={choice === o.value} onClick={() => setChoice(o.value)} title={compact ? undefined : undefined} data-theme-choice={o.value}>
          <Icon name={icons[o.value]} size={16} />
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** B8 (0.6): on phone widths the System / Light / Dark choice lives in a small menu in the app bar, so it stays
 * reachable when the bar also holds a language toggle. CSS shows either this menu or the inline compact toggle. */
export function ThemeMenu() {
  const ref = useRef<HTMLDetailsElement>(null);
  const [choice] = useTheme();
  const icon: IconName = choice === 'dark' ? 'moon' : choice === 'light' ? 'sun' : 'laptop';
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current?.open && e.target instanceof Node && !ref.current.contains(e.target)) ref.current.open = false;
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  return (
    <details className="theme-menu" ref={ref} data-theme-menu>
      <summary className="theme-menu-button" aria-label="Colour theme">
        <Icon name={icon} size={18} />
      </summary>
      <div className="theme-menu-panel">
        <span className="theme-menu-title">Colour theme</span>
        <ThemeToggle
          onPick={() => {
            if (ref.current) ref.current.open = false;
          }}
        />
      </div>
    </details>
  );
}

// ---------------- Motion components (for B8) ----------------
/** Voice activity while recording: bars driven by a level 0..1 (or a gentle idle shape with no level). */
export function Waveform({ level = null, bars = 24, label = 'Recording' }: { level?: number | null; bars?: number; label?: string }) {
  const [frame, setFrame] = useState(0);
  const ref = useRef(level);
  ref.current = level;
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => setFrame((f) => f + 1), 90);
    return () => window.clearInterval(t);
  }, []);
  const amp = ref.current ?? 0.45;
  return (
    <span className="ds-wave" role="img" aria-label={label}>
      {Array.from({ length: bars }, (_, i) => {
        const shape = 0.35 + 0.65 * Math.abs(Math.sin((i + frame * 0.6) * 0.55) * Math.cos((i - frame * 0.3) * 0.21));
        return <span key={i} style={{ transform: `scaleY(${Math.max(0.12, shape * amp * 1.6)})` }} />;
      })}
    </span>
  );
}

/** Audio playing: three calm bars that move only while playing. */
export function AudioPlaying({ playing }: { playing: boolean }) {
  return (
    <span className={`ds-audio${playing ? ' on' : ''}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

/** Confirm feedback: a short check draw and a soft ring once, when `active` becomes true. */
export function ConfirmFeedback({ active, children }: { active: boolean; children?: ReactNode }) {
  return (
    <span className={`ds-confirmfx${active ? ' on' : ''}`}>
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <circle cx="12" cy="12" r="10.5" className="ring" />
        <path d="M7 12.5l3.2 3.2L17.2 8.7" className="tick" />
      </svg>
      {children}
    </span>
  );
}

/** "Record sealed": a seal that settles onto the receipt (shown once the record is final). */
export function RecordSealed({ code, label = 'Record sealed' }: { code: string; label?: string }) {
  return (
    <span className="ds-sealed" data-sealed="yes">
      <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
        <circle cx="20" cy="20" r="17" className="seal-ring" />
        <path d="M13 20.5l4.5 4.5L27 15.5" className="seal-tick" />
      </svg>
      <span>
        <strong>{label}</strong>
        <span className="ds-sealed-code">
          Record code <code>{code}</code>
        </span>
      </span>
    </span>
  );
}
