// Service container: one CaseStore (single writer per case), sessions, tokens, spend guard, audio and SSE hub.
// Every state change goes through exec() -> CaseStore.execute(); a successful append is then published.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Command } from '../src/engine/commands.ts';
import type { RateCard } from '../src/engine/rate-card.ts';
import { CaseStore, type ExecuteResult } from '../src/ledger/case-store.ts';
import { loadRateCardFile } from '../src/ledger/rate-card-file.ts';
import { sarvamStt, type SttProvider } from '../src/speech/stt.ts';
import { sarvamTranslate, type TranslateProvider } from '../src/speech/translate.ts';
import { sarvamTts, type TtsProvider } from '../src/speech/tts.ts';
import { parseVoices, type Voices } from '../src/speech/voices.ts';
import { ReadbackAudio } from './audio.ts';
import type { Config } from './config.ts';
import { SessionStore } from './sessions.ts';
import { loadSpeechConfig, SpeechService, type SpeechConfig } from './speech.ts';
import { SpendGuard } from './spend.ts';
import { SseHub } from './sse.ts';
import { TokenStore } from './tokens.ts';
import type { CustomerView, MechanicView } from './view-types.ts';
import { customerView, mechanicView } from './views.ts';

export interface ServiceOverrides {
  readonly ttsProvider?: TtsProvider | null;
  readonly sttProvider?: SttProvider | null;
  readonly translateProvider?: TranslateProvider | null;
  readonly speechConfig?: SpeechConfig;
  readonly log?: (line: string) => void;
  readonly now?: () => Date;
}

export interface Services {
  readonly config: Config;
  readonly now: () => Date;
  readonly log: (line: string) => void;
  readonly rateCard: RateCard;
  readonly voices: Voices;
  readonly store: CaseStore;
  readonly sessions: SessionStore;
  readonly tokens: TokenStore;
  readonly spend: SpendGuard;
  readonly audio: ReadbackAudio;
  readonly speech: SpeechService;
  readonly hub: SseHub;
  /** Results of delete-case commands, so a repeated command_id is idempotent (in memory). */
  readonly deletedCommands: Map<string, string>;
  exec(caseId: string, command: Command): Promise<ExecuteResult>;
  customerViewFor(caseId: string): CustomerView | null;
  mechanicViewFor(caseId: string): MechanicView | null;
  deleteCase(caseId: string): Promise<boolean>;
  runRetention(): Promise<string[]>;
  startTimers(): void;
  stop(): void;
}

export const newId = (): string => randomBytes(9).toString('base64url');

export async function createServices(config: Config, overrides: ServiceOverrides = {}): Promise<Services> {
  const now = overrides.now ?? (() => new Date());
  const log = overrides.log ?? ((line: string) => console.log(line));
  const rateCard = loadRateCardFile(path.resolve('config/rate-card.json'));
  const voices = parseVoices(JSON.parse(readFileSync(path.resolve('config/voices.json'), 'utf8')));
  const dataDir = path.resolve(config.dataDir);
  const store = new CaseStore({ dir: path.join(dataDir, 'cases'), deps: { rateCard, now: () => now().toISOString(), newId } });
  const reports = await store.boot();
  for (const r of reports) if (r.integrity === 'BROKEN') log(`case ${r.case_id} is read-only: ${r.reason ?? 'failed verification'}`);
  const sessions = await SessionStore.open(path.join(dataDir, 'sessions.json'), now);
  const tokens = await TokenStore.open(path.join(dataDir, 'tokens.json'), now);
  const spend = new SpendGuard({ file: path.join(dataDir, 'usage.jsonl'), now, dailyCapPaise: config.spendCapDailyPaise, totalCapPaise: config.spendCapTotalPaise });
  await spend.load();
  const provider = config.sarvamApiKey ? (overrides.ttsProvider === undefined ? sarvamTts(config.sarvamApiKey) : overrides.ttsProvider) : null;
  const audio = new ReadbackAudio({ provider, voices, spend, now: () => now().getTime() });
  const key = config.sarvamApiKey;
  const pick = <T>(override: T | null | undefined, make: () => T): T | null => (key ? (override === undefined ? make() : override) : null);
  const speech = new SpeechService({
    stt: pick(overrides.sttProvider, () => sarvamStt(key)),
    translate: pick(overrides.translateProvider, () => sarvamTranslate(key)),
    spend,
    config: overrides.speechConfig ?? loadSpeechConfig(),
    rateCard,
    now: () => now().getTime(),
    log,
  });
  const hub = new SseHub();
  const timers: NodeJS.Timeout[] = [];

  const view = (caseId: string) => store.get(caseId);

  const services: Services = {
    config,
    now,
    log,
    rateCard,
    voices,
    store,
    sessions,
    tokens,
    spend,
    audio,
    speech,
    hub,
    deletedCommands: new Map(),

    async exec(caseId, command) {
      const r = await store.execute(caseId, command);
      if (r.ok && !r.duplicate) hub.publish(caseId);
      return r;
    },

    customerViewFor(caseId) {
      const v = view(caseId);
      if (!v || v.state.case_id === null) return null;
      return customerView(v.state, { rateCard, speech: audio.status(v.state.customer_language), integrity: v.integrity });
    },

    mechanicViewFor(caseId) {
      const v = view(caseId);
      if (!v || v.state.case_id === null) return null;
      return mechanicView(v.state, { caseId, lines: v.lines, rateCard, speech: audio.status(v.state.customer_language), integrity: v.integrity, integrityReason: v.reason, spend: spend.totals(), reasonCheck: (itemId, hindi) => speech.reasonCheck(caseId, itemId, hindi) });
    },

    async deleteCase(caseId) {
      const existed = await store.remove(caseId);
      await tokens.removeCase(caseId);
      await sessions.revokeWhere((s) => s.case_id === caseId);
      audio.dropCase(caseId);
      speech.dropCase(caseId);
      hub.endWhere((s) => s.caseId === caseId, 'deleted');
      return existed;
    },

    async runRetention() {
      const cutoff = now().getTime() - config.retentionDays * 86_400_000;
      const removed: string[] = [];
      for (const caseId of store.caseIds()) {
        const v = store.get(caseId);
        const opened = v?.state.opened_at ?? v?.lines[0]?.event.at ?? null;
        if (opened && new Date(opened).getTime() < cutoff) {
          await services.deleteCase(caseId);
          removed.push(caseId);
        }
      }
      if (removed.length > 0) log(`retention: deleted ${removed.length} case(s) older than ${config.retentionDays} days`);
      return removed;
    },

    startTimers() {
      void services.runRetention();
      const t = setInterval(() => void services.runRetention(), 3_600_000);
      t.unref();
      timers.push(t);
    },

    stop() {
      for (const t of timers) clearInterval(t);
      hub.closeAll();
    },
  };
  return services;
}
