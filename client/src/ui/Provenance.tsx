// B6 provenance UI. Every provider-derived block says where it came from ("Recorded from Sarvam · Mayura v1" or
// "Live · Mayura v1"), with expandable details; everything Greenlight computes says "Computed by Greenlight".
// Recorded results never show a historical latency as if it belonged to this request.
import { useState, type ReactNode } from 'react';
import type { ProvenanceView } from '../../../server/view-types.ts';
import { audioLabel, COMPUTED_LABEL, EXACT_MATCH_NOTE, RECORDED_NOTE } from '../../../src/render/provenance-label.ts';
import { speakWithBrowser, useBrowserHindiVoice } from '../lib/sample.ts';
import { Icon } from './Icon.tsx';
import { Tx } from './tx.tsx';

export function ProvChip({ p, extra }: { p: ProvenanceView | null | undefined; extra?: ReactNode }) {
  if (!p) return null;
  return (
    <span className="prov" data-prov={p.source} data-match={p.match_label ? 'exact-text-match' : undefined}>
      <details className="prov-details">
        <summary className={`chip chip-prov chip-prov-${p.source}`}>
          <Icon name={p.source === 'recorded' ? 'history' : 'bolt'} size={14} />
          <span>{p.label}</span>
        </summary>
        <dl>
          <dt>Model</dt>
          <dd>
            {p.model}
            {p.mode ? ` · ${p.mode}` : ''}
          </dd>
          {p.source === 'recorded' ? (
            <>
              <dt>Captured</dt>
              <dd>{p.captured_at ? new Date(p.captured_at).toLocaleString() : 'unknown'}</dd>
              <dt>Scenario / step</dt>
              <dd>
                {p.scenario_id ?? '-'} / {p.step_id ?? '-'}
              </dd>
              {p.takes && (
                <>
                  <dt>Selection</dt>
                  <dd data-prov-takes={p.takes}>Selected from {p.takes} recorded {p.stage === 'stt' ? 'transcription attempts' : p.stage === 'translation' ? 'translation candidates' : 'takes'}</dd>
                </>
              )}
              <dd className="prov-note">{p.match_label ? EXACT_MATCH_NOTE : RECORDED_NOTE}</dd>
            </>
          ) : (
            <dd className="prov-note">A request made now to Sarvam.</dd>
          )}
        </dl>
      </details>
      {p.match_label && <span className="chip chip-prov-match">{p.match_label}</span>}
      {p.voice_label && <span className="chip chip-prov-voice">{p.voice_label}</span>}
      {extra}
    </span>
  );
}

export function ComputedChip() {
  return (
    <span className="chip chip-computed" data-prov="computed">
      <Icon name="cpu" size={14} />
      <Tx p={{ en: COMPUTED_LABEL, hi: 'Greenlight ने गणना की', ta: 'Greenlight கணக்கிட்டது' }} inline />
    </span>
  );
}

export function AudioChip({ sample }: { sample: boolean }) {
  return (
    <span className={`chip chip-prov chip-prov-${sample ? 'recorded' : 'live'}`} data-prov={sample ? 'recorded' : 'live'}>
      <Icon name={sample ? 'history' : 'bolt'} size={14} />
      <span>{audioLabel(sample)}</span>
    </span>
  );
}

/** Sample mode without the recorded Bulbul file (licensing; docs/ASSETS.md): the text, a note, and an optional
 * clearly labelled on-device browser voice when the device has a Hindi voice (hidden otherwise). */
export function SampleAudioNote({ text, lang = 'hi' }: { text: string; lang?: string }) {
  const voice = useBrowserHindiVoice();
  return (
    <div className="sample-audio" data-sample-audio="absent">
      <p className="hint">
        <Icon name="info" size={16} /> <Tx p={{ en: 'Hindi voice from Sarvam plays in Live mode and in the demo video.', hi: 'Sarvam की हिंदी आवाज़ लाइव मोड और डेमो वीडियो में सुनाई देती है।' }} inline />
      </p>
      {voice && lang === 'hi' && (
        <button type="button" className="ghost small" data-action="browser-voice" onClick={() => speakWithBrowser(text, voice)}>
          <Icon name="volume" size={16} />
          <Tx p={{ en: "Hear it in this device's voice (not Sarvam)", hi: 'इस डिवाइस की आवाज़ में सुनिए (Sarvam नहीं)' }} inline />
        </button>
      )}
    </div>
  );
}

export function SampleBanner({ onWhatsReal }: { onWhatsReal?: () => void }) {
  return (
    <p className="sample-banner" role="note" data-banner="sample">
      <Icon name="history" size={16} />
      <span>
        <strong>Guided demo.</strong> Recorded AI responses. Greenlight's consent and decision logic runs live.
      </span>
      {onWhatsReal && (
        <button type="button" className="link-inline" onClick={onWhatsReal} data-action="whats-real">
          How the demo works
        </button>
      )}
    </p>
  );
}

export function RunItLive() {
  return (
    <div className="run-live">
      <h3>Run it live</h3>
      <ol>
        <li>
          <code>cp .env.example .env</code>, then set <code>SARVAM_API_KEY</code> and a <code>GARAGE_PASSCODE</code>.
        </li>
        <li>
          <code>docker compose up --build</code>
        </li>
        <li>
          Open <code>http://localhost:3000/garage</code>, record a finding, and open the customer link it prints (HTTPS needed for a phone microphone; see the README).
        </li>
      </ol>
    </div>
  );
}

export function WhatsReal({ onClose }: { onClose?: () => void }) {
  return (
    <section className="card whats-real" aria-labelledby="whats-real-title" data-panel="whats-real">
      <div className="step-head">
        <h2 id="whats-real-title">How the demo works</h2>
        {onClose && (
          <button type="button" className="ghost small" onClick={onClose} aria-label="Close">
            <Icon name="x" size={18} />
          </button>
        )}
      </div>
      <div className="two-col">
        <div>
          <h3>
            <Icon name="history" size={16} /> Recorded speech (real Sarvam outputs, captured once)
          </h3>
          <ul>
            <li>Speech-to-text of each clip (Saaras v4)</li>
            <li>Translations and Tamil back-translations (Mayura v1)</li>
            <li>Hindi voice (Bulbul v4 Flash), only where its file is present; not in the public repository</li>
            <li>Selvam's clips are the maintainer's own voice. Deepak's lines are synthetic speech, never a real customer recording; where a line was chosen from several recorded attempts, it says so.</li>
            <li>"Hear it in this device's voice" appears only when this device reports a local Hindi voice. It is the device's own voice, not Sarvam.</li>
          </ul>
          <p className="hint">Replayed by exact match only. New text or your own recording needs a Sarvam key.</p>
        </div>
        <div>
          <h3>
            <Icon name="cpu" size={16} /> What runs live
          </h3>
          <ul>
            <li>Transcript correction and repair extraction (Needs attention for unknown phrases)</li>
            <li>Rate-card prices, budget options and totals (integer paise)</li>
            <li>Selection, versions, re-confirmation after a price change</li>
            <li>The confirm tap: the only thing that authorises work</li>
            <li>Meaning check on each translation</li>
            <li>Hash-chained record, Decision Receipt and /verify</li>
          </ul>
        </div>
      </div>
      <RunItLive />
    </section>
  );
}

export function useToggle(initial = false): [boolean, () => void] {
  const [v, setV] = useState(initial);
  return [v, () => setV((x) => !x)];
}
