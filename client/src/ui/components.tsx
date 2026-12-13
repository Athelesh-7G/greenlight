// B5 component library: one look per component, used on every screen. Styles live in client/src/styles.css under
// the matching class names. Colour rules: green = confirmation / valid record only; amber = pending or urgent;
// red = stale or error; blue = machine-translated. Every state also has an icon and words (never colour alone).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon.tsx';
import { Wordmark } from './Wordmark.tsx';
import { ThemeMenu, ThemeToggle } from './ds.tsx';

// ---------------- AppBar ----------------
const EMBEDDED_PANE = typeof window !== 'undefined' && /^\/sample\/(garage|customer|verify)/.test(window.location.pathname);
export function AppBar({ role, children, home = '/', wide = false }: { role?: ReactNode; children?: ReactNode; home?: string; wide?: boolean }) {
  // B8: publish the bar's real height so sticky context below it (the garage case header) sits right under it.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined' || document.documentElement.dataset['embedded']) return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--appbar-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      document.documentElement.style.removeProperty('--appbar-h');
    };
  }, []);
  return (
    <header className={wide ? 'appbar appbar-wide' : 'appbar'} ref={ref}>
      <div className="appbar-inner">
        <a className="appbar-brand" href={home} aria-label="Greenlight home">
          <Wordmark size={20} />
        </a>
        {role && <span className="appbar-role">{role}</span>}
        <div className="appbar-actions">
          {children}
          {/* B9: one theme control per screen. Framed guided-demo panes have none: they follow the demo's own bar. */}
          {!EMBEDDED_PANE && <ThemeToggle compact />}
          {!EMBEDDED_PANE && <ThemeMenu />}
        </div>
      </div>
    </header>
  );
}

// ---------------- Button ----------------
export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'confirm' | 'ghost' | 'quiet';
export function Button({
  variant = 'secondary',
  icon,
  loading = false,
  loadingText,
  disabled,
  small = false,
  block = false,
  children,
  className,
  ...rest
}: {
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  loadingText?: ReactNode;
  small?: boolean;
  block?: boolean;
  children: ReactNode;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return (
    <button
      type="button"
      className={[variant, small ? 'small' : '', block ? 'block' : '', className ?? ''].filter(Boolean).join(' ')}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  );
}

// ---------------- Chip (attribution) ----------------
export type ChipKind = 'said' | 'machine' | 'rate' | 'confirmed' | 'urgent' | 'neutral' | 'price';
const CHIP_ICON: Record<ChipKind, IconName | null> = { said: 'chat', machine: 'swap', rate: 'tag', confirmed: 'check', urgent: 'flag', neutral: null, price: 'edit' };
export function Chip({ kind = 'neutral', children, lang }: { kind?: ChipKind; children: ReactNode; lang?: string }) {
  const icon = CHIP_ICON[kind];
  const cls = { said: 'chip chip-said', machine: 'chip chip-machine', rate: 'chip chip-rate', confirmed: 'chip chip-confirmed', urgent: 'chip chip-urgent', neutral: 'chip', price: 'chip chip-rate' }[kind];
  return (
    <span className={cls} {...(lang ? { lang } : {})}>
      {icon && <Icon name={icon} size={16} />}
      <span>{children}</span>
    </span>
  );
}

// ---------------- StatusPill ----------------
export type Tone = 'neutral' | 'pending' | 'stale' | 'confirmed' | 'machine' | 'muted';
const TONE_ICON: Record<Tone, IconName> = { neutral: 'info', pending: 'clock', stale: 'alert', confirmed: 'check', machine: 'swap', muted: 'minus' };
export function StatusPill({ tone = 'neutral', icon, children }: { tone?: Tone; icon?: IconName; children: ReactNode }) {
  return (
    <span className={`pill pill-${tone}`}>
      <Icon name={icon ?? TONE_ICON[tone]} size={16} />
      <span>{children}</span>
    </span>
  );
}

// ---------------- Banner ----------------
export type BannerTone = 'info' | 'pending' | 'stale' | 'error' | 'confirmed';
const BANNER_ICON: Record<BannerTone, IconName> = { info: 'info', pending: 'clock', stale: 'alert', error: 'alert', confirmed: 'check' };
export function Banner({ tone, title, children, icon, role, data }: { tone: BannerTone; title?: ReactNode; children?: ReactNode; icon?: IconName; role?: 'status' | 'alert'; data?: Record<string, string> }) {
  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  return (
    <section className={`banner banner-${tone}`} role={role ?? (tone === 'error' || tone === 'stale' ? 'alert' : 'status')} {...dataAttrs}>
      <span className="banner-icon" aria-hidden="true">
        <Icon name={icon ?? BANNER_ICON[tone]} size={20} />
      </span>
      <div className="banner-body">
        {title && <strong className="banner-title">{title}</strong>}
        {children}
      </div>
    </section>
  );
}

// ---------------- Stepper (customer progress) ----------------
export function Stepper({ steps, current, label }: { steps: readonly { key: string; label: ReactNode }[]; current: number; label: string }) {
  return (
    <nav className="progress" aria-label={label} style={{ '--progress-steps': steps.length } as CSSProperties}>
      <ol>
        {steps.map((s, i) => (
          <li key={s.key} className={i < current ? 'done' : i === current ? 'current' : 'todo'} aria-current={i === current ? 'step' : undefined}>
            <span className="progress-dot" aria-hidden="true">
              {i < current ? <Icon name="check" size={14} /> : i + 1}
            </span>
            <span className="progress-label">{s.label}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

// ---------------- MicButton ----------------
export function MicButton({
  recording,
  elapsedMs,
  maxMs,
  busy,
  disabled,
  label,
  stopLabel,
  busyLabel,
  onClick,
  level = null,
  onCancel,
  cancelLabel = 'Cancel',
  onCancelBusy,
  cancelBusyLabel = 'Cancel',
  guide,
}: {
  level?: number | null;
  onCancel?: (() => void) | undefined;
  cancelLabel?: ReactNode;
  /** Finale Phase 1: Cancel while the recording is being transcribed (stops waiting; nothing is used). */
  onCancelBusy?: (() => void) | undefined;
  cancelBusyLabel?: ReactNode;
  guide?: string;
  recording: boolean;
  elapsedMs: number;
  maxMs: number;
  busy: boolean;
  disabled: boolean;
  label: ReactNode;
  stopLabel: ReactNode;
  busyLabel?: ReactNode;
  onClick: () => void;
}) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const left = Math.max(0, Math.min(1, 1 - elapsedMs / maxMs));
  const secs = Math.ceil((maxMs - elapsedMs) / 1000);
  return (
    <div className={`micwrap${recording ? ' on' : ''}${busy ? ' busy' : ''}`}>
      <button type="button" className={`mic${recording ? ' on' : ''}`} onClick={onClick} disabled={disabled} aria-pressed={recording} data-action="mic" {...(guide ? { 'data-guide-target': guide } : {})}>
        <span className="mic-disc" aria-hidden="true">
          <svg className="mic-ring" viewBox="0 0 100 100" width="100%" height="100%">
            <circle cx="50" cy="50" r={r} className="mic-ring-track" />
            {recording && <circle cx="50" cy="50" r={r} className="mic-ring-left" strokeDasharray={c} strokeDashoffset={c * (1 - left)} />}
          </svg>
          {busy ? <span className="spinner spinner-lg" /> : <Icon name={recording ? 'stop' : 'mic'} size={34} />}
        </span>
        <span className="mic-text">{busy && busyLabel ? busyLabel : recording ? stopLabel : label}</span>
      </button>
      {recording && (
        <div className="mic-live">
          <LevelMeter level={level} />
          <span className="mic-count" aria-hidden="true">
            {secs}s
          </span>
          {onCancel && (
            <button type="button" className="ghost small" onClick={onCancel} data-action="cancel-recording">
              <Icon name="x" size={16} />
              <span>{cancelLabel}</span>
            </button>
          )}
        </div>
      )}
      {busy && !recording && onCancelBusy && (
        <div className="mic-live">
          <button type="button" className="ghost small" onClick={onCancelBusy} data-action="cancel-upload">
            <Icon name="x" size={16} />
            <span>{cancelBusyLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** B8: voice activity from the REAL microphone level: a rolling history of the last levels (never a generated
 * playback shape). With no level available (no Web Audio) it shows a flat line instead of an invented wave. */
export function LevelMeter({ level, bars = 24 }: { level: number | null; bars?: number }) {
  const [hist, setHist] = useState<number[]>(() => Array.from({ length: bars }, () => 0));
  useEffect(() => {
    if (level === null) return;
    setHist((h) => [...h.slice(1 - bars), level]);
  }, [level, bars]);
  return (
    <span className="ds-wave level-meter" role="img" aria-label="Microphone level" data-level={level === null ? 'none' : 'live'}>
      {hist.map((v, i) => (
        <span key={i} style={{ transform: `scaleY(${Math.max(0.08, Math.min(1, v))})` }} />
      ))}
    </span>
  );
}

// ---------------- TranscriptBox ----------------
export function TranscriptBox({ label, lang, value, onChange, heard, rows = 4, autoFocus = false, id }: { label: ReactNode; lang: string; value: string; onChange: (v: string) => void; heard?: string | null; rows?: number; autoFocus?: boolean; id?: string }) {
  return (
    <label className="transcript-box">
      <span className="transcript-label">{label}</span>
      <textarea id={id} lang={lang} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} />
      {heard && heard !== value && (
        <span className="hint">
          Heard: <span lang={lang}>{heard}</span>
        </span>
      )}
    </label>
  );
}

// ---------------- EmptyState, Skeleton ----------------
export function EmptyState({ icon = 'info', title, children }: { icon?: IconName; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden="true">
        <Icon name={icon} size={28} />
      </span>
      <p className="empty-title">{title}</p>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}

export function Skeleton({ lines = 3, label = 'Loading' }: { lines?: number; label?: string }) {
  return (
    <div className="skeleton" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton-line" style={{ width: `${92 - i * 14}%` }} />
      ))}
    </div>
  );
}

// ---------------- Toast ----------------
export function useToast(ms = 2400): [string | null, (msg: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(null), ms);
    return () => window.clearTimeout(t);
  }, [msg, ms]);
  return [msg, setMsg];
}
export function Toast({ message }: { message: string | null }) {
  return (
    <div className="toast-region" aria-live="polite">
      {message && (
        <div className="toast">
          <Icon name="check" size={18} />
          <span>{message}</span>
        </div>
      )}
    </div>
  );
}

// ---------------- "Updated … ago" (polling) ----------------
export function UpdatedAgo({ transport, updatedAt, lang = 'en' }: { transport: 'sse' | 'polling'; updatedAt: number | null; lang?: 'en' | 'hi' }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (transport !== 'polling') return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [transport]);
  if (transport !== 'polling' || updatedAt === null) return null;
  const s = Math.max(0, Math.round((Date.now() - updatedAt) / 1000));
  return (
    <span className="updated" data-transport="polling" title="Live updates arrive by checking every 2 seconds on this connection.">
      <Icon name="refresh" size={14} />
      {lang === 'hi' ? <span lang="hi">{s} सेकंड पहले अपडेट</span> : <span>Updated {s}s ago</span>}
    </span>
  );
}

// ---------------- ErrorLine (plain message + optional retry) ----------------
export function ErrorLine({ text, onRetry, retryLabel = 'Try again' }: { text: string | null; onRetry?: () => void; retryLabel?: string }) {
  if (!text) return null;
  return (
    <p className="status status-stale" role="alert">
      <Icon name="alert" size={18} className="status-icon" />
      <span>{text}</span>
      {onRetry && (
        <button type="button" className="link-inline" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </p>
  );
}
