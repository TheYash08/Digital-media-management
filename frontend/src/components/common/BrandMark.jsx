import React from 'react';

// The Velnox mark: a cut stone with a light on. `tone` picks the stone colour
// for dark ("light") or light ("dark") backgrounds.
export const BrandMark = ({ size = 28, tone = 'dark', className = '' }) => {
  const stone = tone === 'light' ? '#FFFFFF' : '#0B0A10';
  const facet = tone === 'light' ? '#0B0A10' : '#FFFFFF';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M16 3 6.5 12.5 10 29h12l3.5-16.5z" fill={stone} />
      <path d="M16 3 13.6 29M6.5 12.5h19M16 3l2.6 9.5" stroke={facet} strokeOpacity="0.55" strokeWidth="1.1" fill="none" />
      <circle cx="26" cy="6" r="3.4" fill={tone === 'light' ? '#A78BFA' : '#7C3AED'} />
    </svg>
  );
};

// A small light that marks something live, like a running timer.
export const RecDot = ({ className = '' }) => (
  <span className={`relative inline-flex w-2 h-2 ${className}`} aria-hidden="true">
    <span className="absolute inset-0 rounded-full bg-purple opacity-40 animate-ping" />
    <span className="relative w-2 h-2 rounded-full bg-purple" />
  </span>
);

export default BrandMark;
