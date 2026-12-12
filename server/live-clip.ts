// Finale Phase 1 (fix 7): the maintainer's own committed A1 recording (samples/a1_mechanic_ta.m4a, consented; no
// generated audio), sent through the REAL speech-to-text path of a Live case when GL_LIVE_CLIP=1. The server reads
// the file itself, so a "Recorded clip" label can never be attached to other audio by a client.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const LIVE_CLIP = { id: 'a1', file: 'a1_mechanic_ta.m4a', mime: 'audio/mp4', duration_ms: 10_581 } as const;

let cache: { dir: string; bytes: Uint8Array } | null = null;

/** The clip's bytes (memory cache), or null when the file is not in this checkout or is too large to upload. */
export function liveClipAudio(samplesDir: string, maxBytes: number): Uint8Array | null {
  const dir = path.resolve(samplesDir);
  if (cache?.dir === dir) return cache.bytes;
  const file = path.join(dir, LIVE_CLIP.file);
  try {
    if (statSync(file).size > maxBytes) return null;
    const bytes = new Uint8Array(readFileSync(file));
    cache = { dir, bytes };
    return bytes;
  } catch {
    return null;
  }
}
