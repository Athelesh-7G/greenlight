// The voice-command layer (lane A, DEC-203; v2 DEC-305/306). Mounted once in GarageApp and once in CustomerApp;
// renders nothing unless /api/config says voice: true (GL_VOICE=1). What is said here is parsed ONLY as a command
// (never as dictation). The route returns {transcript, commandId} and never writes the ledger; the grammar is pure;
// the queue presses the real controls, one action at a time, and the feed shows what happened. No countdown.
import { useEffect, useMemo, useRef, useState } from 'react';
import { newCommandId } from '../api.ts';
import { useRecorder, type Recording } from '../recorder.ts';
import { loadConfig } from '../sample.ts';
import { VoiceController } from './controller.ts';
import { ListeningBar, type ListenState } from './ListeningBar.tsx';
import { VoiceFeed } from './VoiceFeed.tsx';
import '../../design/voice.css';

export { caseIdFromPath, DEDUP_MS } from './controller.ts';

/** A command is a few words; the RMS auto-stop usually ends it well before this. */
export const COMMAND_MAX_MS = 8_000;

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

/** POSTs a command clip; the server answers {transcript, commandId} (DEC-304). */
export async function uploadCommand(base: string, r: Recording): Promise<{ transcript: string; commandId: string } | { error: string }> {
  const res = await fetch(`${base}/command-audio`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': r.mime, 'X-Command-Id': newCommandId(), 'X-Duration-Ms': String(r.durationMs) }, body: r.blob }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as { transcript?: string; commandId?: string; message?: string } | null;
  if (!res?.ok || typeof body?.transcript !== 'string' || typeof body.commandId !== 'string') return { error: body?.message ?? 'Not heard. Try again.' };
  return { transcript: body.transcript, commandId: body.commandId };
}

function CommandMic({ side }: { side: Side }) {
  const stopRef = useRef<() => void>(() => undefined);
  const ctl = useMemo(() => new VoiceController({ side, onStopListening: () => stopRef.current() }), [side]);
  const [phase, setPhase] = useState<ListenState | null>(null);

  const upload = async (r: Recording) => {
    const b = ctl.base();
    if (!b) {
      setPhase('failed');
      ctl.fail('Open a case first.');
      return;
    }
    setPhase('thinking');
    const out = await uploadCommand(b, r);
    if ('error' in out) {
      setPhase('failed');
      ctl.fail(out.error);
      return;
    }
    setPhase(null);
    void ctl.handle(out.transcript, out.commandId);
  };

  const rec = useRecorder((r) => void upload(r), COMMAND_MAX_MS, { autoStop: true });
  stopRef.current = () => rec.stop();
  const listening = rec.state.kind === 'recording' || rec.state.kind === 'requesting';
  useEffect(() => {
    if (rec.state.kind === 'error') setPhase('failed');
  }, [rec.state.kind]);

  const state: ListenState | null = listening ? 'listening' : phase;
  return (
    <div className={`voice-layer voice-layer-${side}`} data-voice-layer={side}>
      <div className="voice-panel">
        {state && <ListeningBar state={state} level={rec.level} hint={rec.hint} />}
        <VoiceFeed store={ctl.feed} lang={side === 'mechanic' ? 'ta' : 'hi'} onUndo={() => void ctl.undoByTap()} />
      </div>
      <button
        type="button"
        className={`voice-mic${listening ? ' on' : ''}`}
        aria-pressed={listening}
        aria-label={listening ? 'Stop the voice command' : 'Voice command'}
        data-voice="command-mic"
        onClick={() => {
          if (listening) rec.stop();
          else {
            setPhase('listening');
            void rec.start();
          }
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
