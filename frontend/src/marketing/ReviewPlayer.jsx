import React, { useId } from 'react';
import { Check, Play } from 'lucide-react';
import { timecode } from './motion';

export const CLIP_SECONDS = 24;

// Comments on the demo cut, pinned to the second they are about.
export const DEMO_COMMENTS = [
  { at: 3.4, who: 'Meera', role: 'Client', text: 'Hold on the logo a beat longer.' },
  { at: 8.6, who: 'Amit', role: 'Project Leader', text: 'The sky is too bright. Bring it down so the cup reads.' },
  { at: 14.2, who: 'Meera', role: 'Client', text: 'Can the music lift here instead of at the end?' },
  { at: 20.1, who: 'Meera', role: 'Client', text: 'Typo in the lower third: "Saturdy".' }
];

// A stylised frame from a café ad, drawn in SVG so the page needs no video file.
// `t` is the clip time in seconds; the camera drifts slowly as it plays.
const Frame = ({ t, grade = 1 }) => {
  const uid = useId().replace(/:/g, '');
  const drift = (t / CLIP_SECONDS) * -40;
  const warm = 0.55 + 0.45 * grade; // the "too bright" note gets fixed in later versions
  return (
    <svg viewBox="0 0 640 360" className="w-full h-full block" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={`sky${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2B2240" />
          <stop offset="0.55" stopColor={`rgba(124,58,237,${warm})`} />
          <stop offset="1" stopColor="#C9B6FF" />
        </linearGradient>
        <radialGradient id={`glow${uid}`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#E9E0FF" />
          <stop offset="1" stopColor="#E9E0FF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="640" height="360" fill={`url(#sky${uid})`} />
      <g transform={`translate(${drift} 0)`}>
        <circle cx="470" cy="190" r="120" fill={`url(#glow${uid})`} opacity="0.7" />
        <circle cx="470" cy="190" r="34" fill="#F1EBFF" />
        <path d="M-40 260 C 80 220, 160 240, 260 228 S 460 200, 700 236 L 700 360 L -40 360 Z" fill="#2A1E45" />
        <path d="M-40 290 C 120 262, 260 280, 380 270 S 560 258, 720 280 L 720 360 L -40 360 Z" fill="#17102A" />
        {/* the cup */}
        <g transform="translate(250 196)">
          <ellipse cx="44" cy="110" rx="70" ry="10" fill="#0B0A10" opacity="0.6" />
          <path d="M0 20 h88 l-10 88 h-68 z" fill="#F6F5FA" />
          <path d="M88 38 c 26 0 26 40 -4 40" stroke="#F6F5FA" strokeWidth="9" fill="none" />
          <rect x="16" y="52" width="56" height="20" rx="3" fill={`rgba(91,33,182,${0.5 + 0.5 * warm})`} />
          <path d="M30 6 c -6 -10 6 -14 0 -24 M50 8 c -6 -10 6 -14 0 -24" stroke="#F1EBFF" strokeOpacity="0.6" strokeWidth="3" fill="none" />
        </g>
      </g>
      {t > 18 && (
        <g>
          <rect x="34" y="296" width="250" height="38" rx="4" fill="#0B0A10" opacity="0.85" />
          <text x="50" y="321" fill="#fff" fontFamily="Host Grotesk, sans-serif" fontSize="17" fontWeight="600">
            Open every Saturday
          </text>
        </g>
      )}
    </svg>
  );
};

// The review player: frame, timeline with comment pins, version chip and approval.
// Everything is driven by props so a scroll position can play it.
export const ReviewPlayer = ({ t = 0, shownComments = 0, version = 1, approved = false, compact = false }) => {
  const pct = Math.min(100, (t / CLIP_SECONDS) * 100);
  return (
    <div className="bg-ink-2 rounded-[18px] sm:rounded-[22px] p-2 sm:p-3 shadow-[0_40px_80px_-30px_rgba(11,10,16,0.6)] ring-1 ring-white/5">
      {/* window bar */}
      <div className="flex items-center justify-between px-2 sm:px-3 pt-1 pb-2.5 sm:pb-3 text-white/70 text-[12px] sm:text-[13px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate text-white">Saturday spot</span>
          <span className="hidden sm:inline text-white/40">in Brew &amp; Co. / Reels</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0" aria-label={`Version ${version} of 3`}>
          {[1, 2, 3].map((v) => (
            <span
              key={v}
              className={`h-6 px-2 rounded-full inline-flex items-center text-[12px] font-medium transition-colors duration-300 ${
                v === version ? 'bg-white text-ink' : v < version ? 'bg-white/10 text-white/60' : 'bg-transparent text-white/25 ring-1 ring-white/10'
              }`}
            >
              v{v}
            </span>
          ))}
        </div>
      </div>

      <div className={`grid gap-2 sm:gap-3 ${compact ? '' : 'lg:grid-cols-[1fr_300px]'}`}>
        <div>
          <div className="relative aspect-video rounded-[12px] overflow-hidden bg-black">
            <Frame t={t} grade={version >= 2 ? 0.2 : 1} />
            {!approved && t === 0 && (
              <span className="absolute inset-0 grid place-items-center">
                <span className="w-14 h-14 rounded-full bg-white/90 grid place-items-center">
                  <Play className="w-6 h-6 text-ink translate-x-0.5" fill="currentColor" />
                </span>
              </span>
            )}
            <div
              className={`absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-purple text-white text-[12.5px] font-semibold px-3 h-8 transition-all duration-500 ${
                approved ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
              }`}
              aria-hidden={!approved}
            >
              <Check className="w-4 h-4" strokeWidth={3} /> Approved by Meera
            </div>
          </div>

          {/* timeline */}
          <div className="px-1 pt-3 pb-1">
            <div className="flex justify-between font-mono text-[12px] text-white/50 tabular-nums mb-2">
              <span className="text-white">{timecode(t)}</span>
              <span>{timecode(CLIP_SECONDS)}</span>
            </div>
            <div className="relative h-8">
              <div className="absolute inset-x-0 top-3.5 h-1 rounded-full bg-white/10" />
              <div className="absolute left-0 top-3.5 h-1 rounded-full bg-white/40" style={{ width: `${pct}%` }} />
              {DEMO_COMMENTS.map((c, i) => (
                <span
                  key={c.at}
                  className={`absolute top-0 -translate-x-1/2 w-6 h-6 rounded-full grid place-items-center text-[12px] font-bold transition-all duration-300 ${
                    i < shownComments ? 'opacity-100 scale-100' : 'opacity-0 scale-50'
                  } ${version === 3 || (version === 2 && i < 3) ? 'bg-white/25 text-white' : 'bg-purple text-white'}`}
                  style={{ left: `${(c.at / CLIP_SECONDS) * 100}%` }}
                >
                  {i + 1}
                </span>
              ))}
              <span className="absolute top-0 bottom-0 w-[2px] bg-purple rounded-full" style={{ left: `${pct}%` }} />
            </div>
          </div>
        </div>

        {!compact && (
          <aside className="hidden lg:flex flex-col rounded-[12px] bg-ink-3 p-3 gap-2 min-h-0">
            <div className="text-white text-[13.5px] font-medium px-1 pb-1">Comments</div>
            {DEMO_COMMENTS.map((c, i) => {
              const resolved = version === 3 || (version === 2 && i < 3);
              return (
                <div
                  key={c.at}
                  className={`rounded-[10px] bg-white/[0.06] p-3 transition-all duration-500 ${
                    i < shownComments ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
                  }`}
                >
                  <div className="flex items-center justify-between text-[12px] text-white/50">
                    <span>
                      <span className="text-white/90 font-medium">{c.who}</span> {c.role === 'Client' ? 'client' : c.role}
                    </span>
                    <span className="font-mono tabular-nums text-purple-bright">{timecode(c.at)}</span>
                  </div>
                  <p className={`text-[13.5px] leading-snug mt-1 ${resolved ? 'text-white/40 line-through' : 'text-white/90'}`}>{c.text}</p>
                </div>
              );
            })}
            {shownComments === 0 && <p className="text-white/40 text-[13px] px-1">No notes yet. Clients click the frame to leave one.</p>}
          </aside>
        )}
      </div>
    </div>
  );
};

export default ReviewPlayer;
