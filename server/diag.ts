// B9 (Phase 8): GET /api/diag, the data behind /diag. Plain status for a judge or the maintainer: version, mode,
// whether a key and a passcode are set (yes/no only, never a value), the recorded library, and storage health.
// No secrets, no spend figures (spend stays CLI-only, `npm run usage`), no case ids, no paths.
import { constants } from 'node:fs';
import { access, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isLiveAvailable } from './config.ts';
import type { NetGuard } from './net-guard.ts';
import { scenarioOffered } from './sample.ts';
import type { Services } from './services.ts';

export interface DiagReport {
  readonly app: 'greenlight';
  readonly version: string;
  readonly node: string;
  readonly mode: 'live' | 'sample';
  readonly live_available: boolean;
  readonly speech_key_set: boolean;
  readonly garage_passcode_set: boolean;
  readonly guided_demo: boolean;
  readonly library: null | {
    readonly transcripts: number;
    readonly translations: number;
    readonly speech: number;
    readonly speech_audio_present: number;
    readonly clips: number;
    readonly clips_audio_present: number;
    readonly scenarios: number;
  };
  readonly storage: { readonly writable: boolean; readonly cases: number; readonly cases_ok: number; readonly cases_read_only: number };
  readonly outbound_requests_blocked: number | null;
  readonly uptime_s: number;
}

let cachedVersion: string | null = null;
function appVersion(): string {
  if (cachedVersion !== null) return cachedVersion;
  try {
    const pkg = JSON.parse(readFileSync(path.resolve('package.json'), 'utf8')) as { version?: unknown };
    cachedVersion = typeof pkg.version === 'string' ? pkg.version : 'unknown';
  } catch {
    cachedVersion = 'unknown';
  }
  return cachedVersion;
}

export async function diagReport(s: Services, guard: NetGuard | null, startedAt: Date): Promise<DiagReport> {
  const { config, library } = s;
  let writable = false;
  try {
    await mkdir(config.dataDir, { recursive: true });
    await access(config.dataDir, constants.W_OK);
    writable = true;
  } catch {
    writable = false;
  }
  let ok = 0;
  let ro = 0;
  const ids = s.store.caseIds();
  for (const id of ids) {
    const v = s.store.get(id);
    if (!v) continue;
    if (v.integrity === 'OK') ok += 1;
    else ro += 1;
  }
  return {
    app: 'greenlight',
    version: appVersion(),
    node: process.versions.node,
    mode: config.mode,
    live_available: isLiveAvailable(config),
    speech_key_set: config.sarvamApiKey.length > 0,
    garage_passcode_set: config.garagePasscode.length > 0,
    guided_demo: config.sampleEnabled,
    library: library
      ? {
          transcripts: library.manifest.stt.length,
          translations: library.manifest.translate.length,
          speech: library.manifest.tts.length,
          speech_audio_present: library.manifest.tts.filter((e) => library.ttsAudio(e) !== null).length,
          clips: library.manifest.clips.length,
          clips_audio_present: library.manifest.clips.filter((c) => library.clipPath(c) !== null).length,
          scenarios: s.scenarios.filter((sc) => scenarioOffered(sc, library)).length,
        }
      : null,
    storage: { writable, cases: ids.length, cases_ok: ok, cases_read_only: ro },
    outbound_requests_blocked: guard ? guard.blocked() : null,
    uptime_s: Math.max(0, Math.round((s.now().getTime() - startedAt.getTime()) / 1000)),
  };
}
