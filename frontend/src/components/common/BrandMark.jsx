import React from 'react';

// The Obsidian mark: a cut stone with a REC light. `tone` picks the stone colour
// for dark ("light") or light ("dark") backgrounds.
export const BrandMark = ({ size = 28, tone = 'dark', className = '' }) => {
  const stone = tone === 'light' ? '#FFFDF8' : '#17140F';
  const facet = tone === 'light' ? '#17140F' : '#FFFDF8';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M16 3 6.5 12.5 10 29h12l3.5-16.5z" fill={stone} />
      <path d="M16 3 13.6 29M6.5 12.5h19M16 3l2.6 9.5" stroke={facet} strokeOpacity="0.55" strokeWidth="1.1" fill="none" />
      <circle cx="26" cy="6" r="3.2" fill="#E5461C" />
    </svg>
  );
};

// Small "REC" dot that gently pulses; marks live/active things.
export const RecDot = ({ className = '' }) => (
  <span className={`relative inline-flex w-2 h-2 ${className}`} aria-hidden="true">
    <span className="absolute inset-0 rounded-full bg-signal-500 opacity-40 animate-ping" />
    <span className="relative w-2 h-2 rounded-full bg-signal-500" />
  </span>
);

export default BrandMark;
