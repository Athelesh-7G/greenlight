// Lane A (DEC-203): "Heard: <transcript> -> Doing: <action>". A ledger-writing action waits WAIT_MS with a visible
// countdown and Cancel; a tap on Cancel (or the spoken cancel words, handled by VoiceLayer) stops it. While the
// command mic is listening again the countdown is paused, so a spoken "cancel" can arrive in time.
import { useEffect, useRef } from 'react';
import { NO_COMMAND, WAIT_MS } from './dispatch.ts';

export type ToastResult =
  | { readonly kind: 'doing'; readonly label: string; readonly wait: boolean }
  | { readonly kind: 'refuse'; readonly message: string }
  | { readonly kind: 'none'; readonly hint?: string }
  | { readonly kind: 'cancelled'; readonly label: string }
  | { readonly kind: 'error'; readonly message: string };

export function VoiceToast({ heard, lang, result, paused = false, onCancel, onElapsed, onClose }: { heard: string; lang: 'ta' | 'hi'; result: ToastResult; paused?: boolean; onCancel: () => void; onElapsed: () => void; onClose: () => void }) {
  const waiting = result.kind === 'doing' && result.wait;
  const elapsed = useRef(onElapsed);
  elapsed.current = onElapsed;
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!waiting || paused) return;
    const t = window.setTimeout(() => elapsed.current(), WAIT_MS);
    return () => window.clearTimeout(t);
  }, [waiting, paused, heard, result]);
  useEffect(() => {
    if (waiting) return;
    const t = window.setTimeout(() => close.current(), 4500);
    return () => window.clearTimeout(t);
  }, [waiting, heard, result]);

  return (
    <div className={`voice-toast voice-toast-${result.kind}`} role="status" aria-live="polite" data-voice-toast={result.kind}>
      <p className="voice-toast-heard">
        <span className="voice-toast-key">Heard:</span>{' '}
        <q lang={lang}>{heard}</q>
      </p>
      {result.kind === 'doing' && (
        <p className="voice-toast-doing">
          <span className="voice-toast-key">Doing:</span> {result.label}
        </p>
      )}
      {result.kind === 'refuse' && <p className="voice-toast-refuse">{result.message}</p>}
      {result.kind === 'none' && (
        <p className="voice-toast-none">
          {NO_COMMAND}
          {result.hint ? <span className="voice-toast-hint"> {result.hint}</span> : null}
        </p>
      )}
      {result.kind === 'cancelled' && <p className="voice-toast-none">Cancelled: {result.label}</p>}
      {result.kind === 'error' && <p className="voice-toast-none">{result.message}</p>}
      {waiting && (
        <div className="voice-toast-wait">
          <span className={`voice-countdown${paused ? ' paused' : ''}`} aria-hidden="true">
            <span key={`${heard}-${paused ? 'p' : 'r'}`} style={{ animationDuration: `${WAIT_MS}ms` }} />
          </span>
          <button type="button" className="secondary small voice-cancel" onClick={onCancel} data-voice="cancel">
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
