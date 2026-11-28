// Typed configuration. Environment is read once, at startup, and values are trimmed.
// Secrets live only in this object on the server; nothing here is ever sent to a client
// except the derived `liveAvailable` flag (see publicConfig).

export interface Config {
  readonly port: number;
  readonly host: string;
  readonly sarvamApiKey: string;
  readonly garagePasscode: string;
  readonly dataDir: string;
  readonly clientDist: string;
}

export interface PublicConfig {
  readonly liveAvailable: boolean;
}

type Env = Readonly<Record<string, string | undefined>>;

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

export function loadConfig(env: Env): Config {
  return Object.freeze({
    port: parsePort(read(env, 'PORT')),
    host: read(env, 'HOST') || '0.0.0.0',
    sarvamApiKey: read(env, 'SARVAM_API_KEY'),
    garagePasscode: read(env, 'GARAGE_PASSCODE'),
    dataDir: read(env, 'DATA_DIR') || 'data',
    clientDist: read(env, 'CLIENT_DIST') || 'client/dist',
  });
}

/** Live mode is available only when a non-empty Sarvam key is configured. */
export function isLiveAvailable(config: Config): boolean {
  return config.sarvamApiKey.length > 0;
}

/** The only configuration a browser may see. Never add secrets here. */
export function publicConfig(config: Config): PublicConfig {
  return { liveAvailable: isLiveAvailable(config) };
}
