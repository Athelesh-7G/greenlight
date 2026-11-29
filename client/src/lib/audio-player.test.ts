import { describe, expect, it } from 'vitest';
import { audioReducer, initialAudio, labelFor, type AudioEvent, type AudioState } from './audio-player.ts';

const run = (events: AudioEvent['type'][], from: AudioState = initialAudio) => events.reduce((s, t) => audioReducer(s, { type: t } as AudioEvent), from);
const L = { listen: 'Listen', loading: 'Loading…', pause: 'Pause', resume: 'Continue', again: 'Listen again', retry: 'Retry' };

describe('audio player state machine (B3 fix 9)', () => {
  it('prefetch: idle -> loading -> ready; a slow load then success shows no error', () => {
    expect(run(['PREFETCH_START']).status).toBe('loading');
    expect(run(['PREFETCH_START', 'PREFETCH_OK']).status).toBe('ready');
  });
  it('a failed fetch shows Retry; a real element error while playing shows Retry', () => {
    const s = run(['PREFETCH_START', 'PREFETCH_FAIL']);
    expect(s.status).toBe('error');
    expect(labelFor(s.status, L).text).toBe('Retry');
    expect(run(['TAP', 'EL_PLAYING', 'EL_ERROR']).status).toBe('error');
  });
  it('tap on ready starts; playing shows Pause; tap pauses; next tap resumes', () => {
    let s = run(['PREFETCH_START', 'PREFETCH_OK', 'TAP']);
    expect([s.status, s.effect]).toEqual(['starting', 'play']);
    s = audioReducer(s, { type: 'EL_PLAYING' });
    expect(labelFor(s.status, L).text).toBe('Pause');
    s = audioReducer(s, { type: 'TAP' });
    expect([s.status, s.effect]).toEqual(['paused', 'pause']);
    s = audioReducer(s, { type: 'EL_PAUSE' });
    expect(s.status).toBe('paused');
    s = audioReducer(s, { type: 'TAP' });
    expect([s.status, s.effect]).toEqual(['starting', 'resume']);
  });
  it('ended shows "Listen again" and the next tap replays from the start', () => {
    const s = run(['TAP', 'EL_PLAYING', 'EL_ENDED']);
    expect(labelFor(s.status, L).text).toBe('Listen again');
    expect(audioReducer(s, { type: 'TAP' })).toEqual({ status: 'starting', effect: 'restart' });
  });
  it('double tap during loading or starting does not restart or stop the audio', () => {
    const loading = run(['PREFETCH_START', 'TAP', 'TAP']);
    expect([loading.status, loading.effect]).toEqual(['loading', null]);
    const starting = run(['TAP', 'TAP']);
    expect([starting.status, starting.effect]).toEqual(['starting', null]);
  });
  it('the iOS case: a rejected play() while loading is not an error, and a later "playing" wins', () => {
    let s = run(['TAP', 'PLAY_REJECTED']);
    expect(s.status).toBe('ready');
    s = run(['TAP', 'EL_ERROR', 'EL_PLAYING']);
    expect(s.status).toBe('playing');
  });
  it('never shows a stale error after the audio finished; element errors without a play attempt are ignored', () => {
    expect(run(['TAP', 'EL_PLAYING', 'EL_ENDED', 'EL_ERROR']).status).toBe('ended');
    expect(run(['EL_ERROR']).status).toBe('idle');
    expect(run(['PREFETCH_START', 'PREFETCH_OK', 'EL_ERROR']).status).toBe('ready');
  });
  it('retry from error starts playing again; a pause event while paused or starting changes nothing', () => {
    expect(run(['PREFETCH_START', 'PREFETCH_FAIL', 'TAP'])).toEqual({ status: 'starting', effect: 'play' });
    expect(run(['TAP', 'EL_PAUSE']).status).toBe('starting');
  });
  it('labels: loading is busy, every state has a visible label', () => {
    expect(labelFor('loading', L)).toEqual({ icon: '', text: 'Loading…', busy: true });
    for (const st of ['idle', 'loading', 'ready', 'starting', 'playing', 'paused', 'ended', 'error'] as const) expect(String(labelFor(st, L).text).length).toBeGreaterThan(0);
  });
});
