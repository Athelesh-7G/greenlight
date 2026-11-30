// B9: a small ⓘ that opens a one-line note. Per-item provenance lives here instead of repeated chips in the flow.
import type { ReactNode } from 'react';
import { Icon } from './Icon.tsx';

export function InfoTip({ label, children, align = 'start' }: { label: string; children: ReactNode; align?: 'start' | 'end' }) {
  return (
    <details className={`infotip infotip-${align}`}>
      <summary aria-label={label} title={label}>
        <Icon name="info" size={16} />
      </summary>
      <div className="infotip-body">{children}</div>
    </details>
  );
}
