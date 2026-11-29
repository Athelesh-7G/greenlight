import type { ReactNode } from 'react';
// One state machine for every audio player (B3 fix 9). States: idle -> loading -> ready -> starting -> playing ->
// paused / ended, plus error. "Could not be loaded" is shown only after a real element 'error' event or a failed
// fetch, never from a timeout or while something is pending. Extra taps while loading or starting are ignored.
import { useCallback, useEffect, useReducer, useRef } from 'react';

export type AudioStatus = 'idle' | 'loading' | 'ready' | 'starting' | 'playing' | 'paused' | 'ended' | 'error';
export interface AudioState {
  readonly status: AudioStatus;
  /** Set when a tap must reach the element (handled synchronously in the tap handler for iOS). */
  readonly effect: 'play' | 'pause' | 'resume' | 'restart' | 'prefetch' | null;
}

export type AudioEvent =
  | { type: 'PREFETCH_START' }
  | { type: 'PREFETCH_OK' }
  | { type: 'PREFETCH_FAIL' }
  | { type: 'TAP' }
  | { type: 'EL_PLAYING' }
  | { type: 'EL_PAUSE' }
  | { type: 'EL_ENDED' }
  | { type: 'EL_ERROR' }
  | { type: 'PLAY_REJECTED' }
  | { type: 'RESET' };

export const initialAudio: AudioState = { status: 'idle', effect: null };

export function audioReducer(s: AudioState, e: AudioEvent): AudioState {
  const to = (status: AudioStatus, effect: AudioState['effect'] = null): AudioState => ({ status, effect });
  switch (e.type) {
    case 'RESET':
      return initialAudio;
    case 'PREFETCH_START':
      return s.status === 'idle' || s.status === 'error' ? to('loading') : s;
    case 'PREFETCH_OK':
      return s.status === 'loading' ? to('ready') : s;
    case 'PREFETCH_FAIL':
      return s.status === 'loading' ? to('error') : s;
    case 'TAP':
      switch (s.status) {
        case 'idle':
        case 'ready':
          return to('starting', 'play');
        case 'loading':
        case 'starting':
          return { ...s, effect: null }; // ignore: no restart, no stop
        case 'playing':
          return to('paused', 'pause');
        case 'paused':
          return to('starting', 'resume');
        case 'ended':
          return to('starting', 'restart');
        case 'error':
          return to('starting', 'play');
      }
      return s;
    case 'EL_PLAYING':
      return to('playing');
    case 'EL_PAUSE':
      return s.status === 'playing' ? to('paused') : { ...s, effect: null };
    case 'EL_ENDED':
      return to('ended');
    case 'EL_ERROR':
      // A real media error, but only while we were actually trying to play.
      return s.status === 'starting' || s.status === 'playing' ? to('error') : { ...s, effect: null };
    case 'PLAY_REJECTED':
      // Autoplay policy or an interrupted load: not a failure; the user can tap again.
      return s.status === 'starting' ? to('ready') : s;
  }
}

export interface PlayerLabels {
  readonly listen: ReactNode;
  readonly loading: ReactNode;
  readonly pause: ReactNode;
  readonly resume: ReactNode;
  readonly again: ReactNode;
  readonly retry: ReactNode;
}

export function labelFor(status: AudioStatus, l: PlayerLabels): { icon: string; text: ReactNode; busy: boolean } {
  switch (status) {
    case 'idle':
    case 'ready':
      return { icon: '▶', text: l.listen, busy: false };
    case 'loading':
    case 'starting':
      return { icon: '', text: l.loading, busy: true };
    case 'playing':
      return { icon: '❚❚', text: l.pause, busy: false };
    case 'paused':
      return { icon: '▶', text: l.resume, busy: false };
    case 'ended':
      return { icon: '↻', text: l.again, busy: false };
    case 'error':
      return { icon: '↻', text: l.retry, busy: false };
  }
}

/**
 * Binds the state machine to one <audio> element. `prefetch` warms the server cache (read-back), so the first tap is
 * fast; the source is always set inside the tap handler (iOS user-gesture rule).
 */
export function useAudioPlayer(src: string | null, opts: { prefetch?: boolean; onPlaying?: () => void } = {}) {
  const [state, dispatch] = useReducer(audioReducer, initialAudio);
  const el = useRef<HTMLAudioElement | null>(null);
  const loadedSrc = useRef<string | null>(null);

  useEffect(() => {
    dispatch({ type: 'RESET' });
    loadedSrc.current = null;
    if (!src || !opts.prefetch) return;
    let cancelled = false;
    dispatch({ type: 'PREFETCH_START' });
    fetch(src, { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => {
        if (!cancelled) dispatch({ type: r.ok ? 'PREFETCH_OK' : 'PREFETCH_FAIL' });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: 'PREFETCH_FAIL' });
      });
    return () => {
      cancelled = true;
    };
  }, [src, opts.prefetch]);

  const onTap = useCallback(() => {
    const a = el.current;
    if (!a || !src) return;
    const next = audioReducer(state, { type: 'TAP' });
    dispatch({ type: 'TAP' });
    const play = () => a.play().catch((err: unknown) => dispatch({ type: (err as DOMException)?.name === 'NotSupportedError' ? 'EL_ERROR' : 'PLAY_REJECTED' }));
    if (next.effect === 'play') {
      if (loadedSrc.current !== src || state.status === 'error') {
        a.src = src;
        loadedSrc.current = src;
      }
      void play();
    } else if (next.effect === 'pause') a.pause();
    else if (next.effect === 'resume') void play();
    else if (next.effect === 'restart') {
      a.currentTime = 0;
      void play();
    }
  }, [state, src]);

  const bind = {
    ref: el,
    preload: 'none' as const,
    onPlaying: () => {
      dispatch({ type: 'EL_PLAYING' });
      opts.onPlaying?.();
    },
    onPause: () => dispatch({ type: 'EL_PAUSE' }),
    onEnded: () => dispatch({ type: 'EL_ENDED' }),
    onError: () => dispatch({ type: 'EL_ERROR' }),
  };
  return { state, onTap, bind };
}
