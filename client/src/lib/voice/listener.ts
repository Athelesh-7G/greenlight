// Continuous listening (DEC-305). One toggle: Start listening / Stop listening. A voice-activity detector cuts the
// microphone into speech segments; each segment (at least 400 ms, at most 12 s) becomes a WAV, is posted to the
// command-audio route, and the transcript goes to the voice controller. The detector pauses while the app plays audio,
// speaks, or records with another microphone; it pauses when the tab is hidden and waits for a tap to resume; it stops
// itself after 20 minutes without a recognised command and after 300 clips. No audio is stored. The audio source is
// injected (tests use a fake; the page uses the self-hosted Silero VAD, loaded on first start).
import { durationMs, encodeWav, VAD_SAMPLE_RATE } from './wav.ts';

export type ListenPhase = 'off' | 'starting' | 'listening' | 'hearing' | 'processing' | 'paused' | 'error';

export interface SpeechCallbacks {
  readonly onSpeechStart: () => void;
  readonly onSpeechEnd: (audio: Float32Array) => void;
  readonly onMisfire: () => void;
}
/** What the listener needs from a voice-activity detector. */
export interface SpeechSource {
  start(cb: SpeechCallbacks): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  /** Ends the current segment now (submits what was heard so far). */
  flush(): Promise<void>;
  destroy(): Promise<void>;
}

export const MIN_SPEECH_MS = 400;
export const MAX_SPEECH_MS = 12_000;
export const IDLE_STOP_MS = 20 * 60_000;
export const MAX_CLIPS = 300;
export const BUSY_POLL_MS = 300;

export const NOTICE = {
  hidden: 'Listening paused — tap to resume',
  idle: 'Stopped listening: 20 minutes without a command',
  cap: 'Stopped listening: 300 voice clips this session. Tap Start listening to go on',
  busy: 'Paused while the app plays or records audio',
} as const;

export interface ListenState {
  readonly phase: ListenPhase;
  readonly notice?: string;
  readonly clips: number;
}

export interface ListenerDeps {
  /** Creates (lazily loads) the detector. */
  readonly source: () => Promise<SpeechSource>;
  /** Posts one clip; resolves with the transcript and its commandId, or an error message. */
  readonly upload: (wav: Blob, ms: number) => Promise<{ transcript: string; commandId: string } | { error: string }>;
  /** Hands the transcript to the voice controller. */
  readonly handle: (transcript: string, commandId: string) => void;
  /** Reports a failure line for the feed. */
  readonly fail: (message: string) => void;
  /** Why the app is using audio right now (playing, speaking, recording), or null. */
  readonly appBusy: () => string | null;
  readonly onChange: (s: ListenState) => void;
  /** DEC-390: a clip ended and is about to be uploaded (the customer side starts its lexicon fetch here). */
  readonly onClip?: () => void;
}

export class Listener {
  private state: ListenState = { phase: 'off', clips: 0 };
  private src: SpeechSource | null = null;
  private inFlight = 0;
  private speaking = false;
  private forceTimer: number | null = null;
  private idleTimer: number | null = null;
  private busyTimer: number | null = null;
  private pausedFor: 'busy' | 'hidden' | null = null;
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly deps: ListenerDeps) {}

  get current(): ListenState {
    return this.state;
  }

  private set(p: Partial<ListenState> & { phase: ListenPhase }, notice?: string) {
    this.state = { clips: this.state.clips, ...p, ...(notice ? { notice } : {}) };
    if (!notice) this.state = { phase: this.state.phase, clips: this.state.clips };
    this.deps.onChange(this.state);
  }
  private settled() {
    if (this.state.phase === 'off' || this.state.phase === 'paused' || this.state.phase === 'error') return;
    this.set({ phase: this.speaking ? 'hearing' : this.inFlight > 0 ? 'processing' : 'listening' });
  }

  async start(): Promise<void> {
    if (this.state.phase !== 'off' && this.state.phase !== 'error') return;
    this.state = { phase: 'off', clips: 0 };
    this.set({ phase: 'starting' });
    try {
      this.src = await this.deps.source();
      await this.src.start({ onSpeechStart: () => this.onStart(), onSpeechEnd: (a) => this.onEnd(a), onMisfire: () => this.onMisfire() });
    } catch (e) {
      this.src = null;
      this.set({ phase: 'error' }, e instanceof Error && /permission|denied|notallowed/i.test(`${e.name} ${e.message}`) ? 'Microphone permission was refused' : 'Listening could not start on this device');
      return;
    }
    this.pausedFor = null;
    this.armIdle();
    this.busyTimer = window.setInterval(() => void this.checkBusy(), BUSY_POLL_MS);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.set({ phase: 'listening' });
  }

  async stop(notice?: string): Promise<void> {
    if (this.state.phase === 'off') return;
    this.clearTimers();
    document.removeEventListener('visibilitychange', this.onVisibility);
    const src = this.src;
    this.src = null;
    this.speaking = false;
    this.pausedFor = null;
    this.set({ phase: 'off' }, notice);
    await src?.destroy().catch(() => undefined);
  }

  /** The person tapped the chip after a pause for a hidden tab. */
  async resume(): Promise<void> {
    if (this.state.phase !== 'paused' || this.pausedFor !== 'hidden') return;
    if (this.deps.appBusy()) return void this.set({ phase: 'paused' }, NOTICE.busy);
    this.pausedFor = null;
    await this.src?.resume();
    this.armIdle();
    this.set({ phase: 'listening' });
  }

  /** A command was recognised: the idle timer starts again. */
  recognised(): void {
    if (this.state.phase !== 'off') this.armIdle();
  }

  private clearTimers() {
    for (const t of [this.forceTimer, this.idleTimer]) if (t !== null) window.clearTimeout(t);
    if (this.busyTimer !== null) window.clearInterval(this.busyTimer);
    this.forceTimer = this.idleTimer = this.busyTimer = null;
  }
  private armIdle() {
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => void this.stop(NOTICE.idle), IDLE_STOP_MS);
  }

  private onVisibility = () => {
    if (document.visibilityState === 'hidden' && this.state.phase !== 'off' && this.state.phase !== 'error') {
      this.pausedFor = 'hidden';
      void this.src?.pause();
      this.speaking = false;
      this.set({ phase: 'paused' }, NOTICE.hidden);
    }
  };

  private async checkBusy() {
    if (this.pausedFor === 'hidden' || this.state.phase === 'off') return;
    const busy = this.deps.appBusy();
    if (busy && this.pausedFor === null) {
      this.pausedFor = 'busy';
      this.speaking = false;
      await this.src?.pause();
      this.set({ phase: 'paused' }, NOTICE.busy);
    } else if (!busy && this.pausedFor === 'busy') {
      this.pausedFor = null;
      await this.src?.resume();
      this.set({ phase: 'listening' });
      this.settled();
    }
  }

  private onStart() {
    if (this.pausedFor) return;
    this.speaking = true;
    if (this.forceTimer !== null) window.clearTimeout(this.forceTimer);
    this.forceTimer = window.setTimeout(() => void this.src?.flush(), MAX_SPEECH_MS);
    this.settled();
  }
  private onMisfire() {
    this.speaking = false;
    if (this.forceTimer !== null) window.clearTimeout(this.forceTimer);
    this.settled();
  }
  private onEnd(audio: Float32Array) {
    this.speaking = false;
    if (this.forceTimer !== null) window.clearTimeout(this.forceTimer);
    this.forceTimer = null;
    const clip = audio.length > (MAX_SPEECH_MS / 1000) * VAD_SAMPLE_RATE ? audio.subarray(0, (MAX_SPEECH_MS / 1000) * VAD_SAMPLE_RATE) : audio;
    const ms = durationMs(clip);
    if (ms < MIN_SPEECH_MS || this.state.phase === 'off') return this.settled();
    const clips = this.state.clips + 1;
    this.state = { ...this.state, clips };
    this.inFlight += 1;
    this.settled();
    this.deps.onClip?.();
    const wav = encodeWav(clip);
    // Uploads run in order, so commands reach the queue in the order they were spoken.
    this.chain = this.chain.then(async () => {
      const out = await this.deps.upload(wav, ms).catch(() => ({ error: 'Not heard. Say it again.' }));
      this.inFlight -= 1;
      if ('error' in out) this.deps.fail(out.error);
      else this.deps.handle(out.transcript, out.commandId);
      this.settled();
    });
    if (clips >= MAX_CLIPS) void this.chain.then(() => this.stop(NOTICE.cap));
  }
}
