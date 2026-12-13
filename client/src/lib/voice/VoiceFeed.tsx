// The persistent voice feed (DEC-306): collapsible, last 20 entries, each kept until dismissed or 10 minutes old.
// Per entry: what was heard, the actions it parsed to and each action's status in words and an icon (never colour
// alone), plus an Undo chip on the latest entry that changed something.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ActionStatus, FeedStore } from './feed.ts';

export const STATUS_TEXT: Record<ActionStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
  'needs-tap': 'Needs your tap',
  ignored: 'Not done',
};
const STATUS_ICON: Record<ActionStatus, string> = { queued: '…', running: '↻', done: '✓', failed: '✕', 'needs-tap': '☝', ignored: '–' };

/** headless (DEC-309, narrow layout only): no "Voice N" toggle row, always open; the bottom sheet supplies the header. */
export function VoiceFeed({ store, lang, onUndo, children, headless = false }: { store: FeedStore; lang: 'ta' | 'hi' | 'en'; onUndo: () => void; children?: ReactNode; headless?: boolean }) {
  const entries = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const [open, setOpen] = useState(true);
  // Expired entries drop out on the next read: re-read twice a minute.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  if (entries.length === 0 && !children) return null;
  return (
    <section className="voice-feed" aria-label="Voice commands" data-voice-feed>
      {!headless && (
        <button type="button" className="voice-feed-head" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-voice="feed-toggle">
          <span>Voice</span>
          <span className="voice-feed-count">{entries.length}</span>
          <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        </button>
      )}
      {(open || headless) && (
        <div className="voice-feed-body">
          {children}
          <ol className="voice-feed-list" aria-live="polite">
            {entries.map((e) => (
              <li key={e.id} className="voice-entry" data-voice-entry={e.id}>
                <div className="voice-entry-top">
                  {e.heard ? (
                    <p className="voice-entry-heard">
                      <span className="voice-entry-key">Heard:</span> <q lang={lang}>{e.heard}</q>
                    </p>
                  ) : null}
                  <button type="button" className="ghost small voice-entry-close" aria-label="Dismiss" onClick={() => store.dismiss(e.id)} data-voice="dismiss-entry">
                    ×
                  </button>
                </div>
                {e.note && (
                  <p className="voice-entry-note" data-voice-note>
                    {e.note}
                  </p>
                )}
                {e.actions.length > 0 && (
                  <ul className="voice-entry-actions">
                    {e.actions.map((a) => (
                      <li key={a.id} className={`voice-action voice-action-${a.status}`} data-voice-status={a.status}>
                        <span className="voice-action-icon" aria-hidden="true">
                          {STATUS_ICON[a.status]}
                        </span>
                        <span className="voice-action-label">{a.label}</span>
                        <span className="voice-action-status">{STATUS_TEXT[a.status]}</span>
                        {a.message && <span className="voice-action-msg">{a.message}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {e.undoable && (
                  <button type="button" className="secondary small voice-undo" onClick={onUndo} data-voice="undo">
                    Undo
                  </button>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
