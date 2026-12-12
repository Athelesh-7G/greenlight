// DEC-389 (changes DEC-308's load timing): after a page has loaded and is idle, fetch the voice detector's code chunk
// and its self-hosted runtime files (/vad/) at low priority, so the first "Start listening" finds them in the HTTP
// cache instead of downloading about 17 MB after the tap. Only files are fetched: no microphone, no AudioContext, no
// detector or model session is created here (that stays inside the tap, which iPhone Safari needs). Same-origin
// URLs, exactly the ones the detector requests later (VAD_BASE + name, credentials same-origin). Once per page; a
// failure is silent and the tap then loads everything as before.

/** The detector's runtime files in the order it requests them (client/vite.config.ts serves them at /vad/). */
export const VAD_FILES = ['silero_vad_v5.onnx', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'vad.worklet.bundle.min.js'] as const;
export const VAD_PRELOAD_BASE = '/vad/';
/** The homepage preloads only on a desktop: a wide screen with a fine pointer. */
export const DESKTOP_QUERY = '(min-width: 1100px) and (pointer: fine)';
/** How long the tap waits for a preload still running before it loads on its own. */
export const TAP_WAIT_CAP_MS = 20_000;
/** Fallback delay after the load event where requestIdleCallback is missing (Safari). */
export const IDLE_FALLBACK_MS = 1500;

export type PreloadWhere = 'garage' | 'customer' | 'home';

type Conn = { saveData?: boolean; effectiveType?: string };
export interface PreloadEnv {
  readonly inFrame: () => boolean;
  readonly connection: () => Conn | undefined;
  readonly matches: (query: string) => boolean;
}

export interface PreloadDeps {
  readonly fetch: (url: string, init: RequestInit & { priority?: 'low' | 'high' | 'auto' }) => Promise<Response>;
  /** The same dynamic import the tap uses, so the chunk (and the detector library it pulls in) is cached. */
  readonly importSource: () => Promise<unknown>;
}

const browserEnv: PreloadEnv = {
  inFrame: () => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  },
  connection: () => (navigator as Navigator & { connection?: Conn }).connection,
  matches: (q) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches,
};

/** True where the preload may run: never in a frame, on data saver or a 2g connection; the homepage only on desktop. */
export function shouldPreload(where: PreloadWhere, env: PreloadEnv = browserEnv): boolean {
  if (env.inFrame()) return false;
  const c = env.connection();
  if (c?.saveData === true) return false;
  if (c?.effectiveType === '2g' || c?.effectiveType === 'slow-2g') return false;
  if (where === 'home') return env.matches(DESKTOP_QUERY);
  return true;
}

let inflight: Promise<void> | null = null;
let running = false;

/** Reads a response body to the end without keeping it (so the HTTP cache stores the whole file). */
async function drain(res: Response): Promise<void> {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (res.body && typeof WritableStream === 'function') await res.body.pipeTo(new WritableStream());
  else await res.arrayBuffer();
}

const browserDeps = (): PreloadDeps => ({
  fetch: (url, init) => fetch(url, init),
  importSource: async () => (await import('./vad-source.ts')).loadVadLibrary(),
});

/** Fetches the chunk and the files once per page. Never rejects. */
export function preloadVad(deps: PreloadDeps = browserDeps()): Promise<void> {
  if (inflight) return inflight;
  running = true;
  inflight = (async () => {
    await deps.importSource();
    // One file at a time, at low priority, so the page's own requests go first.
    for (const name of VAD_FILES) await drain(await deps.fetch(VAD_PRELOAD_BASE + name, { credentials: 'same-origin', priority: 'low' }));
  })()
    .catch(() => undefined)
    .finally(() => {
      running = false;
    });
  return inflight;
}

/** The tap's loader calls this first: it waits for a preload that is still running (so the files are not fetched
 *  twice), at most TAP_WAIT_CAP_MS; with no preload, or after one finished or failed, it returns at once. */
export async function awaitVadPreload(capMs: number = TAP_WAIT_CAP_MS): Promise<void> {
  if (!inflight || !running) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([inflight, new Promise<void>((r) => (timer = setTimeout(r, capMs)))]);
  if (timer !== undefined) clearTimeout(timer);
}

type IdleWin = Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

/** After the load event and an idle moment, preloads if shouldPreload allows. Returns a cancel function. */
export function scheduleVadPreload(where: PreloadWhere, deps?: PreloadDeps, env: PreloadEnv = browserEnv): () => void {
  if (typeof window === 'undefined' || inflight || !shouldPreload(where, env)) return () => undefined;
  const w = window as IdleWin;
  let cancelled = false;
  let idleId: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const go = () => {
    if (!cancelled && shouldPreload(where, env)) void preloadVad(deps);
  };
  const onLoad = () => {
    if (cancelled) return;
    if (typeof w.requestIdleCallback === 'function') idleId = w.requestIdleCallback(go, { timeout: 5000 });
    else timer = setTimeout(go, IDLE_FALLBACK_MS);
  };
  if (document.readyState === 'complete') onLoad();
  else window.addEventListener('load', onLoad, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener('load', onLoad);
    if (idleId !== undefined) w.cancelIdleCallback?.(idleId);
    if (timer !== undefined) clearTimeout(timer);
  };
}

/** Tests only: forget the page's preload. */
export function resetVadPreloadForTests(): void {
  inflight = null;
  running = false;
}
