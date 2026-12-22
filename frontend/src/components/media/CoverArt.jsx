import React, { useMemo } from 'react';

// The cover a client or project gets until it has a picture of its own:
// overlapping video frames (wide, square, tall), placed by the name so the
// same client always looks the same.
const SETS = [
  ['#2A1259', '#5B21B6', '#8B5CF6', '#C4B0FB'],
  ['#15131D', '#322E42', '#5B21B6', '#A78BFA'],
  ['#5B21B6', '#7C3AED', '#A78BFA', '#E4D9FF'],
  ['#1D1038', '#43208A', '#7C3AED', '#D9CBFF']
];
const SHAPES = [[132, 74], [92, 92], [62, 110]];

const seedOf = (text) => [...(text || '')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 2147483647, 7);

export const CoverArt = ({ name, className = '' }) => {
  const { back, frames } = useMemo(() => {
    let s = seedOf(name);
    const next = (max) => { s = (s * 48271 + 11) % 2147483647; return s % max; };
    const set = SETS[next(SETS.length)];
    const order = next(3);
    return {
      back: set[0],
      frames: [0, 1, 2].map((i) => {
        const [w, h] = SHAPES[(i + order) % 3];
        const k = 1.5 - i * 0.3;
        return { w: w * k, h: h * k, x: 12 + i * 34 + next(40), y: -34 + i * 26 + next(30), fill: set[i + 1] };
      })
    };
  }, [name]);
  return (
    <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`absolute inset-0 w-full h-full ${className}`}>
      <rect width="200" height="200" fill={back} />
      {frames.map((f, i) => <rect key={i} x={f.x} y={f.y} width={f.w} height={f.h} rx="9" fill={f.fill} />)}
    </svg>
  );
};

export default CoverArt;
