import React from 'react';

// Black, white and purple steps, so people stay easy to tell apart.
const SWATCHES = [
  ['#E4D9FF', '#4C1D95'], ['#221F2E', '#FFFFFF'], ['#7C3AED', '#FFFFFF'],
  ['#E6E4EE', '#221F2E'], ['#C4B0FB', '#2E1065'], ['#5B21B6', '#FFFFFF']
];

const hash = (s = '') => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export const initialsOf = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';

// A photo when the person has one, otherwise their initials on a stable colour.
export const Avatar = ({ name = '', src, size = 24, className = '', ring = false }) => {
  const [bg, fg] = SWATCHES[hash(name) % SWATCHES.length];
  const style = { width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.38)) };
  const ringClass = ring ? 'ring-2 ring-white in-[.app]:ring-ink-2' : '';
  if (src) {
    return <img src={src} alt="" style={style} className={`rounded-full object-cover shrink-0 ${ringClass} ${className}`} />;
  }
  return (
    <span
      style={{ ...style, background: bg, color: fg }}
      className={`rounded-full inline-flex items-center justify-center font-semibold shrink-0 select-none ${ringClass} ${className}`}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
};

export default Avatar;
