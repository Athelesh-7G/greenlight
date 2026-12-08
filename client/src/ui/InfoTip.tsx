// B9: a small ⓘ that opens a one-line note. Per-item provenance lives here instead of repeated chips in the flow.
// Batch E (E4, E5): in Live pages the open note is placed inside the viewport and closes on an outside tap (popover.tsx).
import type { ReactNode } from 'react';
import { Icon } from './Icon.tsx';
import { useInfoPopover } from './popover.tsx';

export function InfoTip({ label, children, align = 'start' }: { label: string; children: ReactNode; align?: 'start' | 'end' }) {
  const pop = useInfoPopover(align);
  return (
    <details className={`infotip infotip-${align}`} ref={pop.ref} onToggle={pop.onToggle}>
      <summary aria-label={label} title={label}>
        <Icon name="info" size={16} />
      </summary>
      {pop.renderBody(<div className="infotip-body">{children}</div>)}
    </details>
  );
}
