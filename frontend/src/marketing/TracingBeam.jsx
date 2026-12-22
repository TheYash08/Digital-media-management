import React, { useEffect, useId, useRef, useState } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';

// After Aceternity UI's Tracing Beam: a rail beside the content that fills as you read.
export const TracingBeam = ({ children, className = '' }) => {
  const ref = useRef(null);
  const contentRef = useRef(null);
  const [height, setHeight] = useState(0);
  const gid = `beam${useId().replace(/:/g, '')}`;
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 40%', 'end 60%'] });

  useEffect(() => {
    if (!contentRef.current) return undefined;
    const ro = new ResizeObserver(() => setHeight(contentRef.current?.offsetHeight || 0));
    ro.observe(contentRef.current);
    return () => ro.disconnect();
  }, []);

  const y2 = useSpring(useTransform(scrollYProgress, [0, 1], [0, height]), { stiffness: 400, damping: 60 });
  const y1 = useSpring(useTransform(scrollYProgress, [0, 1], [0, Math.max(0, height - 160)]), { stiffness: 400, damping: 60 });
  const dotFill = useTransform(scrollYProgress, [0, 0.02, 1], ['#FFFFFF', '#7C3AED', '#7C3AED']);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <div className="absolute left-[11px] sm:left-[15px] top-2 bottom-0" aria-hidden="true">
        <motion.div
          style={{ backgroundColor: dotFill }}
          className="w-[10px] h-[10px] -ml-[4px] rounded-full ring-2 ring-purple"
        />
        {height > 0 && (
          <svg viewBox={`0 0 2 ${height}`} width="2" height={height} className="absolute top-3 left-0 block">
            <path d={`M1 0 V ${height}`} stroke="#E6E4EE" strokeWidth="2" fill="none" />
            <motion.path d={`M1 0 V ${height}`} stroke={`url(#${gid})`} strokeWidth="2" fill="none" />
            <defs>
              <motion.linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y1} y2={y2}>
                <stop stopColor="#7C3AED" stopOpacity="0" />
                <stop offset="0.4" stopColor="#7C3AED" />
                <stop offset="1" stopColor="#0B0A10" />
              </motion.linearGradient>
            </defs>
          </svg>
        )}
      </div>
      <div ref={contentRef} className="pl-10 sm:pl-16">{children}</div>
    </div>
  );
};

export default TracingBeam;
