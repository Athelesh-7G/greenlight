// B6 provenance UI. Every provider-derived block says where it came from ("Recorded from Sarvam · Mayura v1" or
// "Live · Mayura v1"), with expandable details; everything Greenlight computes says "Computed by Greenlight".
// Recorded results never show a historical latency as if it belonged to this request.
import { FOOTER_CREDIT } from '../../../config/branding.ts';
import { useState, type ReactNode } from 'react';
import type { ProvenanceView } from '../../../server/view-types.ts';
import { audioLabel, COMPUTED_LABEL, EXACT_MATCH_NOTE, RECORDED_NOTE } from '../../../src/render/provenance-label.ts';
import { speakWithBrowser, useBrowserHindiVoice } from '../lib/sample.ts';
import { Icon } from './Icon.tsx';
import { useInfoPopover } from './popover.tsx';
import { Tx } from './tx.tsx';

/** B9: provenance is one tap away (an ⓘ), not a repeated chip in the flow. The details are unchanged: label, model,
 * capture date, scenario/step, selection, and "recorded result, not a live request". */
export function ProvChip({ p, extra, note, details }: { p: ProvenanceView | null | undefined; extra?: ReactNode; note?: string; details?: ReactNode }) {
  const pop = useInfoPopover();
  if (!p) return null;
  return (
    <span className="prov" data-prov={p.source} data-match={p.match_label ? 'exact-text-match' : undefined} data-prov-label={p.label}>
      <details className="prov-details infotip" ref={pop.ref} onToggle={pop.onToggle}>
        <summary className={`prov-i chip-prov-${p.source}`} aria-label={`Where this comes from: ${p.label}`} title={p.label}>
          <Icon name="info" size={16} />
        </summary>
        {pop.renderBody(
          <dl className="infotip-body">
            <dt>Source</dt>
            <dd>{p.label}</dd>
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
                {p.match_label && <dd>{p.match_label}</dd>}
                {p.voice_label && <dd>{p.voice_label}</dd>}
                <dd className="prov-note">{p.match_label ? EXACT_MATCH_NOTE : RECORDED_NOTE}</dd>
              </>
            ) : (
              <dd className="prov-note">A request made now to Sarvam.</dd>
            )}
            {note && <dd className="prov-note" data-prov-caveat>{note}</dd>}
            {/* Batch E (E3): extra rows for this block (the Live reason's Tamil check); none in the Guided demo */}
            {details}
          </dl>,
          'prov',
        )}
      </details>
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
  const pop = useInfoPopover();
  return (
    <span className="prov" data-prov={sample ? 'recorded' : 'live'} data-prov-label={audioLabel(sample)}>
      <details className="infotip" ref={pop.ref} onToggle={pop.onToggle}>
        <summary className="prov-i" aria-label={`Where this voice comes from: ${audioLabel(sample)}`} title={audioLabel(sample)}>
          <Icon name="info" size={16} />
        </summary>
        {pop.renderBody(<div className="infotip-body">{audioLabel(sample)}</div>)}
      </details>
    </span>
  );
}

/** Sample mode without the recorded Bulbul file (licensing; docs/ASSETS.md): the text, a note, and an optional
 * clearly labelled on-device browser voice when the device has a Hindi voice (hidden otherwise). */
export function SampleAudioNote({ text, lang = 'hi' }: { text: string; lang?: string }) {
  const voice = useBrowserHindiVoice();
  return (
    <div className="sample-audio" data-sample-audio="absent">
      {/* B9 (A9): no audio file in this copy, so no play control; the explanation lives in "How the demo works". */}
      {voice && lang === 'hi' && (
        <button type="button" className="ghost small" data-action="browser-voice" onClick={() => speakWithBrowser(text, voice)}>
          <Icon name="volume" size={16} />
          <Tx p={{ en: "Hear it in this device's voice (not Sarvam)", hi: 'इस डिवाइस की आवाज़ में सुनिए (Sarvam नहीं)' }} inline />
        </button>
      )}
    </div>
  );
}

/** B9: the optional device voice for a customer line (A2: only a LOCAL Hindi voice; otherwise nothing). */
export function DeviceVoice({ text }: { text: string }) {
  const voice = useBrowserHindiVoice();
  if (!voice) return null;
  return (
    <button type="button" className="ghost small" data-action="browser-voice" onClick={() => speakWithBrowser(text, voice)}>
      <Icon name="volume" size={16} />
      <Tx p={{ en: "Hear it in this device's voice (not Sarvam)", hi: 'इस डिवाइस की आवाज़ में सुनिए (Sarvam नहीं)' }} inline />
    </button>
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

/** B9: optional and collapsed; the demo itself needs no keys. */
export function RunItLive() {
  return (
    <details className="run-live run-live-disclosure" data-panel="run-live">
      <summary>Use your own voice with live speech (optional)</summary>
      <p>The demo needs no keys, no .env and no passcode. To speak into Greenlight yourself, run it with your own Sarvam key:</p>
      <ol>
        <li>
          Copy <code>.env.example</code> to <code>.env</code>; put in your own Sarvam API key and a garage passcode you choose.
        </li>
        <li>
          <code>docker compose up --build</code>
        </li>
        <li>
          Open <code>http://localhost:3000/garage</code>. A phone microphone needs HTTPS (see the README).
        </li>
      </ol>
    </details>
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
            <Icon name="laptop" size={16} /> What you're seeing
          </h3>
          <p>The real Greenlight apps, side by side on one case: Selvam's garage workspace and Deepak's phone. The guided demo uses recorded AI responses; Greenlight's consent and decision logic runs live.</p>
          <h3>
            <Icon name="cpu" size={16} /> What runs live
          </h3>
          <ul>
            <li>Transcript review and finding extraction (unknown parts wait under "Needs attention")</li>
            <li>Rate-card prices, budget options and totals (integer paise)</li>
            <li>Selection, versions, re-confirmation after a price change</li>
            <li>The confirm tap: the only thing that approves work</li>
            <li>The meaning check on each translation</li>
            <li>The hash-chained record, the receipt and /verify</li>
          </ul>
        </div>
        <div>
          <h3>
            <Icon name="history" size={16} /> Recorded speech
          </h3>
          <ul>
            <li>Selvam's voice notes are the maintainer's own voice, committed to the repository.</li>
            <li>Deepak's lines are synthetic speech, never a real customer recording. Their audio is not bundled in this copy, so they appear as text. Where a line was chosen from several recorded attempts, its ⓘ says so.</li>
            <li>Hindi voice for the reasons, answers and read-back plays in Live mode and in the demo video.</li>
            <li>"Hear it in this device's voice" appears only when this device reports a local Hindi voice; it is the device's own voice, not Sarvam.</li>
            <li>Results are replayed by exact match only. New text or a new recording needs a key.</li>
          </ul>
          <h3>
            <Icon name="info" size={16} /> Technical details
          </h3>
          <ul>
            <li>Speech to text: Sarvam Saaras v4. Translation and Tamil read-back: Sarvam Mayura v1. Hindi voice: Sarvam Bulbul v4 Flash.</li>
            <li>Every recorded result's ⓘ shows the model, capture date and scenario step.</li>
            <li>The keyless demo makes no outbound network requests.</li>
            <li data-credit="wispr">{FOOTER_CREDIT} Greenlight was engineered by voice: the maintainer dictated its decisions, specifications, build instructions and reviews with Wispr Flow, and tests and audits verified the result.</li>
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
