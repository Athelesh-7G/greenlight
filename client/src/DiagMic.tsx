import { useEffect, useRef, useState } from 'react';
import { AppBar } from './ui/components.tsx';
import { AUDIO } from './lib/recorder.ts';

/** A4: the capture settings the device actually applied (deviceId and groupId left out: they identify the device). */
const SETTING_KEYS = ['echoCancellation', 'noiseSuppression', 'autoGainControl', 'channelCount', 'sampleRate', 'sampleSize', 'latency'] as const;

// FR-S5: device audio support and HTTPS check. The MIME type is probed at runtime, never hardcoded.
export const PROBE_TYPES = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mpeg',
  'audio/wav',
] as const;

const RECORD_MS = 5000;

type Probe = { type: string; supported: boolean | null };

type RecState =
  | { kind: 'idle' }
  | { kind: 'requesting' }
  | { kind: 'recording'; mimeType: string; remainingMs: number }
  | { kind: 'done'; mimeType: string; bytes: number; url: string }
  | { kind: 'error'; message: string };

function probe(): Probe[] {
  const hasRecorder = typeof window.MediaRecorder !== 'undefined';
  return PROBE_TYPES.map((type) => ({
    type,
    supported: hasRecorder ? MediaRecorder.isTypeSupported(type) : null,
  }));
}

function explain(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone permission was denied. Allow microphone access for this site (iPhone: Settings › Apps › Safari › Microphone, or the "aA" menu › Website Settings), then tap Record again.';
  }
  if (name === 'NotFoundError') return 'No microphone was found on this device.';
  if (name === 'NotReadableError') return 'The microphone is busy in another app. Close it and try again.';
  return `Recording failed: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`;
}

function Row({ label, value }: { label: string; value: boolean | null | string }) {
  const text = value === true ? 'yes' : value === false ? 'no' : value === null ? 'not available' : value;
  const icon = value === true ? '✓' : value === false ? '✗' : '–';
  return (
    <tr>
      <th scope="row">
        <code>{label}</code>
      </th>
      <td className={value === true ? 'yes' : value === false ? 'no' : ''}>
        <span aria-hidden="true">{icon} </span>
        {text}
      </td>
    </tr>
  );
}

export function DiagMic() {
  const [probes] = useState<Probe[]>(probe);
  const [rec, setRec] = useState<RecState>({ kind: 'idle' });
  const [applied, setApplied] = useState<Record<string, unknown> | null>(null);
  const urlRef = useRef<string | null>(null);

  const secure = window.isSecureContext;
  const hasGetUserMedia = typeof navigator.mediaDevices?.getUserMedia === 'function';
  const hasRecorder = typeof window.MediaRecorder !== 'undefined';
  const firstSupported = probes.find((p) => p.supported === true)?.type ?? null;

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  async function record() {
    if (!secure) {
      setRec({ kind: 'error', message: 'The microphone needs HTTPS (or localhost). Open this page through the https:// tunnel link.' });
      return;
    }
    if (!hasGetUserMedia || !hasRecorder) {
      setRec({ kind: 'error', message: 'This browser does not support microphone recording (getUserMedia or MediaRecorder is missing).' });
      return;
    }
    if (!firstSupported) {
      setRec({ kind: 'error', message: 'None of the probed audio formats is supported by MediaRecorder here.' });
      return;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setRec({ kind: 'requesting' });
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...AUDIO.constraints } });
    } catch (err) {
      setRec({ kind: 'error', message: explain(err) });
      return;
    }
    const track = stream.getAudioTracks?.()[0];
    setApplied(track && typeof track.getSettings === 'function' ? { ...track.getSettings() } : null);
    try {
      const recorder = new MediaRecorder(stream, { mimeType: firstSupported });
      const chunks: Blob[] = [];
      const startedAt = performance.now();
      const mimeType = recorder.mimeType || firstSupported;
      const tick = window.setInterval(() => {
        const remainingMs = Math.max(0, RECORD_MS - (performance.now() - startedAt));
        setRec({ kind: 'recording', mimeType, remainingMs });
      }, 200);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        window.clearInterval(tick);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        setRec({ kind: 'done', mimeType, bytes: blob.size, url });
      };
      recorder.onerror = () => {
        window.clearInterval(tick);
        stream.getTracks().forEach((t) => t.stop());
        setRec({ kind: 'error', message: 'The recorder stopped with an error. Try again.' });
      };
      recorder.start();
      setRec({ kind: 'recording', mimeType, remainingMs: RECORD_MS });
      window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, RECORD_MS);
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      setRec({ kind: 'error', message: explain(err) });
    }
  }

  const busy = rec.kind === 'requesting' || rec.kind === 'recording';

  return (
    <>
    <AppBar role="Microphone check" />
    <main className="page diag">
      <header className="masthead">
        <p className="crumb">
          <a href="/">Greenlight</a> › Diagnostics
        </p>
        <h1>Microphone check</h1>
        <p className="lede">Checks whether this device and browser can record audio for Greenlight. Nothing is uploaded or stored.</p>
      </header>

      <section className="card">
        <h2>Environment</h2>
        <table className="diag">
          <tbody>
            <Row label="window.isSecureContext" value={secure} />
            <Row label="navigator.mediaDevices.getUserMedia" value={hasGetUserMedia} />
            <Row label="window.MediaRecorder" value={hasRecorder} />
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>MediaRecorder.isTypeSupported</h2>
        <table className="diag">
          <tbody>
            {probes.map((p) => (
              <Row key={p.type} label={p.type} value={p.supported} />
            ))}
          </tbody>
        </table>
        <p className="hint">
          First supported type: <strong>{firstSupported ?? 'none'}</strong>
        </p>
      </section>

      <section className="card">
        <h2>Test recording</h2>
        <button type="button" className="primary" onClick={record} disabled={busy}>
          {rec.kind === 'recording'
            ? `Recording… ${Math.ceil(rec.remainingMs / 1000)} s`
            : rec.kind === 'requesting'
              ? 'Waiting for permission…'
              : 'Record 5 seconds'}
        </button>
        {rec.kind === 'done' && (
          <div className="result" role="status">
            <table className="diag">
              <tbody>
                <Row label="MIME type" value={rec.mimeType} />
                <Row label="Size (bytes)" value={String(rec.bytes)} />
              </tbody>
            </table>
            <audio controls src={rec.url} />
          </div>
        )}
        {rec.kind === 'error' && (
          <p className="status status-stale" role="alert">
            <span className="status-icon" aria-hidden="true">
              !
            </span>
            <span>{rec.message}</span>
          </p>
        )}
      </section>

      <section className="card">
        <h2>Audio settings</h2>
        <p className="hint">
          Requested: <code>{JSON.stringify(AUDIO.constraints)}</code>
        </p>
        {applied ? (
          <table className="diag" data-diag="track-settings">
            <tbody>
              {SETTING_KEYS.filter((k) => k in applied).map((k) => (
                <Row key={k} label={k} value={typeof applied[k] === 'boolean' ? (applied[k] as boolean) : String(applied[k])} />
              ))}
            </tbody>
          </table>
        ) : (
          <p className="hint">Record once to see what this device applied (track.getSettings()).</p>
        )}
      </section>

      <section className="card">
        <h2>Browser</h2>
        <p className="mono">{navigator.userAgent}</p>
      </section>
    </main>
    </>
  );
}
