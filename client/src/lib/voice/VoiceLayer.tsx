// The voice-command layer (lane A, DEC-203; v2 DEC-305/306). Mounted once in GarageApp and once in CustomerApp;
// renders nothing unless /api/config says voice: true (GL_VOICE=1). One Start listening / Stop listening toggle with a
// state chip; what is heard is parsed ONLY as a command (never as dictation). The command route returns
// {transcript, commandId} and never writes the ledger; the grammar is pure; the queue presses the real controls one
// action at a time and the feed shows what happened. No countdown; Undo instead.
import { useEffect, useMemo, useRef, useState } from 'react';
import { newCommandId } from '../api.ts';
import { loadConfig } from '../sample.ts';
import { VoiceController } from './controller.ts';
import { Listener, NOTICE, type ListenPhase, type ListenState, type SpeechSource } from './listener.ts';
import { VoiceFeed } from './VoiceFeed.tsx';
import { NarrowVoice, useNarrow } from './MobileVoice.tsx';
import { awaitVadPreload, scheduleVadPreload } from './vad-preload.ts';
import '../../design/voice.css';

export { caseIdFromPath, DEDUP_MS } from './controller.ts';

type Side = 'mechanic' | 'customer';

export const PHASE_TEXT: Record<ListenPhase, string> = {
  off: 'Voice off',
  starting: 'Starting…',
  listening: 'Listening',
  hearing: 'Hearing you',
  processing: 'Working…',
  paused: 'Paused',
  error: 'Voice unavailable',
};

/** Why the app itself is using audio now (the detector pauses meanwhile), or null. */
export function appAudioBusy(doc: Document = document): string | null {
  if (Array.from(doc.querySelectorAll<HTMLMediaElement>('audio, video')).some((m) => !m.paused && !m.ended)) return 'playing';
  if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) return 'speaking';
  if (doc.querySelector('[data-action="mic"][aria-pressed="true"]')) return 'recording';
  return null;
}

/** DEC-387: `heardLang` is the language of the mechanic's own words ('hi' in a Hindi-speaking mechanic's case). */
export function VoiceLayer({ side, source, heardLang = 'ta' }: { side: Side; source?: () => Promise<SpeechSource>; heardLang?: 'ta' | 'hi' | 'en' }) {
  const [flags, setFlags] = useState<{ voice: boolean; debug: boolean }>({ voice: false, debug: false });
  useEffect(() => {
    let live = true;
    void loadConfig().then((c) => {
      const cfg = c as { voice?: boolean; voiceDebug?: boolean } | null;
      if (live) setFlags({ voice: cfg?.voice === true, debug: cfg?.voiceDebug === true });
    });
    return () => {
      live = false;
    };
  }, []);
  return flags.voice ? <ContinuousVoice side={side} heardLang={heardLang} debug={flags.debug} {...(source ? { source } : {})} /> : null;
}

/** DEC-307 (GL_VOICE_DEBUG=1 only): typed text registered like a transcript; no speech-to-text, no spend. */
export async function submitCommandText(base: string, text: string): Promise<{ transcript: string; commandId: string } | { error: string }> {
  const res = await fetch(`${base}/command-text`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as { transcript?: string; commandId?: string; message?: string } | null;
  if (!res?.ok || typeof body?.transcript !== 'string' || typeof body.commandId !== 'string') return { error: body?.message ?? 'Could not register the text.' };
  return { transcript: body.transcript, commandId: body.commandId };
}

function DebugText({ ctl }: { ctl: VoiceController }) {
  const [text, setText] = useState('');
  const run = async () => {
    const b = ctl.base();
    const t = text.trim();
    if (!t) return;
    if (!b) return ctl.fail('Open a case first.');
    const out = await submitCommandText(b, t);
    if ('error' in out) return ctl.fail(out.error);
    setText('');
    void ctl.handle(out.transcript, out.commandId);
  };
  return (
    <form
      className="voice-debug"
      data-voice="debug-text"
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <label>
        <span>Type a command (debug, no speech-to-text)</span>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoComplete="off" />
      </label>
      <button type="submit" className="secondary small">
        Run
      </button>
    </form>
  );
}

/** POSTs a command clip; the server answers {transcript, commandId} (DEC-304). */
export async function uploadCommand(base: string, wav: Blob, ms: number): Promise<{ transcript: string; commandId: string } | { error: string }> {
  const res = await fetch(`${base}/command-audio`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': wav.type || 'audio/wav', 'X-Command-Id': newCommandId(), 'X-Duration-Ms': String(ms) }, body: wav }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as { transcript?: string; commandId?: string; message?: string } | null;
  if (!res?.ok || typeof body?.transcript !== 'string' || typeof body.commandId !== 'string') return { error: body?.message ?? 'Not heard. Say it again.' };
  return { transcript: body.transcript, commandId: body.commandId };
}

// DEC-389: a background preload still running is awaited first (capped), so the tap never downloads the files twice.
const loadVad = async (): Promise<SpeechSource> => {
  await awaitVadPreload();
  return (await import('./vad-source.ts')).createVadSource();
};
// DEC-390: the customer's detector ends a command after a shorter silence; the garage keeps the library default.
const loadVadFor = async (side: Side): Promise<SpeechSource> => {
  if (side !== 'customer') return loadVad();
  await awaitVadPreload();
  const m = await import('./vad-source.ts');
  return m.createVadSource({ redemptionMs: m.CUSTOMER_REDEMPTION_MS });
};

export function ContinuousVoice({ side, source = loadVad, debug = false, heardLang = 'ta' }: { side: Side; source?: () => Promise<SpeechSource>; debug?: boolean; heardLang?: 'ta' | 'hi' | 'en' }) {
  const listenerRef = useRef<Listener | null>(null);
  const ctl = useMemo(
    () =>
      new VoiceController({
        side,
        onStopListening: () => void listenerRef.current?.stop(),
        onRecognised: () => listenerRef.current?.recognised(),
      }),
    [side],
  );
  const [state, setState] = useState<ListenState>({ phase: 'off', clips: 0 });
  const listener = useMemo(() => {
    const l = new Listener({
      source: source === loadVad ? () => loadVadFor(side) : source,
      onClip: () => ctl.prefetchLexicon(),
      upload: async (wav, ms) => {
        const b = ctl.base();
        return b ? uploadCommand(b, wav, ms) : { error: 'Open a case first.' };
      },
      handle: (t, id) => void ctl.handle(t, id),
      fail: (m) => ctl.fail(m),
      appBusy: () => appAudioBusy(),
      onChange: setState,
    });
    listenerRef.current = l;
    return l;
  }, [ctl, source, side]);
  useEffect(() => () => void listener.stop(), [listener]);
  // DEC-389: only where the real detector would load (an injected source, as in tests, never preloads).
  useEffect(() => (source === loadVad ? scheduleVadPreload(side === 'mechanic' ? 'garage' : 'customer') : undefined), [source, side]);

  const on = state.phase !== 'off' && state.phase !== 'error';
  const resumable = state.phase === 'paused' && state.notice === NOTICE.hidden;
  const narrow = useNarrow();
  // DEC-309: below the workspace breakpoint, one round mic, a toast and a history sheet; the wide markup is unchanged.
  if (narrow)
    return (
      <NarrowVoice
        side={side}
        heardLang={heardLang}
        feed={ctl.feed}
        on={on}
        resumable={resumable}
        notice={state.notice}
        startingText={state.phase === 'starting' ? PHASE_TEXT.starting : undefined}
        onToggle={() => void (resumable ? listener.resume() : on ? listener.stop() : listener.start())}
        onUndo={() => void ctl.undoByTap()}
        debugBox={debug ? <DebugText ctl={ctl} /> : null}
      />
    );
  return (
    <div className={`voice-layer voice-layer-${side}`} data-voice-layer={side}>
      <div className="voice-panel">
        <VoiceFeed store={ctl.feed} lang={side === 'mechanic' ? heardLang : 'hi'} onUndo={() => void ctl.undoByTap()}>
          {debug ? <DebugText ctl={ctl} /> : null}
        </VoiceFeed>
      </div>
      <div className="voice-controls">
        {(on || state.notice) && (
          <button
            type="button"
            className={`voice-chip voice-chip-${state.phase}`}
            data-voice-state={state.phase}
            onClick={() => (resumable ? void listener.resume() : undefined)}
            aria-disabled={!resumable}
            aria-live="polite"
          >
            <span className="voice-chip-dot" aria-hidden="true" />
            <span>{PHASE_TEXT[state.phase]}</span>
            {state.notice && <span className="voice-chip-notice">{state.notice}</span>}
          </button>
        )}
        <button
          type="button"
          className={`voice-mic${on ? ' on' : ''}`}
          aria-pressed={on}
          data-voice="listen-toggle"
          onClick={() => void (on ? listener.stop() : listener.start())}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2Z" fill="currentColor" />
          </svg>
          <span className="voice-mic-label">{on ? 'Stop listening' : 'Start listening'}</span>
        </button>
      </div>
    </div>
  );
}
