import React from 'react';

// Warm, distinct backgrounds so people are easy to tell apart at a glance.
const SWATCHES = [
  ['#FCE6DB', '#A8300F'], ['#E4ECFA', '#1F4AA8'], ['#E2F0E6', '#22663E'],
  ['#FBEFD5', '#8A5A08'], ['#EEE9DE', '#3D372D'], ['#F1E4F4', '#6E2C7E']
];

const hash = (s = '') => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export const initialsOf = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';

// A photo when the person has one, otherwise their initials on a stable colour.
export const Avatar = ({ name = '', src, size = 24, className = '', ring = false }) => {
  const [bg, fg] = SWATCHES[hash(name) % SWATCHES.length];
  const style = { width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.38)) };
  const ringClass = ring ? 'ring-2 ring-card' : '';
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
