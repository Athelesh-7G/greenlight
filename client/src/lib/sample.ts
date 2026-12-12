// B6 Sample mode on the client: the public mode, the scenarios (from /api/sample/scenarios) and the recorded clips.
// A clip whose audio file exists in this copy is fed through the app's normal upload path (found by its audio hash);
// otherwise the same server path is asked to look the recorded transcript up by that hash.
import { useEffect, useState } from 'react';
import type { Recording } from './recorder.ts';

export interface PublicConfig {
  readonly liveAvailable: boolean;
  readonly mode: 'live' | 'sample';
  readonly sampleEnabled: boolean;
}
export interface ClipStatus {
  readonly clip_id: string;
  readonly recorded: boolean;
  readonly audio_available: boolean;
  readonly voice: 'maintainer' | 'synthetic_mechanic' | 'synthetic_customer' | null;
  readonly duration_ms: number | null;
  readonly mime: string | null;
}
export interface ScenarioSummary {
  readonly id: string;
  /** DEC-375: 'ro' for the water-purifier scene (R1); older servers omit it (garage). */
  readonly domain?: 'garage' | 'ro';
  readonly title: string;
  readonly summary: string;
  readonly oneline: string;
  readonly parts: readonly string[];
  readonly note: string | null;
  readonly findings: ClipStatus & { readonly text_ta: string | null; readonly text_en?: string | null };
  readonly answer: (ClipStatus & { readonly kind: 'clip'; readonly text_ta: string | null; readonly text_en?: string | null }) | { readonly kind: 'typed'; readonly text_id: string } | null;
  readonly texts: readonly { readonly text_id: string; readonly label: string; readonly text_ta: string; readonly text_en?: string | null }[];
  readonly customer_lines: readonly (ClipStatus & { readonly line_id: 'question' | 'budget' | 'selection'; readonly text_hi: string; readonly text_en?: string | null; readonly selection_note?: string | null })[];
  readonly price_edit: { readonly key: string; readonly to_paise: number } | null;
}

let configP: Promise<PublicConfig | null> | null = null;
let scenariosP: Promise<ScenarioSummary[]> | null = null;

export function loadConfig(): Promise<PublicConfig | null> {
  configP ??= fetch('/api/config', { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<PublicConfig>) : null))
    .catch(() => null);
  return configP;
}
export function loadScenarios(): Promise<ScenarioSummary[]> {
  scenariosP ??= fetch('/api/sample/scenarios', { cache: 'no-store', credentials: 'same-origin' })
    .then((r) => (r.ok ? (r.json() as Promise<{ scenarios: ScenarioSummary[] }>).then((j) => j.scenarios) : []))
    .catch(() => []);
  return scenariosP;
}

export function useConfig(): PublicConfig | null {
  const [c, setC] = useState<PublicConfig | null>(null);
  useEffect(() => void loadConfig().then(setC), []);
  return c;
}
export function useScenario(id: string | null | undefined): ScenarioSummary | null {
  const [s, setS] = useState<ScenarioSummary | null>(null);
  useEffect(() => {
    if (!id) return setS(null);
    void loadScenarios().then((list) => setS(list.find((x) => x.id === id) ?? null));
  }, [id]);
  return s;
}

/** The clip's own bytes, ready for the normal upload function (only when its file is in this copy). */
export async function clipRecording(clip: ClipStatus): Promise<Recording | null> {
  if (!clip.audio_available) return null;
  const res = await fetch(`/api/sample/clips/${encodeURIComponent(clip.clip_id)}`, { cache: 'no-store' });
  if (!res.ok) return null;
  const blob = await res.blob();
  return { blob, mime: clip.mime ?? blob.type, durationMs: clip.duration_ms ?? 1000, capped: false };
}

export const voiceLabel = (v: ClipStatus['voice']): string => (v === 'maintainer' ? "The maintainer's own voice" : v === 'synthetic_customer' ? 'Synthetic customer voice' : v === 'synthetic_mechanic' ? 'Synthetic mechanic voice' : '');

/** B8 (A2): only a voice the device itself reports as local (localService === true) AND Hindi (hi / hi-IN). A
 * page cannot see whether an OS voice contacts a remote service, so a non-local voice is never offered and never
 * used as a fallback; with none, the button is not rendered. */
export function pickLocalHindiVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  return voices.find((x) => x.localService === true && /^hi([-_]|$)/i.test(x.lang)) ?? null;
}

/** A local Hindi voice installed on this device (Web Speech API), or null. Never Sarvam; only offered when present. */
export function useBrowserHindiVoice(): SpeechSynthesisVoice | null {
  const [v, setV] = useState<SpeechSynthesisVoice | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const pick = () => setV(pickLocalHindiVoice(window.speechSynthesis.getVoices()));
    pick();
    window.speechSynthesis.addEventListener('voiceschanged', pick);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', pick);
  }, []);
  return v;
}

export function speakWithBrowser(text: string, voice: SpeechSynthesisVoice): void {
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  window.speechSynthesis.speak(u);
}

/** Leaves the sample: both sample sessions end and both cookies are cleared. */
export async function leaveSample(): Promise<void> {
  await fetch('/api/sample/leave', { method: 'POST', credentials: 'same-origin' }).catch(() => null);
}
