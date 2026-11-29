// The Greenlight identity (B7, concept A "Heard, then agreed"; docs/brand/CONCEPTS.md). Two speech bars in ink, two
// voices, and a third stroke that becomes a green tick: one decision. The green tick is the only brand green; in one
// colour the whole mark is ink. Hand-written SVG; the same geometry is the favicon and the app icons.
import { MARK_BARS, MARK_TICK } from './mark-geometry.ts';

export function Mark({ size = 24, mono = false, title }: { size?: number; mono?: boolean; title?: string }) {
  return (
    <svg className="gl-mark" width={size} height={size} viewBox="0 0 48 48" fill="none" strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true, focusable: false })}>
      {title && <title>{title}</title>}
      <path d={MARK_BARS} stroke="var(--ink, #191b1f)" />
      <path d={MARK_TICK} stroke={mono ? 'var(--ink, #191b1f)' : 'var(--brand, #138a5a)'} />
    </svg>
  );
}

/** Kept for existing imports: the mark at the wordmark's size. */
export function LightMark({ size = 22 }: { size?: number }) {
  return <Mark size={Math.round(size * 1.15)} />;
}

export function Wordmark({ size = 22, subtitle, stacked = false }: { size?: number; subtitle?: string; stacked?: boolean }) {
  return (
    <span className={`wordmark${stacked ? ' wordmark-stacked' : ''}`} style={{ fontSize: `${size}px` }}>
      <Mark size={Math.round(size * (stacked ? 2.2 : 1.25))} />
      <span className="wordmark-text">Greenlight</span>
      {subtitle && <span className="wordmark-sub">{subtitle}</span>}
    </span>
  );
}
