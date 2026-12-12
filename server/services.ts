// Service container: one CaseStore (single writer per case), sessions, tokens, spend guard, audio and SSE hub.
// Every state change goes through exec() -> CaseStore.execute(); a successful append is then published.
import { MechanicLanguageStore } from './mechanic-language.ts';
import type { MechLang } from '../src/understand/mechanic-language.ts';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Command } from '../src/engine/commands.ts';
import type { RateCard } from '../src/engine/rate-card.ts';
import { CaseStore, type ExecuteResult } from '../src/ledger/case-store.ts';
import { cardSelector, loadDomainCard } from '../src/ledger/rate-card-file.ts';
import { domainOfCase, type DomainCard } from '../src/understand/domain-pack.ts';
import { loadLibrary, recordedStt, recordedTranslate, recordedTts, translateKey, type RecordedLibrary } from '../src/speech/recorded.ts';
import { stripVocative } from '../src/understand/translation.ts';
import { sarvamStt, type SttProvider } from '../src/speech/stt.ts';
import { sarvamTranslate, type TranslateProvider } from '../src/speech/translate.ts';
import { sarvamTranslateSecond, type SecondTranslator } from '../src/speech/translate-second.ts';
import { sarvamTranslateTelugu, type TeluguTranslator } from '../src/speech/translate-telugu.ts';
import { teluguReviewState } from '../src/render/telugu.ts';
import { sarvamTts, type TtsProvider } from '../src/speech/tts.ts';
import { parseVoices, type Voices } from '../src/speech/voices.ts';
import { CommandRegistry } from './command-registry.ts';
import { ReadbackAudio } from './audio.ts';
import { teluguOffer, type Config } from './config.ts';
import { isSampleCaseId, loadScenarios, scenarioIdOf, type Scenario } from './sample.ts';
import { SessionStore } from './sessions.ts';
import { loadSpeechConfig, SpeechService, type SpeechConfig } from './speech.ts';
import { HeadSigner, loadSigningKey } from './signing.ts';
import { SpendGuard } from './spend.ts';
import { SseHub } from './sse.ts';
import { GlossService } from './gloss.ts';
import { provenanceView } from '../src/render/provenance-label.ts';
import type { GlossView } from './view-types.ts';
import { TokenStore } from './tokens.ts';
import type { CustomerView, MechanicView } from './view-types.ts';
import { customerView, mechanicView } from './views.ts';

export interface ServiceOverrides {
  readonly ttsProvider?: TtsProvider | null;
  readonly sttProvider?: SttProvider | null;
  readonly translateProvider?: TranslateProvider | null;
  /** Anchor cross-check second translator (used only when GL_SECOND_TRANSLATOR=1 and Live has a key). */
  readonly secondTranslator?: SecondTranslator | null;
  /** Lane T: the Telugu translator (Sarvam-Translate; used only when GL_TELUGU=1 and Live has a key). */
  readonly teluguTranslator?: TeluguTranslator | null;
  readonly speechConfig?: SpeechConfig;
  readonly log?: (line: string) => void;
  readonly now?: () => Date;
  /** B6: the recorded library for Sample mode (tests pass a fixture; default samples/recorded/manifest.json). */
  readonly library?: RecordedLibrary;
}

export interface Services {
  readonly config: Config;
  readonly now: () => Date;
  readonly log: (line: string) => void;
  /** The garage card (every case without the "ro-" prefix). */
  readonly rateCard: RateCard;
  /** DEC-230: the card of a case's domain, chosen by its ID prefix; throws DomainCardUnavailable (no fallback). */
  cardFor(caseId: string): DomainCard;
  readonly voices: Voices;
  readonly store: CaseStore;
  readonly sessions: SessionStore;
  readonly tokens: TokenStore;
  readonly spend: SpendGuard;
  /** Live speech/audio (Sarvam). In sample mode these have no providers. */
  readonly audio: ReadbackAudio;
  readonly speech: SpeechService;
  /** B6: recorded providers (Sample mode); null when sample is not enabled. */
  readonly library: RecordedLibrary | null;
  readonly scenarios: readonly Scenario[];
  readonly sampleSpeech: SpeechService | null;
  readonly sampleAudio: ReadbackAudio | null;
  /** A sample case replays recorded results; every case is one in sample mode, only "s-" cases in live mode. */
  isSampleCase(caseId: string): boolean;
  speechFor(caseId: string): SpeechService;
  audioFor(caseId: string): ReadbackAudio;
  readonly hub: SseHub;
  /** B7: English glosses (null when GL_GLOSS=off). */
  readonly gloss: GlossService | null;
  /** Results of delete-case commands, so a repeated command_id is idempotent (in memory). */
  readonly deletedCommands: Map<string, string>;
  /** DEC-320: signed heads sidecar (key null = signing disabled). */
  readonly signer: HeadSigner;
  /** DEC-304: transcripts of voice command clips, by commandId (in memory, 5 min, 200 entries). */
  readonly commands: CommandRegistry;
  /** DEC-386: each case's mechanic language, stored outside the engine (DATA_DIR/mechanic-language.json). */
  readonly mechanicLanguage: MechanicLanguageStore;
  /** DEC-386: the mechanic language of a case: the stored choice; Tamil for sample cases and cases without one. */
  mechLangOf(caseId: string): MechLang;
  exec(caseId: string, command: Command): Promise<ExecuteResult>;
  customerViewFor(caseId: string): CustomerView | null;
  mechanicViewFor(caseId: string): MechanicView | null;
  deleteCase(caseId: string): Promise<boolean>;
  runRetention(): Promise<string[]>;
  startTimers(): void;
  stop(): void;
}

export const newId = (): string => randomBytes(9).toString('base64url');

/** B6: a recorded Mayura English gloss of exactly this text (debug view only; never a live call). */
function glossFor(lib: RecordedLibrary, cfg: SpeechConfig, text: string, source: 'ta' | 'hi'): string | null {
  const sent = stripVocative(text).trim() || text.trim();
  return lib.translation(translateKey({ model: cfg.translate.model, mode: cfg.translate.mode, source: source === 'ta' ? 'ta-IN' : 'hi-IN', target: 'en-IN', text: sent }))?.output ?? null;
}

export async function createServices(config: Config, overrides: ServiceOverrides = {}): Promise<Services> {
  const now = overrides.now ?? (() => new Date());
  const log = overrides.log ?? ((line: string) => console.log(line));
  // DEC-230: the garage card loads at boot as before (a broken garage card stops the server, as it did); the RO card
  // loads on first use by an "ro-" case, and if it is broken only those cases fail, visibly.
  const configDir = path.resolve('config');
  const rateCard = loadDomainCard('garage', configDir);
  const cardFor = cardSelector((d) => (d === 'garage' ? rateCard : loadDomainCard(d, configDir)));
  const voices = parseVoices(JSON.parse(readFileSync(path.resolve('config/voices.json'), 'utf8')));
  const dataDir = path.resolve(config.dataDir);
  const store = new CaseStore({ dir: path.join(dataDir, 'cases'), depsFor: (caseId) => ({ rateCard: cardFor(caseId), now: () => now().toISOString(), newId }) });
  const reports = await store.boot();
  const signer = new HeadSigner(path.join(dataDir, 'heads'), await loadSigningKey(config.signingKeyFile, dataDir, log), now, log);
  for (const r of reports) if (r.integrity === 'BROKEN') log(`case ${r.case_id} is read-only: ${r.reason ?? 'failed verification'}`);
  const sessions = await SessionStore.open(path.join(dataDir, 'sessions.json'), now, { passcode: config.garagePasscode, log });
  const tokens = await TokenStore.open(path.join(dataDir, 'tokens.json'), now);
  const mechanicLanguage = await MechanicLanguageStore.open(path.join(dataDir, 'mechanic-language.json'));
  const spend = new SpendGuard({ file: path.join(dataDir, 'usage.jsonl'), now, dailyCapPaise: config.spendCapDailyPaise, totalCapPaise: config.spendCapTotalPaise });
  await spend.load();
  // B6: live providers exist only in live mode with a key; sample mode never builds a Sarvam client (no network).
  const key = config.mode === 'live' ? config.sarvamApiKey : '';
  const provider = key ? (overrides.ttsProvider === undefined ? sarvamTts(key) : overrides.ttsProvider) : null;
  // DEC-371: Telugu voice (listen and spoken questions) follows the same review gate as the Telugu offer (DEC-367).
  const teluguGate = () => teluguOffer(config, teluguReviewState().complete) !== 'off';
  const audio = new ReadbackAudio({ provider, voices, spend, now: () => now().getTime(), teluguVoice: teluguGate });
  const pick = <T>(override: T | null | undefined, make: () => T): T | null => (key ? (override === undefined ? make() : override) : null);
  const speechConfig = overrides.speechConfig ?? loadSpeechConfig();
  const speech = new SpeechService({
    stt: pick(overrides.sttProvider, () => sarvamStt(key)),
    translate: pick(overrides.translateProvider, () => sarvamTranslate(key)),
    // GL_SECOND_TRANSLATOR=1 (default off): Sarvam-Translate for the anchor cross-check; off = null = no second call.
    second: config.secondTranslator ? pick(overrides.secondTranslator, () => sarvamTranslateSecond(key)) : null,
    // Lane T (DEC-360): GL_TELUGU=1 with a Live key builds the Telugu path (Sarvam-Translate); otherwise no Telugu call.
    telugu: config.telugu ? pick(overrides.teluguTranslator, () => sarvamTranslateTelugu(key)) : null,
    teluguSpeech: teluguGate,
    spend,
    config: speechConfig,
    rateCard,
    cardFor,
    now: () => now().getTime(),
    log,
  });
  const samplesDir = path.resolve(config.samplesDir);
  const library = config.sampleEnabled
    ? (overrides.library ?? loadLibrary({ manifest: path.join(samplesDir, 'recorded', 'manifest.json'), audioDir: path.join(samplesDir, 'recorded-audio'), samplesDir, audioMode: config.sampleAudio }))
    : null;
  if (library) log(`sample mode: ${library.manifest.translate.length} recorded translations, ${library.manifest.stt.length} transcripts, ${library.manifest.tts.length} voice clips listed (audio ${config.sampleAudio === 'off' ? 'off' : 'played only if its file exists'})`);
  const sampleSpeech = library ? new SpeechService({ stt: recordedStt(library), translate: recordedTranslate(library), spend, config: speechConfig, rateCard, cardFor, now: () => now().getTime(), log }) : null;
  const sampleAudio = library ? new ReadbackAudio({ provider: recordedTts(library), voices, spend, now: () => now().getTime() }) : null;
  const isSampleCase = (caseId: string) => library !== null && (config.mode === 'sample' || isSampleCaseId(caseId));
  const speechFor = (caseId: string) => (isSampleCase(caseId) && sampleSpeech ? sampleSpeech : speech);
  const audioFor = (caseId: string) => (isSampleCase(caseId) && sampleAudio ? sampleAudio : audio);
  const hub = new SseHub();
  const gloss = config.glossEnabled ? new GlossService({ speechFor, publish: (id) => hub.publish(id), cardFor }) : null;
  const mechLangOf = (caseId: string): MechLang => (isSampleCase(caseId) ? 'ta' : mechanicLanguage.get(caseId));
  const glossViewFor = (caseId: string) => (text: string | null | undefined, source: 'ta' | 'hi'): GlossView | null => {
    const e = gloss?.peek(caseId, text, source);
    return e ? { status: e.status, text: e.text, provenance: e.provenance ? provenanceView(e.provenance) : null, message: e.message, hash: e.hash, check_ok: e.check_ok } : null;
  };
  const timers: NodeJS.Timeout[] = [];

  const view = (caseId: string) => store.get(caseId);

  const services: Services = {
    config,
    now,
    commands: new CommandRegistry(() => now().getTime()),
    log,
    rateCard,
    cardFor,
    voices,
    store,
    sessions,
    tokens,
    spend,
    audio,
    speech,
    library,
    scenarios: library ? loadScenarios(path.join(samplesDir, 'scenarios')) : [],
    sampleSpeech,
    sampleAudio,
    isSampleCase,
    speechFor,
    audioFor,
    hub,
    gloss,
    deletedCommands: new Map(),
    signer,
    mechanicLanguage,
    mechLangOf,

    async exec(caseId, command) {
      const r = await store.execute(caseId, command);
      if (r.ok && !r.duplicate) {
        hub.publish(caseId);
        // DEC-320: best effort, after the append; not awaited, so it never delays or fails the write.
        const head = r.lines.at(-1);
        if (head) void signer.record(caseId, head);
      }
      return r;
    },

    customerViewFor(caseId) {
      const v = view(caseId);
      if (!v || v.state.case_id === null) return null;
      const a = audioFor(caseId);
      // DEC-236: an RO case's customer view says so (domain: 'ro'), for the customer strings; garage views are unchanged.
      const cv = customerView(v.state, { rateCard: cardFor(caseId), speech: a.status(v.state.customer_language), integrity: v.integrity, lines: v.lines, glossFor: glossViewFor(caseId), sample: isSampleCase(caseId), scenarioId: scenarioIdOf(caseId), hasAudio: (text) => a.has(v.state.customer_language, text), mechLang: mechLangOf(caseId) });
      return domainOfCase(caseId) === 'ro' ? Object.assign(cv, { domain: 'ro' as const }) : cv;
    },

    mechanicViewFor(caseId) {
      const v = view(caseId);
      if (!v || v.state.case_id === null) return null;
      const a = audioFor(caseId);
      const sp = speechFor(caseId);
      return mechanicView(v.state, {
        caseId,
        lines: v.lines,
        rateCard: cardFor(caseId),
        speech: a.status(v.state.customer_language),
        integrity: v.integrity,
        integrityReason: v.reason,
        reasonCheck: (itemId, hindi) => sp.reasonCheck(caseId, itemId, hindi),
        sample: isSampleCase(caseId),
        hasAudio: (text) => a.has(v.state.customer_language, text),
        glossFor: glossViewFor(caseId),
        gloss: library && isSampleCase(caseId) ? (text, source) => glossFor(library, speechConfig, text, source) : undefined,
        retentionDays: config.retentionDays,
        linkTtlHours: config.linkTtlHours,
        mechLang: mechLangOf(caseId),
      });
    },

    async deleteCase(caseId) {
      const existed = await store.remove(caseId);
      await signer.remove(caseId);
      await tokens.removeCase(caseId);
      await mechanicLanguage.remove(caseId);
      await sessions.revokeWhere((s) => s.case_id === caseId);
      audio.dropCase(caseId);
      speech.dropCase(caseId);
      sampleAudio?.dropCase(caseId);
      sampleSpeech?.dropCase(caseId);
      gloss?.dropCase(caseId);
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
