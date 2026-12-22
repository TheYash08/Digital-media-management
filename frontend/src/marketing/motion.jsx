import React, { useRef } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';

// Fades a block in once, the first time it scrolls into view.
// Used sparingly: for content that arrives after a pinned scene, not on every section.
export const Reveal = ({ children, delay = 0, y = 24, className = '', as = 'div' }) => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -12% 0px' });
  const reduce = useReducedMotion();
  const Comp = motion[as] || motion.div;

  if (reduce) {
    const Plain = as;
    return <Plain className={className}>{children}</Plain>;
  }

  return (
    <Comp
      ref={ref}
      className={className}
      initial={{ opacity: 0, y }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Comp>
  );
};

// Linear map of a 0-1 progress value onto a range, clamped.
export const clampMap = (v, [a, b], [c, d]) => {
  if (b === a) return d;
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return c + (d - c) * t;
};

// Timecode string for a frame count at 25 fps.
export const timecode = (seconds) => {
  const s = Math.max(0, seconds);
  const mm = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  const ff = Math.floor((s % 1) * 25);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(mm)}:${p(ss)}:${p(ff)}`;
};
