import React from 'react';
import { Link } from 'react-router-dom';
import { MotionConfig, motion } from 'framer-motion';
import BrandMark from '../components/common/BrandMark';
import ReviewPlayer, { CLIP_SECONDS } from './ReviewPlayer';

// Shared frame for sign-in and sign-up: the form on the left, the studio on the right.
export const AuthShell = ({ children, aside }) => (
  <MotionConfig reducedMotion="user">
    <div className="mk min-h-screen bg-white text-ink grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col min-h-screen">
        <header className="px-5 sm:px-10 h-[72px] flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Velnox home">
            <BrandMark size={28} />
            <span className="font-display text-[20px] font-semibold tracking-[-0.03em]">Velnox</span>
          </Link>
          <Link to="/" className="text-[14.5px] text-mute hover:text-ink">Back to the site</Link>
        </header>
        <main className="flex-1 flex items-center justify-center px-5 sm:px-10 py-10">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-[440px]"
          >
            {children}
          </motion.div>
        </main>
      </div>

      <aside className="hidden lg:flex flex-col justify-between bg-suite text-white p-12 xl:p-16 overflow-hidden sticky top-0 h-screen">
        <div className="mk-display text-[clamp(40px,4vw,64px)] max-w-[12ch]">{aside}</div>
        <motion.div
          initial={{ opacity: 0, y: 40, rotateX: 18 }}
          animate={{ opacity: 1, y: 0, rotateX: 0 }}
          transition={{ duration: 0.9, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          style={{ transformPerspective: 1200, transformOrigin: 'center bottom' }}
        >
          <ReviewPlayer t={CLIP_SECONDS} shownComments={4} version={3} approved compact />
        </motion.div>
      </aside>
    </div>
  </MotionConfig>
);

export const FormError = ({ children, tone = 'error' }) => (
  <div
    role="alert"
    className={`rounded-xl px-4 py-3 text-[14.5px] leading-snug ${
      tone === 'warn' ? 'bg-amber-50 text-amber-900' : 'bg-[#FDECEC] text-[#8E1F1F]'
    }`}
  >
    {children}
  </div>
);

export default AuthShell;
