// B7 brand sheet for /design: the chosen mark, lockups, one-colour and dark versions, small sizes, and the four
// concepts that were explored (docs/brand/CONCEPTS.md). All served from this app (no remote asset).
import { Mark, Wordmark } from './Wordmark.tsx';

const CONCEPTS = [
  { file: 'a-waveform-tick.svg', name: 'A · Heard, then agreed (chosen)' },
  { file: 'b-speech-check.svg', name: 'B · Speech form with a go-ahead' },
  { file: 'c-two-languages.svg', name: 'C · Two languages meet' },
  { file: 'd-lamp-wave.svg', name: 'D · A calm lamp with a waveform' },
];

export function BrandSheet() {
  return (
    <section className="brand-sheet" aria-labelledby="brand-title" data-sheet="brand">
      <h2 id="brand-title">Identity</h2>
      <div className="brand-grid">
        {(['light', 'dark'] as const).map((t) => (
          <div key={t} data-theme={t} className="brand-tile">
            <Wordmark size={30} />
            <Wordmark size={22} stacked />
            <div className="brand-sizes">
              <Mark size={64} title="Greenlight mark" />
              <Mark size={32} />
              <Mark size={16} />
              <Mark size={32} mono />
              <Mark size={16} mono />
            </div>
          </div>
        ))}
        <div className="brand-tile brand-icons">
          <img src="/brand/icon-192.png" width="96" height="96" alt="App icon" />
          <img src="/brand/favicon-32.png" width="32" height="32" alt="Favicon, 32 px" />
          <img src="/brand/favicon-32.png" width="16" height="16" alt="Favicon at 16 px" />
          <img src="/brand/og-image.png" width="300" height="158" alt="Open Graph image" />
        </div>
      </div>
      <h3>Concepts explored</h3>
      <ul className="brand-concepts">
        {CONCEPTS.map((c) => (
          <li key={c.file}>
            <img src={`/brand/concepts/${c.file}`} width="72" height="72" alt="" />
            <span>{c.name}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
