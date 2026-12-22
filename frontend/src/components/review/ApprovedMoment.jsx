import React, { useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';

// The one celebration in Velnox: a cut is approved. A ring closes, the tick
// draws, and it clears by itself so nobody waits for it.
export const ApprovedMoment = ({ title, note, onDone, hold = 1900 }) => {
  const reduce = useReducedMotion();
  useEffect(() => {
    const id = setTimeout(onDone, hold);
    return () => clearTimeout(id);
  }, [onDone, hold]);
  const ease = [0.2, 0.8, 0.2, 1];
  return (
    <motion.div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-ink/70 text-white text-center px-6 pointer-events-none"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }} role="status">
      <svg width="104" height="104" viewBox="0 0 104 104" fill="none" aria-hidden="true">
        <motion.circle cx="52" cy="52" r="48" fill="#7C3AED" initial={reduce ? false : { scale: 0.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.4, ease }} style={{ transformOrigin: '52px 52px' }} />
        <motion.path d="m32 53 14 14 27-30" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.34, delay: 0.24, ease }} />
      </svg>
      <motion.div initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.34, ease }}>
        <div className="mt-5 text-title font-semibold tracking-[-0.03em]">{title}</div>
        {note && <div className="mt-1 text-body text-white/75">{note}</div>}
      </motion.div>
    </motion.div>
  );
};

export default ApprovedMoment;
