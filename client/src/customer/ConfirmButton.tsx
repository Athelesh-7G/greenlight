// The only control that can authorise work. Its state depends only on the server view (selection ACTIVE) and the
// connection; never on any speech result. It sends exactly the selection_id and total that it displays.
import { formatRupees } from '../../../src/render/numbers.ts';
import type { CustomerSelectionView } from '../../../server/view-types.ts';
import type { Connection } from '../lib/live.ts';
import { useDisplay } from '../ui/bilingual.tsx';
import { teString } from '../../../src/render/telugu.ts';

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
  // B8: the label follows the display preference (Hindi + English, Hindi, or English); the amount is always the
  // selection's own total from the ledger.
  const { pref, native } = useDisplay();
  // Lane T: a Telugu case reads its label from the Telugu strings table (English when not drafted).
  const te = native === 'te';
  const hi = pref !== 'en';
  const en = pref !== 'native';
  if (pending || !selection) {
    return (
      <button type="button" className="confirm" disabled aria-disabled aria-busy>
        <span className="spinner" aria-hidden="true" />
        {hi && (
          <span lang={te ? 'te' : 'hi'} className="confirm-main">
            {te ? teString('c.x_preparing', 'Preparing…') : 'तैयार हो रहा है…'}
          </span>
        )}
        {en && (
          <span lang="en" className={hi ? 'confirm-en' : 'confirm-main'}>
            Preparing…
          </span>
        )}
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
      data-guide-target="confirm"
      data-action="confirm"
      onClick={() => {
        if (enabled && selection) onConfirm(selection.selection_id, selection.total_paise);
      }}
    >
      <ConfirmLabel amount={amount} busy={busy} />
    </button>
  );
}

/** The Confirm label (icon, "पक्का करें ₹X" / "Confirm ₹X" in the display preference). Shared by Review and Choose. */
function ConfirmLabel({ amount, busy }: { amount: string; busy: boolean }) {
  const { pref, native } = useDisplay();
  const te = native === 'te';
  const hi = pref !== 'en';
  const en = pref !== 'native';
  return (
    <>
        <span className="confirm-icon" aria-hidden="true">
          ✓
        </span>
        {hi && (
          <span lang={te ? 'te' : 'hi'} className="confirm-main">
            {te ? (busy ? teString('c.x_confirming', 'Confirming…') : teString('c.x_confirm_amount', 'Confirm {amount}', { amount })) : busy ? 'पक्का हो रहा है…' : `पक्का करें ${amount}`}
          </span>
        )}
        {en && (
          <span lang="en" className={hi ? 'confirm-en' : 'confirm-main'}>
            {busy ? 'Confirming…' : `Confirm ${amount}`}
          </span>
        )}
    </>
  );
}

export interface ChooseConfirmProps {
  /** The total the Choose screen shows right now (rate-card prices of the ticked items). */
  readonly totalPaise: number;
  readonly picked: number;
  readonly connection: Connection;
  readonly busy: boolean;
  readonly onConfirm: (expectedTotalPaise: number) => void;
}

export function chooseConfirmEnabled(p: Pick<ChooseConfirmProps, 'picked' | 'connection' | 'busy'>): boolean {
  return p.picked > 0 && p.connection === 'live' && !p.busy;
}

/**
 * taps-and-stats Task A: one-tap Confirm on the Choose screen. A deliberate tap only (never a speech result); it hands
 * back exactly the total it displays, which the parent sends as expected_total_paise after creating the selection, so
 * the server's existing check refuses any total the customer did not see.
 */
export function ChooseConfirmButton({ totalPaise, picked, connection, busy, onConfirm }: ChooseConfirmProps) {
  const enabled = chooseConfirmEnabled({ picked, connection, busy });
  return (
    <button
      type="button"
      className="confirm"
      disabled={!enabled}
      aria-disabled={!enabled}
      aria-busy={busy || undefined}
      data-confirm-total={totalPaise}
      data-guide-target="confirm"
      data-action="confirm"
      onClick={() => {
        if (enabled) onConfirm(totalPaise);
      }}
    >
      <ConfirmLabel amount={formatRupees(totalPaise)} busy={busy} />
    </button>
  );
}
