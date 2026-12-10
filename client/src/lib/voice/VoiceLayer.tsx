// The voice-command layer (lane A, DEC-203). Mounted once in GarageApp and once in CustomerApp; renders nothing
// unless /api/config says voice: true (GL_VOICE=1). A floating Command mic, separate from the dictation mic: what is
// said here is parsed ONLY as a command (never as dictation). The route returns a transcript and never writes the
// ledger; the grammar is pure; the dispatcher presses the real controls (voice does the work, only a tap commits).
import { useCallback, useEffect, useRef, useState } from 'react';
import { parseCommand } from '../../../../src/understand/commands.ts';
import { newCommandId } from '../api.ts';
import { useRecorder, type Recording } from '../recorder.ts';
import { loadConfig } from '../sample.ts';
import { contextFor, customerScreen, mechanicScreen, planFor, type Lexicon, type Plan } from './dispatch.ts';
import { ListeningBar, type ListenState } from './ListeningBar.tsx';
import { VoiceToast, type ToastResult } from './VoiceToast.tsx';
import '../../design/voice.css';

/** A command is a few words; the RMS auto-stop usually ends it well before this. */
export const COMMAND_MAX_MS = 8_000;
/** The same transcript twice within this window is one command. */
export const DEDUP_MS = 3_000;

type Side = 'mechanic' | 'customer';

export function VoiceLayer({ side }: { side: Side }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void loadConfig().then((c) => live && setOn((c as { voice?: boolean } | null)?.voice === true));
    return () => {
      live = false;
    };
  }, []);
  return on ? <CommandMic side={side} /> : null;
}

/** Mechanic case id from the URL (Live garage or the sample garage pane); null on the case list. */
export function caseIdFromPath(path: string): string | null {
  return /^\/garage\/case\/([A-Za-z0-9_-]+)/.exec(path)?.[1] ?? /^\/sample\/garage\/([A-Za-z0-9_-]+)/.exec(path)?.[1] ?? null;
}

interface Pending {
  readonly plan: Extract<Plan, { kind: 'act' }>;
}

function CommandMic({ side }: { side: Side }) {
  const [phase, setPhase] = useState<ListenState | null>(null);
  const [toast, setToast] = useState<{ heard: string; result: ToastResult } | null>(null);
  const pending = useRef<Pending | null>(null);
  const last = useRef<{ text: string; at: number } | null>(null);
  const held = useRef<{ at: number; suppressClick: boolean }>({ at: 0, suppressClick: false });

  const path = () => window.location.pathname;
  const base = () => {
    if (side === 'customer') return '/api/me';
    const id = caseIdFromPath(path());
    return id ? `/api/cases/${encodeURIComponent(id)}` : null;
  };

  const commit = useCallback(async () => {
    const p = pending.current;
    pending.current = null;
    if (p?.plan.commit) await p.plan.commit();
    setToast((t) => (t ? { ...t, result: { kind: 'doing', label: t.result.kind === 'doing' ? t.result.label : '', wait: false } } : t));
  }, []);
  const cancel = useCallback(() => {
    const p = pending.current;
    pending.current = null;
    setToast((t) => (t && p ? { ...t, result: { kind: 'cancelled', label: p.plan.label } } : t));
  }, []);

  const handle = useCallback(
    async (heard: string) => {
      const now = Date.now();
      if (last.current && last.current.text === heard && now - last.current.at < DEDUP_MS) {
        setPhase(null);
        return;
      }
      last.current = { text: heard, at: now };
      const b = base();
      const lexRes = b ? await fetch(`${b}/command-lexicon`, { credentials: 'same-origin', cache: 'no-store' }).catch(() => null) : null;
      const lex: Lexicon = lexRes?.ok ? ((await lexRes.json()) as Lexicon) : { items: [], case_items: [] };
      const screen = side === 'mechanic' ? (b ? mechanicScreen(path()) : 'list') : customerScreen();
      const cmd = parseCommand(heard, contextFor(side, lex, screen));
      setPhase('heard');
      if ('none' in cmd) {
        pending.current = null;
        setToast({ heard, result: { kind: 'none' } });
        return;
      }
      if (cmd.command === 'cancel') {
        const p = pending.current;
        pending.current = null;
        setToast({ heard, result: p ? { kind: 'cancelled', label: p.plan.label } : { kind: 'none', hint: 'Nothing to cancel.' } });
        return;
      }
      // A new command replaces one still waiting: the waiting one never runs.
      pending.current = null;
      const plan = planFor(cmd, side, lex, path());
      if (plan.kind === 'none') return setToast({ heard, result: { kind: 'none', ...(plan.hint ? { hint: plan.hint } : {}) } });
      if (plan.kind === 'refuse') return setToast({ heard, result: { kind: 'refuse', message: plan.message } });
      for (const step of plan.prep) await step();
      if (plan.wait) {
        pending.current = { plan };
        setToast({ heard, result: { kind: 'doing', label: plan.label, wait: true } });
      } else {
        setToast({ heard, result: { kind: 'doing', label: plan.label, wait: false } });
        if (plan.commit) await plan.commit();
      }
    },
    [side],
  );

  const upload = useCallback(
    async (r: Recording) => {
      const b = base();
      if (!b) {
        setPhase('failed');
        setToast({ heard: '', result: { kind: 'error', message: 'Open a case first.' } });
        return;
      }
      setPhase('thinking');
      const res = await fetch(`${b}/command-audio`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': r.mime, 'X-Command-Id': newCommandId(), 'X-Duration-Ms': String(r.durationMs) }, body: r.blob }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { transcript?: string; message?: string } | null;
      if (!res?.ok || typeof body?.transcript !== 'string') {
        setPhase('failed');
        setToast({ heard: '', result: { kind: 'error', message: body?.message ?? 'Not heard. Try again.' } });
        return;
      }
      await handle(body.transcript);
    },
    [handle],
  );

  const rec = useRecorder((r) => void upload(r), COMMAND_MAX_MS, { autoStop: true });
  const listening = rec.state.kind === 'recording' || rec.state.kind === 'requesting';
  useEffect(() => {
    if (rec.state.kind === 'error') setPhase('failed');
  }, [rec.state.kind]);

  const start = () => {
    setPhase('listening');
    void rec.start();
  };
  const toggle = () => {
    if (held.current.suppressClick) {
      held.current.suppressClick = false;
      return;
    }
    if (listening) rec.stop();
    else start();
  };

  const state: ListenState | null = listening ? 'listening' : phase;
  return (
    <div className={`voice-layer voice-layer-${side}`} data-voice-layer={side}>
      {(toast || state) && (
        <div className="voice-panel">
          {state && <ListeningBar state={state} level={rec.level} hint={rec.hint} />}
          {toast && (
            <VoiceToast
              heard={toast.heard}
              lang={side === 'mechanic' ? 'ta' : 'hi'}
              result={toast.result}
              paused={listening || phase === 'thinking'}
              onCancel={cancel}
              onElapsed={() => void commit()}
              onClose={() => {
                setToast(null);
                setPhase(null);
              }}
            />
          )}
        </div>
      )}
      <button
        type="button"
        className={`voice-mic${listening ? ' on' : ''}`}
        aria-pressed={listening}
        aria-label={listening ? 'Stop the voice command' : 'Voice command'}
        data-voice="command-mic"
        onClick={toggle}
        onPointerDown={() => {
          // The press that starts listening must not also stop it on its trailing click.
          held.current = { at: Date.now(), suppressClick: !listening };
          if (!listening) start();
        }}
        onPointerUp={() => {
          // Hold to talk: a long press that started listening stops on release; a short tap keeps listening until
          // the silence auto-stop or a second tap.
          if (held.current.suppressClick && Date.now() - held.current.at > 450) rec.stop();
        }}
      >
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2Z" fill="currentColor" />
        </svg>
        <span className="voice-mic-label">Command</span>
      </button>
    </div>
  );
}
