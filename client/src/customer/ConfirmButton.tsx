// The only control that can authorise work. Its state depends only on the server view (selection ACTIVE) and the
// connection; never on any speech result. It sends exactly the selection_id and total that it displays.
import { formatRupees } from '../../../src/render/numbers.ts';
import type { CustomerSelectionView } from '../../../server/view-types.ts';
import type { Connection } from '../lib/live.ts';

export interface ConfirmButtonProps {
  readonly selection: CustomerSelectionView | null;
  readonly connection: Connection;
  readonly busy: boolean;
  /** A new selection is being created: the bar stays visible but disabled (B3 fix 4). */
  readonly pending?: boolean;
  readonly onConfirm: (selectionId: string, expectedTotalPaise: number) => void;
}

export function confirmEnabled(p: Pick<ConfirmButtonProps, 'selection' | 'connection' | 'busy' | 'pending'>): boolean {
  return p.selection !== null && p.selection.status === 'ACTIVE' && p.connection === 'live' && !p.busy && !p.pending;
}

export function ConfirmButton({ selection, connection, busy, pending = false, onConfirm }: ConfirmButtonProps) {
  const enabled = confirmEnabled({ selection, connection, busy, pending });
  const amount = selection ? formatRupees(selection.total_paise) : '';
  if (pending || !selection) {
    return (
      <button type="button" className="confirm" disabled aria-disabled aria-busy>
        <span className="spinner" aria-hidden="true" />
        <span lang="hi" className="confirm-main">
          तैयार हो रहा है…
        </span>
        <span className="confirm-en">Preparing…</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      className="confirm"
      disabled={!enabled}
      aria-disabled={!enabled}
      data-selection={selection?.selection_id}
      onClick={() => {
        if (enabled && selection) onConfirm(selection.selection_id, selection.total_paise);
      }}
    >
      <span className="confirm-icon" aria-hidden="true">
        ✓
      </span>
      <span lang="hi" className="confirm-main">
        {busy ? 'पक्का हो रहा है…' : `पक्का करें ${amount}`}
      </span>
      <span className="confirm-en">{busy ? 'Confirming…' : `Confirm ${amount}`}</span>
    </button>
  );
}
