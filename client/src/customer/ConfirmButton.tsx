// The only control that can authorise work. Its state depends only on the server view (selection ACTIVE) and the
// connection; never on any speech result. It sends exactly the selection_id and total that it displays.
import { formatRupees } from '../../../src/render/numbers.ts';
import type { CustomerSelectionView } from '../../../server/view-types.ts';
import type { Connection } from '../lib/live.ts';

export interface ConfirmButtonProps {
  readonly selection: CustomerSelectionView | null;
  readonly connection: Connection;
  readonly busy: boolean;
  readonly onConfirm: (selectionId: string, expectedTotalPaise: number) => void;
}

export function confirmEnabled(p: Pick<ConfirmButtonProps, 'selection' | 'connection' | 'busy'>): boolean {
  return p.selection !== null && p.selection.status === 'ACTIVE' && p.connection === 'live' && !p.busy;
}

export function ConfirmButton({ selection, connection, busy, onConfirm }: ConfirmButtonProps) {
  const enabled = confirmEnabled({ selection, connection, busy });
  const amount = selection ? formatRupees(selection.total_paise) : '';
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
      <span>Confirm {amount}</span>
      <span lang="hi" className="confirm-hi">
        पक्का करें {amount}
      </span>
    </button>
  );
}
