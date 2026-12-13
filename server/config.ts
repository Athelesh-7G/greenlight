// Typed configuration. Environment is read once, at startup, and values are trimmed.
// Secrets live only in this object on the server; nothing here is ever sent to a client
// except the derived `liveAvailable` flag (see publicConfig).
import { teluguReviewState } from '../src/render/telugu.ts';
import { parsePublicUrl } from './link-base.ts';

export interface Config {
  readonly port: number;
  readonly host: string;
  readonly sarvamApiKey: string;
  readonly garagePasscode: string;
  readonly dataDir: string;
  readonly clientDist: string;
  /** Speech spend caps in paise (estimates; DEC-43). B6: GL_SPEND_DAILY_PAISE / GL_SPEND_TOTAL_PAISE; never shown in any UI. */
  readonly spendCapDailyPaise: number;
  readonly spendCapTotalPaise: number;
  readonly retentionDays: number;
  /** Express "trust proxy" value: which peers may set X-Forwarded-* (DEC-44). */
  readonly trustProxy: string;
  readonly linkTtlHours: number;
  /** B6: resolved mode. GL_MODE=auto (default): a Sarvam key means live, no key means sample. */
  readonly mode: 'live' | 'sample';
  /** /sample and its endpoints work (always in sample mode; in live mode only with GL_SAMPLE_ENABLED=1). */
  readonly sampleEnabled: boolean;
  /** GL_SAMPLE_AUDIO=auto|off: play recorded Bulbul audio when its (gitignored) file exists, or never. */
  readonly sampleAudio: 'auto' | 'off';
  /** B11: at most this many guided-demo cases are kept; the oldest is removed to make room (public hosting safety). */
  readonly maxSampleCases: number;
  readonly samplesDir: string;
  /** B7: the dev-only component gallery at /design (GL_DESIGN=1); 404 otherwise. */
  readonly designGallery: boolean;
  /** B7: English glosses under Hindi/Tamil free text (GL_GLOSS=on|off, default on). */
  readonly glossEnabled: boolean;
  /** B8: GL_LIVE_DEMO_URL, a hosted Live deployment shown as a "Live demo" link on the home page. https only
   * (anything else is ignored); read at runtime, never baked into the build. null when unset. */
  readonly liveDemoUrl: string | null;
  /** Finale Phase 1 (fix 8): GL_PUBLIC_URL, the base of Deepak's link (origin, no trailing slash); null when unset or
   * invalid (then the address the laptop used is the base). */
  readonly publicUrl: string | null;
  /** Why GL_PUBLIC_URL was ignored (plain words, never the value); null when it is unset or valid. */
  readonly publicUrlError: string | null;
  /** Finale Phase 1 (fix 7): GL_LIVE_CLIP=1 lets a Live case send the maintainer's committed A1 recording through the
   * real speech-to-text path, labelled "Recorded clip". Default off. */
  readonly liveClip: boolean;
  /** Upgrade prep (DEC-203): GL_VOICE=1 mounts the voice-command layer (server/voice-routes.ts, client VoiceLayer). Default off. */
  readonly voice: boolean;
  /** DEC-307: GL_VOICE_DEBUG=1 (with GL_VOICE=1) adds a typed-command box and the gated command-text routes, which
   * register typed text exactly like a transcript (no speech-to-text, no spend). Default off; never set in a deploy file. */
  readonly voiceDebug: boolean;
  /** Upgrade prep (DEC-201): GL_DOMAIN_RO=1 offers the RO / water-purifier service ("ro-" case IDs). Default off. */
  readonly domainRo: boolean;
  /** Upgrade prep (DEC-202): GL_TELUGU=1 offers Telugu as a customer language. Default off. */
  readonly telugu: boolean;
  /** Lane T (DEC-367): GL_TELUGU_UNREVIEWED=1, development only: with GL_TELUGU=1, offers Telugu before the native review
   * is applied; every Telugu customer screen then shows a draft banner that cannot be hidden. Never in a deploy file. */
  readonly teluguUnreviewed: boolean;
  /** DEC-320: GL_SIGNING_KEY_FILE, an Ed25519 PKCS8 PEM outside DATA_DIR (generated at boot when missing). Empty = signing disabled. */
  readonly signingKeyFile: string;
  /** GL_SECOND_TRANSLATOR=1: the anchor cross-check ("Cross-check") with a second Sarvam translation model. Default off;
   * server-only (not in /api/config). Live mode with a key only. */
  readonly secondTranslator: boolean;
  /** DEC-404: GL_GARAGE_OPEN=1, an explicit opt-in for a hosted demo: the mechanic workspace needs no passcode. Honoured
   * only with BOTH spend caps set above 0 in the environment (the server refuses to start otherwise). */
  readonly garageOpen: boolean;
}

export interface PublicConfig {
  readonly liveAvailable: boolean;
  readonly mode: 'live' | 'sample';
  readonly sampleEnabled: boolean;
  readonly liveDemoUrl: string | null;
  /** Upgrade flags: present (true) only when on, so /api/config is byte-identical to before with every flag off. */
  readonly voice?: true;
  readonly voiceDebug?: true;
  readonly domainRo?: true;
  readonly telugu?: true;
  /** Lane T: Telugu is offered only through GL_TELUGU_UNREVIEWED (draft translations). */
  readonly teluguDraft?: true;
  /** DEC-404: the garage needs no login (GL_GARAGE_OPEN=1 with both spend caps set). */
  readonly garageOpen?: true;
}

/** B8: an https URL without credentials, or null. */
export function parseLiveDemoUrl(raw: string | undefined): string | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

type Env = Readonly<Record<string, string | undefined>>;

export const DEFAULT_TRUST_PROXY = 'loopback,linklocal,uniquelocal';

function read(env: Env, name: string): string {
  return (env[name] ?? '').trim();
}

function parsePort(raw: string): number {
  if (raw === '') return 3000;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`PORT must be an integer between 1 and 65535 (got "${raw}")`);
  }
  return n;
}

function parsePositive(env: Env, name: string, fallback: number, { integer = false } = {}): number {
  const raw = read(env, name);
  if (raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || (integer && !Number.isInteger(n))) {
    throw new Error(`${name} must be a positive ${integer ? 'integer' : 'number'} (got "${raw}")`);
  }
  return n;
}

function parseEnum<T extends string>(env: Env, name: string, allowed: readonly T[], fallback: T): T {
  const raw = read(env, name).toLowerCase();
  if (raw === '') return fallback;
  if (!(allowed as readonly string[]).includes(raw)) throw new Error(`${name} must be one of ${allowed.join(', ')} (got "${raw}")`);
  return raw as T;
}

/** B9 (A10): example values copied from .env.example (old or new) count as NOT SET, so a copied file never turns
 * into a working-looking Live setup with a guessable passcode. The keyless demo path is unaffected. */
export const PLACEHOLDER_KEYS: ReadonlySet<string> = new Set(['your-sarvam-api-key-here', 'your-sarvam-api-key', 'replace-with-your-sarvam-api-key']);
export const PLACEHOLDER_PASSCODES: ReadonlySet<string> = new Set(['change-me-123', 'change-me', 'changeme', 'choose-your-own-passcode']);

export function loadConfig(env: Env): Config {
  const rawKey = read(env, 'SARVAM_API_KEY');
  const key = PLACEHOLDER_KEYS.has(rawKey.toLowerCase()) ? '' : rawKey;
  const rawPass = read(env, 'GARAGE_PASSCODE');
  const passcode = PLACEHOLDER_PASSCODES.has(rawPass.toLowerCase()) ? '' : rawPass;
  const modeSetting = parseEnum(env, 'GL_MODE', ['auto', 'live', 'sample'] as const, 'auto');
  const mode: 'live' | 'sample' = modeSetting === 'auto' ? (key ? 'live' : 'sample') : modeSetting;
  const sampleFlag = read(env, 'GL_SAMPLE_ENABLED');
  if (sampleFlag !== '' && sampleFlag !== '0' && sampleFlag !== '1') throw new Error(`GL_SAMPLE_ENABLED must be 0 or 1 (got "${sampleFlag}")`);
  const clipFlag = read(env, 'GL_LIVE_CLIP');
  if (clipFlag !== '' && clipFlag !== '0' && clipFlag !== '1') throw new Error(`GL_LIVE_CLIP must be 0 or 1 (got "${clipFlag}")`);
  const flag01 = (name: string): boolean => {
    const v = read(env, name);
    if (v !== '' && v !== '0' && v !== '1') throw new Error(`${name} must be 0 or 1 (got "${v}")`);
    return v === '1';
  };
  const publicUrl = parsePublicUrl(read(env, 'GL_PUBLIC_URL'));
  const garageOpen = flag01('GL_GARAGE_OPEN');
  if (garageOpen) {
    const missing = ['GL_SPEND_DAILY_PAISE', 'GL_SPEND_TOTAL_PAISE'].filter((n) => !(Number(read(env, n)) > 0));
    if (missing.length > 0) throw new Error(`GL_GARAGE_OPEN=1 opens the garage without a passcode, so it needs both spend caps set above 0. Set ${missing.join(' and ')} (paise), or remove GL_GARAGE_OPEN.`);
  }
  return Object.freeze({
    port: parsePort(read(env, 'PORT')),
    host: read(env, 'HOST') || '0.0.0.0',
    sarvamApiKey: key,
    garagePasscode: passcode,
    dataDir: read(env, 'DATA_DIR') || 'data',
    clientDist: read(env, 'CLIENT_DIST') || 'client/dist',
    spendCapDailyPaise: parsePositive(env, 'GL_SPEND_DAILY_PAISE', 20_000, { integer: true }),
    spendCapTotalPaise: parsePositive(env, 'GL_SPEND_TOTAL_PAISE', 100_000, { integer: true }),
    retentionDays: parsePositive(env, 'GL_RETENTION_DAYS', 7),
    maxSampleCases: parsePositive(env, 'GL_MAX_SAMPLE_CASES', 200, { integer: true }),
    trustProxy: read(env, 'GL_TRUST_PROXY') || DEFAULT_TRUST_PROXY,
    linkTtlHours: parsePositive(env, 'GL_LINK_TTL_HOURS', 8),
    mode,
    sampleEnabled: mode === 'sample' || sampleFlag === '1',
    sampleAudio: parseEnum(env, 'GL_SAMPLE_AUDIO', ['auto', 'off'] as const, 'auto'),
    samplesDir: read(env, 'GL_SAMPLES_DIR') || 'samples',
    designGallery: read(env, 'GL_DESIGN') === '1',
    glossEnabled: parseEnum(env, 'GL_GLOSS', ['on', 'off'] as const, 'on') === 'on',
    liveDemoUrl: parseLiveDemoUrl(read(env, 'GL_LIVE_DEMO_URL')),
    publicUrl: publicUrl?.ok ? publicUrl.base : null,
    publicUrlError: publicUrl && !publicUrl.ok ? publicUrl.reason : null,
    liveClip: clipFlag === '1',
    voice: flag01('GL_VOICE'),
    voiceDebug: flag01('GL_VOICE_DEBUG'),
    domainRo: flag01('GL_DOMAIN_RO'),
    telugu: flag01('GL_TELUGU'),
    teluguUnreviewed: flag01('GL_TELUGU_UNREVIEWED'),
    signingKeyFile: read(env, 'GL_SIGNING_KEY_FILE'),
    secondTranslator: flag01('GL_SECOND_TRANSLATOR'),
    garageOpen,
  });
}

/**
 * Lane T (DEC-367): the review gate. Telugu is a customer-language choice at case creation only with GL_TELUGU=1, in
 * Live mode (never keyless Sample mode: no recorded Telugu exists), and only when every Telugu label and core-flow
 * string is reviewed by a native Telugu speaker; GL_TELUGU_UNREVIEWED=1 (development) lifts only the review condition.
 */
export function teluguOffer(config: Config, reviewComplete: boolean): 'off' | 'reviewed' | 'draft' {
  if (!config.telugu || config.mode !== 'live') return 'off';
  if (reviewComplete) return 'reviewed';
  return config.teluguUnreviewed ? 'draft' : 'off';
}

/** Live mode is available only when a non-empty Sarvam key is configured and the mode is live (GL_MODE). */
export function isLiveAvailable(config: Config): boolean {
  return config.sarvamApiKey.length > 0 && config.mode === 'live';
}

export type GarageAccess = 'open' | 'passcode' | 'misconfigured';

/**
 * PLAN 7.4 / B2: with a speech key the passcode is mandatory; without a key and without a passcode the
 * mechanic routes are open (keyless judge run). A key without a passcode locks the garage (no paid calls
 * can be triggered by anonymous visitors).
 */
export function garageAccess(config: Config): GarageAccess {
  // DEC-404: the explicit hosted-demo opt-in (loadConfig already required both spend caps for it).
  if (config.garageOpen) return 'open';
  if (config.garagePasscode.length > 0) return 'passcode';
  // B6: in sample mode no paid provider can be called (every result is replayed), so the garage is open as keyless.
  return isLiveAvailable(config) ? 'misconfigured' : 'open';
}

/** The only configuration a browser may see. Never add secrets here. */
export function publicConfig(config: Config): PublicConfig {
  return {
    liveAvailable: isLiveAvailable(config),
    mode: config.mode,
    sampleEnabled: config.sampleEnabled,
    liveDemoUrl: config.liveDemoUrl,
    ...(config.voice ? { voice: true as const } : {}),
    ...(config.voice && config.voiceDebug ? { voiceDebug: true as const } : {}),
    ...(config.domainRo ? { domainRo: true as const } : {}),
    ...(teluguOffer(config, teluguReviewState().complete) !== 'off' ? { telugu: true as const } : {}),
    ...(teluguOffer(config, teluguReviewState().complete) === 'draft' ? { teluguDraft: true as const } : {}),
    ...(config.garageOpen ? { garageOpen: true as const } : {}),
  };
}
