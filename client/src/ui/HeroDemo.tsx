// B8 hero: the product as two real-looking application surfaces with the flow between them (CSS/SVG only, no
// network, no video). Five beats on a 15 s loop:
//   1 Selvam speaks Tamil (recording, transcript, finding cards) · 2 Deepak receives Hindi with an English companion
//   · 3 Deepak chooses · 4 the exact selection is confirmed by his tap · 5 the record is sealed.
// Under prefers-reduced-motion it rests on the complete final frame. Values are scenario S1's illustrative rate card.
// Two compositions were explored (docs/screens/b8-hero-options-*.png): 'flow' (workspace beside phone, joined by
// the language bridge) was chosen; 'overlap' (phone in front of the laptop) stays in /design for comparison.
import { Mark } from './Wordmark.tsx';

const BEATS = ['Selvam speaks Tamil', 'Deepak receives Hindi, with English', 'Deepak chooses', 'His tap confirms ₹570', 'The record is sealed'];

function Laptop() {
  return (
    <div className="h2-laptop">
      <div className="h2-bar">
        <span />
        <span />
        <span />
        <em>Selvam · garage workspace</em>
      </div>
      <div className="h2-screen">
        <div className="h2-rec hd-b1">
          <span className="h2-mic" />
          <span className="hd-wave h2-wave">
            {Array.from({ length: 18 }, (_, i) => (
              <i key={i} style={{ animationDelay: `${(i % 6) * 110}ms` }} />
            ))}
          </span>
          <span className="h2-time">0:08</span>
          <span className="h2-tag">
            <span lang="ta">தமிழ்</span> · Tamil
          </span>
        </div>
        <p className="h2-ta hd-b1" lang="ta">
          பிரேக் பேட் தேஞ்சிருக்கு, உடனே மாத்தணும். செயின் லூஸா இருக்கு. ஹாரன் அப்புறம் பார்க்கலாம்.
        </p>
        <ul className="h2-findings hd-b1">
          <li>
            <span className="h2-name">
              <span lang="ta">பிரேக் பேட் செட்</span>
              <em>Brake pad set</em>
            </span>
            <span className="h2-urg h2-urg-now">Fix now</span>
            <strong>₹450</strong>
          </li>
          <li>
            <span className="h2-name">
              <span lang="ta">செயின் செட்</span>
              <em>Chain set</em>
            </span>
            <span className="h2-urg">Not stated</span>
            <strong>₹120</strong>
          </li>
          <li>
            <span className="h2-name">
              <span lang="ta">ஹாரன்</span>
              <em>Horn</em>
            </span>
            <span className="h2-urg h2-urg-wait">Can wait</span>
            <strong>₹250</strong>
          </li>
        </ul>
        <div className="h2-sent hd-b2">
          <span>Sent to Deepak · reasons translated, prices from the rate card</span>
        </div>
        <div className="h2-ledger hd-b5">
          <span className="h2-tick" />
          <span>
            <strong>Deepak confirmed ₹570</strong> · Brake pad set, Chain set · Horn later
          </span>
        </div>
      </div>
    </div>
  );
}

function Phone() {
  return (
    <div className="h2-phone">
      <div className="h2-notch" />
      <div className="h2-phone-bar">
        <Mark size={14} /> <span lang="hi">दीपक</span> · Deepak
      </div>
      <div className="h2-card hd-b2">
        <span className="h2-card-top">
          <span className="h2-chip">Machine-translated · Selvam's words</span>
          <span className="h2-speaker" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="16" height="16">
              <path d="M3 8h3l4-3v10l-4-3H3z" />
            </svg>
            <span className="hd-wave h2-wave-s">
              {Array.from({ length: 5 }, (_, i) => (
                <i key={i} style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </span>
          </span>
        </span>
        <p lang="hi" className="h2-hi">
          ब्रेक पैड घिस गया है, अभी बदलना ज़रूरी है।
        </p>
        <p lang="en" className="h2-en">
          The brake pad is worn; it needs changing now.
        </p>
      </div>
      <div className="h2-pick hd-b3">
        <div className="h2-row">
          <span className="h2-box hd-check">
            <svg viewBox="0 0 16 16" width="12" height="12">
              <path d="M3.5 8.5l3 3 6-7" />
            </svg>
          </span>
          <span>
            <span lang="hi">ब्रेक पैड सेट</span> <em>Brake pad set</em>
          </span>
          <strong>₹450</strong>
        </div>
        <div className="h2-row">
          <span className="h2-box hd-check">
            <svg viewBox="0 0 16 16" width="12" height="12">
              <path d="M3.5 8.5l3 3 6-7" />
            </svg>
          </span>
          <span>
            <span lang="hi">चेन सेट</span> <em>Chain set</em>
          </span>
          <strong>₹120</strong>
        </div>
        <div className="h2-row h2-later">
          <span className="h2-box h2-box-later" />
          <span>
            <span lang="hi">हॉर्न</span> <em>Horn · later</em>
          </span>
          <strong>₹250</strong>
        </div>
      </div>
      <div className="h2-confirm hd-confirm">
        <span lang="hi">पक्का करें ₹570</span>
        <span className="h2-confirm-en">Confirm ₹570</span>
      </div>
      <div className="h2-sealed hd-b5">
        <svg viewBox="0 0 40 40" width="24" height="24" aria-hidden="true">
          <circle cx="20" cy="20" r="16" className="ring" />
          <path d="M13 20.5l4.5 4.5L27 15.5" />
        </svg>
        <span>
          <strong>Record sealed</strong>
          <span>Decision Receipt · tamper-evident</span>
        </span>
      </div>
    </div>
  );
}

export function HeroDemo({ variant = 'flow' }: { variant?: 'flow' | 'overlap' }) {
  return (
    <figure
      className={`hero-demo h2 h2-${variant}`}
      aria-label="Product demonstration: Selvam records his findings in Tamil and decides each one; Deepak reads Selvam's reasons in Hindi with English beneath, selects the brake pad and chain, and confirms ₹570 with his own tap; the record is sealed."
    >
      <div className="h2-stage" aria-hidden="true">
        <Laptop />
        {variant === 'flow' && (
          <div className="h2-bridge">
            <span className="h2-bridge-label hd-b2">
              <span lang="ta">தமிழ்</span> → <span lang="hi">हिंदी</span>
            </span>
            <svg viewBox="0 0 60 120" className="h2-arrows" preserveAspectRatio="none">
              <path className="h2-arrow-out" d="M2 40 C 30 40, 30 40, 56 40" />
              <path className="h2-arrow-in" d="M58 80 C 30 80, 30 80, 4 80" />
            </svg>
            <span className="h2-bridge-label hd-b4">₹570 confirmed ←</span>
          </div>
        )}
        <Phone />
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
