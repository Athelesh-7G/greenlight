// Finale Phase 1 (fix 9): stage preflight. Read-only and free by default: it reads the environment (booleans only),
// the client bundle, the usage log and the running server's /api/health, and checks disk and Docker. It never prints
// a key, a passcode or any .env value.
//
//   npm run preflight                                   # against http://localhost:$PORT (default 3000)
//   npm run preflight -- --base http://localhost:3104
//   npm run preflight -- --tunnel https://abc.trycloudflare.com   # resolver (system and 1.1.1.1), /api/health, RTT
//   npm run preflight -- --sarvam-probe                 # ONE short PAID speech-to-text call (A1 clip, about 9 paise),
//                                                       # cap-checked first and recorded in DATA_DIR/usage.jsonl
//
// Exit code: 1 only when the selected mode cannot work (Live without a key or passcode, no client bundle, server not
// answering, spend cap reached in Live, the --tunnel address not reaching the server, a failed --sarvam-probe, a
// GL_PUBLIC_URL or --tunnel value the link-base validator rejects).
// Missing optional information is WARN.
import { execFile } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { Resolver } from 'node:dns/promises';
import { existsSync, readFileSync, statfsSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../server/config.ts';
import { parsePublicUrl, publicUrlRejectedMessage } from '../server/link-base.ts';
import { LIVE_CLIP } from '../server/live-clip.ts';
import { istDay, sttEstimatePaise } from '../server/spend.ts';
import { loadSpeechConfig } from '../server/speech.ts';
import { installSafetyNet, probeHealth } from './lib/net-check.ts';
import { sarvamProbe } from './lib/probe.ts';

// Phase 4 D4: nothing unexpected may crash the preflight; it prints one FAIL line and exits 1 instead.
installSafetyNet();

type Level = 'PASS' | 'WARN' | 'FAIL';
const rows: Array<{ level: Level; name: string; detail: string }> = [];
const add = (level: Level, name: string, detail: string) => {
  rows.push({ level, name, detail });
  console.log(`${level.padEnd(4)}  ${name.padEnd(22)} ${detail}`);
};

const args = process.argv.slice(2);
const opt = (name: string): string | null => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1]!.startsWith('--') ? args[i + 1]! : null;
};
const flag = (name: string) => args.includes(name);
if (flag('--help')) {
  console.log('npm run preflight -- [--base <url>] [--tunnel <https-url>] [--sarvam-probe]');
  process.exit(0);
}

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig(process.env);
} catch (e) {
  console.log(`FAIL  config                 ${(e as Error).message}`);
  process.exit(1);
}
const live = config.mode === 'live';
const base = (opt('--base') ?? `http://localhost:${config.port}`).replace(/\/+$/, '');
console.log(`Greenlight preflight: mode from environment = ${config.mode}; server = ${base}${flag('--sarvam-probe') ? '; --sarvam-probe: ONE paid call' : '; no paid calls'}\n`);

async function getJson(url: string, timeoutMs = 5000): Promise<{ status: number; json: Record<string, unknown>; ms: number } | { error: string }> {
  const t0 = performance.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'cache-control': 'no-store' } });
    const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: r.status, json, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return { error: (e as Error).name === 'TimeoutError' ? `no answer in ${timeoutMs / 1000} s` : 'not reachable' };
  }
}

// 1. Health and mode
const h = await getJson(`${base}/api/health`);
if ('error' in h) add('FAIL', 'health', `${base}/api/health ${h.error} (start the server first)`);
else if (h.status !== 200 || h.json['status'] !== 'ok') add('FAIL', 'health', `HTTP ${h.status}`);
else {
  const m = String(h.json['mode']);
  add(m === config.mode ? 'PASS' : 'WARN', 'health and mode', `ok, server mode ${m}${m === config.mode ? '' : ` (this shell's environment says ${config.mode}: run preflight with the same env as the server)`}; ${h.ms} ms`);
}

// 2-4. Key, passcode, Guided flag (booleans only)
const keySet = config.sarvamApiKey.length > 0;
const passSet = config.garagePasscode.length > 0;
add(keySet ? 'PASS' : live ? 'FAIL' : 'WARN', 'SARVAM_API_KEY set', keySet ? 'yes' : live ? 'no (Live cannot transcribe)' : 'no (Guided demo only)');
add(passSet ? 'PASS' : live ? 'FAIL' : 'WARN', 'GARAGE_PASSCODE set', passSet ? 'yes' : live ? 'no (the garage stays locked with a key and no passcode)' : 'no (keyless: garage open)');
// Phase 4 D4: the Guided flag is read from the RUNNING server (/api/config, read-only, no provider call); when that
// is not available, and for the two flags the server does not publish, the line says it is this shell's value.
const pc = await getJson(`${base}/api/config`);
const served = !('error' in pc) && pc.status === 200 && typeof pc.json['sampleEnabled'] === 'boolean' ? (pc.json['sampleEnabled'] as boolean) : null;
const sampleOn = served ?? config.sampleEnabled;
const sampleFrom = served === null ? ' (from this shell)' : ' (running server)';
add(sampleOn ? 'PASS' : 'WARN', 'GL_SAMPLE_ENABLED', `${sampleOn ? (live ? '1: Guided demo available as the fallback' : '1: sample mode') : '0: no Guided fallback on this server; set GL_SAMPLE_ENABLED=1'}${sampleFrom}`);
if (live) add('PASS', 'GL_LIVE_CLIP', `${config.liveClip ? '1: Recorded clip button shown in Live cases' : '0: no Recorded clip button'} (from this shell)`);

// 5. Client bundle
const dist = path.resolve(config.clientDist);
const bundleOk = existsSync(path.join(dist, 'index.html')) && existsSync(path.join(dist, 'assets'));
add(bundleOk ? 'PASS' : 'FAIL', 'client bundle', bundleOk ? `${config.clientDist}/index.html present` : `missing in ${config.clientDist} (run npm run build)`);

// 6. Link base
const pu = parsePublicUrl(process.env['GL_PUBLIC_URL']);
if (pu === null) add('WARN', 'link base', 'GL_PUBLIC_URL not set (from this shell): links use the address the laptop opened; open /garage through the https tunnel before making the link');
else if (!pu.ok) add('FAIL', 'link base', `${publicUrlRejectedMessage(process.env['GL_PUBLIC_URL'] ?? '', pu.reason)} (from this shell); fix it and restart the server, or links use the laptop's address`);
else if (pu.base.startsWith('https://')) add('PASS', 'link base', `GL_PUBLIC_URL ${new URL(pu.base).host} (https) (from this shell)`);
else add('WARN', 'link base', `GL_PUBLIC_URL ${new URL(pu.base).host} is plain http (from this shell): iPhone Safari will not allow the microphone`);

// 7. Spend headroom (estimates from DATA_DIR/usage.jsonl; numbers only here, never in the app)
{
  const file = path.join(path.resolve(config.dataDir), 'usage.jsonl');
  let today = 0;
  let total = 0;
  let calls = 0;
  if (existsSync(file)) {
    const day = istDay(new Date());
    for (const raw of readFileSync(file, 'utf8').split('\n')) {
      if (!raw.trim()) continue;
      try {
        const l = JSON.parse(raw) as { at: string; est_paise: number };
        total += l.est_paise;
        calls += 1;
        if (istDay(new Date(l.at)) === day) today += l.est_paise;
      } catch {
        /* torn final line */
      }
    }
  }
  const dayLeft = config.spendCapDailyPaise - today;
  const totLeft = config.spendCapTotalPaise - total;
  const left = Math.min(dayLeft, totLeft);
  // One S1 two-role run is well under 100 paise by the server's estimate; below that, warn; at zero Live speech pauses.
  const level: Level = left <= 0 ? (live ? 'FAIL' : 'WARN') : left < 100 ? 'WARN' : 'PASS';
  add(level, 'spend headroom', `${existsSync(file) ? `${calls} logged calls; ` : 'no usage log yet; '}today ${today}/${config.spendCapDailyPaise} paise, total ${total}/${config.spendCapTotalPaise} paise (GL_SPEND_DAILY_PAISE / GL_SPEND_TOTAL_PAISE, estimates)`);
}

// 8. Free disk
try {
  const st = statfsSync(existsSync(config.dataDir) ? config.dataDir : '.');
  const gb = (st.bavail * st.bsize) / 1e9;
  add(gb < 1 ? 'FAIL' : gb < 5 ? 'WARN' : 'PASS', 'free disk', `${gb.toFixed(1)} GB`);
} catch {
  add('WARN', 'free disk', 'could not read');
}

// 9. Docker (only the fallback path needs it)
const docker = await new Promise<string>((resolve) => {
  execFile('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 8000 }, (err, out) => resolve(err ? '' : out.trim()));
});
add(docker ? 'PASS' : 'WARN', 'Docker', docker ? `engine ${docker} running` : 'not running or not installed (needed only for a docker compose fallback)');

// 10. Optional tunnel
const tunnel = opt('--tunnel');
if (tunnel) {
  // Batch F (F1, DEC-197): the same validator as GL_PUBLIC_URL (a real host name, no path, query or credentials).
  const tp = parsePublicUrl(tunnel);
  const u = tp?.ok ? new URL(tp.base) : null;
  if (tp && !tp.ok) add('FAIL', 'tunnel', publicUrlRejectedMessage(tunnel, tp.reason, '--tunnel'));
  else if (!u || u.protocol !== 'https:') add('FAIL', 'tunnel', 'give an https:// address');
  else {
    const host = u.hostname;
    const sys = await lookup(host).then((a) => a.address).catch(() => null);
    const cf = new Resolver();
    cf.setServers(['1.1.1.1']);
    const viaCf = await cf.resolve4(host).then((a) => a[0] ?? null).catch(() => null);
    add(sys ? 'PASS' : 'WARN', 'tunnel DNS (system)', sys ? `${host} -> ${sys}` : `${host} does not resolve on this Mac yet (new quick-tunnel names can take a minute; macOS may cache the miss)`);
    add(viaCf ? 'PASS' : 'FAIL', 'tunnel DNS (1.1.1.1)', viaCf ? `${host} -> ${viaCf}` : `${host} does not resolve at 1.1.1.1 (the tunnel is not up, or the name is wrong)`);
    if (!sys && !viaCf) add('FAIL', 'tunnel /api/health', 'not checked: the name does not resolve');
    else if (!sys) add('WARN', 'tunnel /api/health', "not checked from this Mac: its resolver does not know the name yet (the phone uses its own DNS); run again in a minute");
    if (sys || viaCf) {
      // Phase 4 D4: fetch with a timeout (system DNS); on any failure ONE more attempt with IPv4 preferred
      if (sys) {
        const res = await probeHealth(`https://${u.host}/api/health`, { timeoutMs: 8000 });
        const how = res.via === 'ipv4' ? ` (IPv4 after "${res.first_error}")` : '';
        if (!res.ok) add('FAIL', 'tunnel /api/health', `${res.error}${how}`);
        else add(res.status === 200 ? 'PASS' : 'FAIL', 'tunnel /api/health', `HTTP ${res.status}, mode ${res.mode ?? '?'}, round trip ${res.ms} ms${how}`);
      }
      if (pu?.ok && new URL(pu.base).host !== u.host) add('WARN', 'tunnel vs link base', `GL_PUBLIC_URL is ${new URL(pu.base).host}, not this tunnel: links would point elsewhere`);
      console.log('      note: quick tunnels buffer live updates (SSE), so the phone falls back to polling every 2 s: changes appear within about 2 s.');
    }
  }
}

// 11. Optional paid probe: ONE short speech-to-text call, never retried, through the server's spend accounting
// (caps checked before the call, the estimate appended to DATA_DIR/usage.jsonl after it; scripts/lib/probe.ts).
if (flag('--sarvam-probe')) {
  if (!keySet) add('FAIL', 'sarvam probe', 'no key set');
  else {
    const usageDir = path.resolve(config.dataDir);
    const est = sttEstimatePaise(LIVE_CLIP.duration_ms);
    console.log(`      PAID call: one Saaras speech-to-text of the ${(LIVE_CLIP.duration_ms / 1000).toFixed(1)} s A1 clip, estimated ${est} paise, accounted in ${usageDir}/usage.jsonl (DATA_DIR)`);
    let audio: Uint8Array | null = null;
    try {
      audio = readFileSync(path.join(path.resolve(config.samplesDir), LIVE_CLIP.file));
    } catch {
      add('FAIL', 'sarvam probe', `clip ${LIVE_CLIP.file} not found in ${config.samplesDir}`);
    }
    if (audio) {
      const m = loadSpeechConfig().mechanic_stt;
      const r = await sarvamProbe({ apiKey: config.sarvamApiKey, dataDir: config.dataDir, dailyCapPaise: config.spendCapDailyPaise, totalCapPaise: config.spendCapTotalPaise, audio, mime: LIVE_CLIP.mime, durationMs: LIVE_CLIP.duration_ms, opts: { model: m.model, mode: m.mode, language_code: m.language_code === 'auto' ? null : m.language_code } });
      add(r.level, 'sarvam probe', r.detail);
    }
  }
}

const fails = rows.filter((r) => r.level === 'FAIL').length;
const warns = rows.filter((r) => r.level === 'WARN').length;
console.log(`\n${fails ? 'NOT READY' : 'READY'} for ${config.mode} mode: ${rows.length - fails - warns} pass, ${warns} warn, ${fails} fail.`);
process.exit(fails ? 1 : 0);
