// Loads the receipt from the API (recomputed server-side from the ledger on every request) and shows it with the
// actions. Refetches when the case revision changes, so an edit after confirmation appears as "Updated record".
import { useEffect, useState } from 'react';
import type { CustomerLang as Lang } from '../../../src/render/telugu.ts';
import { RECEIPT_TEXT, type Receipt } from '../../../src/render/receipt.ts';
import { api } from '../lib/api.ts';
import { ReceiptView } from './ReceiptView.tsx';

type Load = { kind: 'loading' } | { kind: 'none' } | { kind: 'error' } | { kind: 'ok'; receipt: Receipt };

export function ReceiptLoader({ url, downloadUrl, primary, twin = null, extraName = null, revision, onBack }: { url: string; downloadUrl: string; primary: Lang; twin?: Lang | null; extraName?: Lang | null; revision: number; onBack?: () => void }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void api<{ receipt: Receipt }>('GET', url).then((r) => {
      if (!live) return;
      if (r.ok) setLoad({ kind: 'ok', receipt: r.data.receipt });
      else setLoad(r.code === 'NO_CONFIRMATION' ? { kind: 'none' } : { kind: 'error' });
    });
    return () => {
      live = false;
    };
  }, [url, revision, attempt]);
  const w = RECEIPT_TEXT[primary];
  if (load.kind === 'loading') {
    return (
      <p className="status status-muted" aria-busy="true">
        <span className="spinner" aria-hidden="true" /> {w.a_loading}
      </p>
    );
  }
  if (load.kind === 'none') return <p className="hint">{w.none_yet}</p>;
  if (load.kind === 'error') {
    return (
      <div className="status status-stale" role="alert">
        <span className="status-icon" aria-hidden="true">
          !
        </span>
        <span>{w.a_error}</span>
        <button type="button" className="secondary" aria-label="Try again" onClick={() => setAttempt((n) => n + 1)}>
          ↻
        </button>
      </div>
    );
  }
  return <ReceiptView receipt={load.receipt} primary={primary} twin={twin} extraName={extraName} actions={{ downloadUrl, ...(onBack ? { onBack } : {}) }} />;
}
