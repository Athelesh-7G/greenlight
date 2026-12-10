// Lane A (DEC-203): the command mic's level bars, driven by the real input level from useRecorder (no generated
// shape) plus the four states. Colour is never the only signal: each state also has a text label.
import { LEVEL_HINT_TEXT, type LevelHint } from '../recorder.ts';

export type ListenState = 'listening' | 'thinking' | 'heard' | 'failed';
const SHAPE = [0.45, 0.7, 0.9, 1, 0.9, 0.7, 0.45] as const;
export const LISTEN_LABEL: Record<ListenState, string> = { listening: 'Listening…', thinking: 'Thinking…', heard: 'Heard', failed: 'Not heard' };

export function ListeningBar({ state, level, hint }: { state: ListenState; level: number | null; hint: LevelHint }) {
  const lvl = state === 'listening' ? Math.max(0.06, level ?? 0) : state === 'failed' ? 0.06 : 0.35;
  return (
    <div className={`voice-bar voice-bar-${state}`} data-voice-state={state} role="status" aria-live="polite">
      <span className="voice-bars" aria-hidden="true">
        {SHAPE.map((k, i) => (
          <span key={i} className="voice-bar-col" style={{ transform: `scaleY(${Math.min(1, 0.12 + lvl * k * 1.6).toFixed(3)})`, animationDelay: `${i * 90}ms` }} />
        ))}
      </span>
      <span className="voice-bar-label">{LISTEN_LABEL[state]}</span>
      {state === 'listening' && hint && (
        <span className="voice-bar-hint" data-voice-hint={hint}>
          {LEVEL_HINT_TEXT[hint]}
        </span>
      )}
    </div>
  );
}
