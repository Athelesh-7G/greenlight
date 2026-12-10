// A play control driven by the single audio state machine (B3 fix 9). The label and icon always show the state;
// "could not be loaded" appears only after a real failure.
import type { ReactNode } from 'react';
import { labelFor, useAudioPlayer, type PlayerLabels } from './audio-player.ts';

export function AudioButton({ src, prefetch = false, labels, failText, className = 'secondary', onPlaying, bars = false, action }: { src: string | null; prefetch?: boolean; labels: PlayerLabels; failText: ReactNode; className?: string; onPlaying?: () => void; bars?: boolean; action?: string }) {
  const { state, onTap, bind } = useAudioPlayer(src, { prefetch, ...(onPlaying ? { onPlaying } : {}) });
  const l = labelFor(state.status, labels);
  return (
    <div className="audio-control" data-audio-state={state.status}>
      <button type="button" className={className} onClick={onTap} disabled={!src || l.busy} aria-busy={l.busy} {...(action ? { 'data-action': action } : {})}>
        {l.busy ? <span className="spinner" aria-hidden="true" /> : <span aria-hidden="true">{l.icon} </span>}
        {l.text}
        {/* B9: playback bars move only while the audio actually plays (driven by the player state, never decorative). */}
        {bars && (
          <span className={`ds-audio${state.status === 'playing' ? ' on' : ''}`} aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        )}
      </button>
      {state.status === 'error' && (
        <p className="hint status-stale" role="alert">
          {failText}
        </p>
      )}
      <audio {...bind} />
    </div>
  );
}
