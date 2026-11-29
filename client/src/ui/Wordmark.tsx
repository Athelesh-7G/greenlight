// The Greenlight wordmark (B5): the word plus a small traffic-light housing whose bottom lamp is lit green. The same
// mark (housing + lamp) is the favicon (client/public/favicon.svg). Green here is the brand mark, not a state.
export function LightMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="lightmark" width={size * 0.6} height={size} viewBox="0 0 12 20" aria-hidden="true" focusable="false">
      <rect x="0.75" y="0.75" width="10.5" height="18.5" rx="5.25" fill="#1B1F23" />
      <circle cx="6" cy="5.6" r="2.4" fill="#5B6470" />
      <circle cx="6" cy="14.4" r="2.9" fill="#22A06B" />
    </svg>
  );
}

export function Wordmark({ size = 22, subtitle }: { size?: number; subtitle?: string }) {
  return (
    <span className="wordmark" style={{ fontSize: `${size}px` }}>
      <LightMark size={size} />
      <span className="wordmark-text">Greenlight</span>
      {subtitle && <span className="wordmark-sub">{subtitle}</span>}
    </span>
  );
}
