// DEC-308: the page's speech source, the Silero voice-activity detector (@ricky0123/vad-web, onnxruntime-web). Loaded
// only on the first "Start listening" (a dynamic import: its code and runtime files are not part of the first page
// load). Model, worklet and WASM are self-hosted at /vad/ (client/vite.config.ts), never fetched from a CDN.
import { AUDIO } from '../recorder.ts';
import type { SpeechCallbacks, SpeechSource } from './listener.ts';
import { MIN_SPEECH_MS } from './listener.ts';

export const VAD_BASE = '/vad/';

const micStream = () => navigator.mediaDevices.getUserMedia({ audio: { ...AUDIO.constraints } });

/** The detector library's chunk (code only: importing it opens no microphone and no AudioContext). DEC-389 preloads
 *  it through this same import, so the tap reuses the loaded module. */
export const loadVadLibrary = () => import('@ricky0123/vad-web');

/** DEC-390: end-of-speech silence for the customer's commands (vad-web's default, 1400 ms, stays for the garage). */
export const CUSTOMER_REDEMPTION_MS = 800;

export async function createVadSource(opts: { redemptionMs?: number } = {}): Promise<SpeechSource> {
  const { MicVAD } = await loadVadLibrary();
  let cb: SpeechCallbacks | null = null;
  const vad = await MicVAD.new({
    model: 'v5',
    baseAssetPath: VAD_BASE,
    onnxWASMBasePath: VAD_BASE,
    startOnLoad: false,
    minSpeechMs: MIN_SPEECH_MS,
    ...(opts.redemptionMs ? { redemptionMs: opts.redemptionMs } : {}),
    // Pausing (app audio, hidden tab, the 12 s force-end) submits what was heard so far.
    submitUserSpeechOnPause: true,
    // Explicit capture constraints: echo cancellation, noise suppression, auto gain, mono.
    getStream: micStream,
    resumeStream: micStream,
    ortConfig: (ort) => {
      ort.env.logLevel = 'error';
      // No cross-origin isolation here (no SharedArrayBuffer): one WASM thread.
      ort.env.wasm.numThreads = 1;
    },
    onSpeechStart: () => cb?.onSpeechStart(),
    onSpeechEnd: (audio) => cb?.onSpeechEnd(audio),
    onVADMisfire: () => cb?.onMisfire(),
  });
  return {
    start: async (c) => {
      cb = c;
      await vad.start();
    },
    pause: () => vad.pause(),
    resume: () => vad.start(),
    flush: async () => {
      await vad.pause();
      await vad.start();
    },
    destroy: async () => {
      cb = null;
      await vad.destroy();
    },
  };
}
