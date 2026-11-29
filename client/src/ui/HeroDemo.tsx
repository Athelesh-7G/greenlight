// B7 hero vignette: the product in five beats, drawn with the real visual language (no video, no network):
//   1 Selvam explains in Tamil · 2 Deepak reads it in Hindi with the English line · 3 Deepak selects the repair ·
//   4 the exact amount is confirmed with the green tap · 5 the record is sealed.
// A gentle CSS loop (15 s); under prefers-reduced-motion it rests on the complete final frame. Values are the
// sample S1 brake line from the illustrative rate card.
import { Mark } from './Wordmark.tsx';

const BEATS = ['Selvam explains in Tamil', 'Deepak reads it in Hindi', 'He selects the repair', 'One tap confirms ₹450', 'The record is sealed'];

export function HeroDemo() {
  return (
    <figure className="hero-demo" aria-label="Product demonstration: a mechanic explains a brake repair in Tamil; the customer reads it in Hindi with English beneath, selects it, confirms ₹450 with one tap, and the record is sealed.">
      <div className="hd-stage" aria-hidden="true">
        <div className="hd-garage hd-b1">
          <span className="hd-who">
            <span className="hd-avatar">S</span> Selvam · Tamil
          </span>
          <p lang="ta">பிரேக் பேட் தேஞ்சிருக்கு, உடனே மாத்தணும்.</p>
          <span className="hd-wave">
            {Array.from({ length: 14 }, (_, i) => (
              <i key={i} style={{ animationDelay: `${(i % 7) * 90}ms` }} />
            ))}
          </span>
        </div>
        <div className="hd-phone">
          <div className="hd-phone-bar">
            <Mark size={14} /> Deepak
          </div>
          <div className="hd-card hd-b2">
            <span className="hd-chip">Machine-translated</span>
            <p lang="hi" className="hd-hi">
              ब्रेक पैड घिस गया है, अभी बदलना ज़रूरी है।
            </p>
            <p lang="en" className="hd-en">
              The brake pad is worn; it needs changing now.
            </p>
          </div>
          <div className="hd-item hd-b3">
            <span className="hd-check">
              <svg viewBox="0 0 16 16" width="14" height="14">
                <path d="M3.5 8.5l3 3 6-7" />
              </svg>
            </span>
            <span>
              <span lang="hi">ब्रेक पैड सेट</span>
              <span className="hd-en"> · Brake pad set</span>
            </span>
            <strong>₹450</strong>
          </div>
          <div className="hd-confirm hd-b4">
            <span lang="hi">पक्का करें ₹450</span>
            <span className="hd-confirm-en">Confirm ₹450</span>
          </div>
          <div className="hd-sealed hd-b5">
            <svg viewBox="0 0 40 40" width="26" height="26">
              <circle cx="20" cy="20" r="16" className="ring" />
              <path d="M13 20.5l4.5 4.5L27 15.5" />
            </svg>
            <span>
              <strong>Record sealed</strong>
              <span className="hd-code">Decision Receipt · tamper-evident</span>
            </span>
          </div>
        </div>
      </div>
      <ol className="hd-beats" aria-hidden="true">
        {BEATS.map((b, i) => (
          <li key={b} className={`hd-beat hd-beat-${i + 1}`}>
            <span>{i + 1}</span>
            {b}
          </li>
        ))}
      </ol>
    </figure>
  );
}
