import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import MarketingLayout from '../MarketingLayout';
import ReviewPlayer, { CLIP_SECONDS, DEMO_COMMENTS } from '../ReviewPlayer';
import { Reveal, clampMap } from '../motion';

const STEPS = [
  { title: 'Your client presses play', body: 'They open a link. No account, no download.' },
  { title: 'Notes land on the frame', body: 'Each comment keeps the exact timecode it is about.' },
  { title: 'The next cut ticks them off', body: 'Upload v2 on top. Fixed notes are marked done.' },
  { title: 'Sign-off in one click', body: 'Approval is recorded, and the task closes itself.' }
];

// Scroll position -> what the player shows.
const sceneAt = (p) => {
  const t = clampMap(p, [0.18, 0.56], [0, CLIP_SECONDS]);
  const shown = DEMO_COMMENTS.filter((c) => c.at <= t).length;
  const version = p > 0.74 ? 3 : p > 0.62 ? 2 : 1;
  const approved = p > 0.84;
  const step = approved ? 3 : version > 1 ? 2 : shown > 0 ? 1 : 0;
  return { t, shown, version, approved, step };
};

const PinnedHero = () => {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [scene, setScene] = useState(() => sceneAt(0));
  useMotionValueEvent(scrollYProgress, 'change', (p) => setScene(sceneAt(p)));

  const rotateX = useTransform(scrollYProgress, [0, 0.16], [28, 0]);
  const scale = useTransform(scrollYProgress, [0, 0.16], [0.86, 1]);
  const playerY = useTransform(scrollYProgress, [0, 0.16], ['64vh', '0vh']);
  const headOpacity = useTransform(scrollYProgress, [0.04, 0.14], [1, 0]);
  const headY = useTransform(scrollYProgress, [0, 0.14], [0, -60]);
  const stepsOpacity = useTransform(scrollYProgress, [0.12, 0.18], [0, 1]);

  return (
    <section ref={ref} data-nav-dark className="relative bg-suite h-[520vh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden flex flex-col">
        <div className="mx-auto max-w-[1240px] w-full px-4 sm:px-8 flex-1 flex flex-col justify-center pt-[72px] pb-6">
          <motion.div style={{ opacity: headOpacity, y: headY }} className="absolute left-0 right-0 top-[88px] sm:top-[104px] px-5 sm:px-8 mx-auto max-w-[1240px] z-10">
            <h1 className="mk-display text-white text-[clamp(46px,7.6vw,112px)] max-w-[13ch]">
              Run the studio from brief to sign-off.
            </h1>
            <div className="mt-6 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <p className="mk-lede text-white/65 max-w-[30em]">
                Velnox keeps every task, every cut and every client note in one place. Editors know what to fix. Owners know what each client has used.
              </p>
              <div className="flex gap-2 shrink-0">
                <Link to="/signup" className="mk-btn mk-btn-rec">Start free</Link>
                <Link to="/product" className="mk-btn mk-btn-ghost-dark">Try the demo</Link>
              </div>
            </div>
          </motion.div>

          <div style={{ perspective: '1400px' }} className="relative">
            <motion.div
              style={{ rotateX, scale, y: playerY, transformOrigin: 'center top' }}
              className="mx-auto w-full max-w-[1120px] will-change-transform"
            >
              <ReviewPlayer t={scene.t} shownComments={scene.shown} version={scene.version} approved={scene.approved} />
            </motion.div>
          </div>
        </div>

        <motion.ol
          style={{ opacity: stepsOpacity }}
          className="mx-auto max-w-[1240px] w-full px-5 sm:px-8 pb-6 sm:pb-8 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3"
          aria-label="How a review goes"
        >
          {STEPS.map((s, i) => (
            <li key={s.title} className={`border-t pt-3 transition-colors duration-300 ${i === scene.step ? 'border-signal-500' : 'border-white/15'}`}>
              <div className={`text-[14.5px] sm:text-[15.5px] font-medium transition-colors duration-300 ${i <= scene.step ? 'text-white' : 'text-white/40'}`}>
                {s.title}
              </div>
              <p className={`hidden sm:block text-[14px] leading-snug mt-1 transition-colors duration-300 ${i === scene.step ? 'text-white/65' : 'text-white/30'}`}>{s.body}</p>
            </li>
          ))}
        </motion.ol>
      </div>
    </section>
  );
};

// Reduced motion: the same story, laid out flat and finished.
const StaticHero = () => (
  <section data-nav-dark className="bg-suite pt-[120px] pb-16">
    <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
      <h1 className="mk-display text-white text-[clamp(46px,8.4vw,128px)] max-w-[11ch]">Run the studio from brief to sign-off.</h1>
      <p className="mk-lede text-white/65 mt-6">
        Velnox keeps every task, every cut and every client note in one place. Editors know what to fix. Owners know what each client has used.
      </p>
      <div className="flex gap-2 mt-6">
        <Link to="/signup" className="mk-btn mk-btn-rec">Start free</Link>
        <Link to="/product" className="mk-btn mk-btn-ghost-dark">Try the demo</Link>
      </div>
      <div className="mt-12">
        <ReviewPlayer t={CLIP_SECONDS} shownComments={4} version={3} approved />
      </div>
      <ol className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {STEPS.map((s) => (
          <li key={s.title} className="border-t border-white/15 pt-3">
            <div className="text-white font-medium">{s.title}</div>
            <p className="text-white/55 text-[14px] mt-1">{s.body}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

const FILES = ['saturday_spot.mp4', 'saturday_spot_v2.mp4', 'saturday_spot_FINAL.mp4', 'saturday_spot_FINAL_v3.mp4', 'saturday_spot_FINAL_v3_use-this-one.mp4'];

// The problem in one picture: the filename that keeps growing.
const FilePile = () => {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [count, setCount] = useState(reduce ? FILES.length : 1);
  const isLg = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    if (!reduce) setCount(Math.max(1, Math.min(FILES.length, Math.ceil(clampMap(p, [0.05, 0.7], [0, FILES.length])))));
  });

  return (
    <section ref={ref} className={`relative bg-white ${reduce ? '' : 'lg:h-[240vh]'}`}>
      <div className={`${reduce ? 'py-24' : 'py-24 lg:py-0 lg:sticky lg:top-0 lg:h-[100svh]'} flex items-center`}>
        <div className="mx-auto max-w-[1240px] w-full px-5 sm:px-8 grid lg:grid-cols-[1fr_1.15fr] gap-10 lg:gap-16 items-center">
          <div>
            <h2 className="mk-h2 max-w-[12ch]">You know which file is the real one. Does your client?</h2>
            <p className="mk-body text-mute mt-6">
              Cuts go out on WhatsApp, notes come back by voice memo, and the brief lives in someone's inbox. Every handover costs a day and a little goodwill.
            </p>
            <Link to="/problem" className="inline-block mt-6 text-[16px] font-medium underline underline-offset-[6px] decoration-signal-500 decoration-2 hover:decoration-ink">
              See where the week goes
            </Link>
          </div>
          <div className="font-mono text-[clamp(13px,1.7vw,20px)] leading-none" aria-label="Five versions of the same file">
            {FILES.map((f, i) => {
              const visible = i < count;
              const latest = isLg ? i === count - 1 : i === FILES.length - 1;
              return (
                <div
                  key={f}
                  className={`py-3.5 sm:py-4 border-b border-line flex items-center justify-between gap-4 transition-all duration-500 ${
                    visible ? 'opacity-100 translate-x-0' : 'max-lg:opacity-100 opacity-0 max-lg:translate-x-0 translate-x-6'
                  }`}
                >
                  <span className={`truncate ${latest ? 'text-ink' : 'text-faint line-through decoration-faint/60'}`}>{f}</span>
                  <span className={`shrink-0 font-sans text-[13px] ${latest ? 'text-signal-600' : 'text-faint'}`}>
                    {latest ? (i === FILES.length - 1 ? 'probably this one' : 'sent') : 'outdated'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};

const ROLES = [
  {
    who: 'Owners',
    line: 'See which clients are on track for the month, who has room this week, and which extra revisions to bill.',
    items: ['Reels owed and delivered per client', 'Revision fees added up for you', 'Team workload at a glance']
  },
  {
    who: 'Managers',
    line: 'Brief a task once, assign it, and approve or send it back without chasing anyone.',
    items: ['Bulk-create a month of tasks', 'Approve, or return with notes', 'Share review links with clients']
  },
  {
    who: 'Editors and designers',
    line: 'Open your list, see the brief and the notes on the exact frame, and upload the next version.',
    items: ['One list of what is yours', 'Notes pinned to timecodes', 'Upload v2 on top of v1']
  }
];

const Roles = () => (
  <section className="bg-paper-2 py-24 sm:py-32">
    <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
      <Reveal>
        <h2 className="mk-h2 max-w-[14ch]">Everyone opens the same studio. Each sees their part.</h2>
      </Reveal>
      <div className="mt-14 sm:mt-20 divide-y divide-line border-y border-line">
        {ROLES.map((r, i) => (
          <Reveal key={r.who} delay={i * 0.05} className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)] gap-4 md:gap-10 py-8 sm:py-10">
            <h3 className="mk-h3 text-[clamp(28px,3.2vw,40px)]">{r.who}</h3>
            <p className="mk-body text-ink-3">{r.line}</p>
            <ul className="space-y-1.5 text-[15px] text-mute">
              {r.items.map((it) => (
                <li key={it} className="flex gap-2.5">
                  <span className="mt-[9px] w-1.5 h-1.5 rounded-full bg-signal-500 shrink-0" aria-hidden="true" />
                  {it}
                </li>
              ))}
            </ul>
          </Reveal>
        ))}
      </div>
    </div>
  </section>
);

const Closing = () => (
  <section className="bg-white py-24 sm:py-36">
    <div className="mx-auto max-w-[1240px] px-5 sm:px-8 text-center">
      <Reveal>
        <h2 className="mk-display text-[clamp(44px,8vw,120px)] max-w-[12ch] mx-auto">Put this week's reels on one board.</h2>
        <p className="mk-lede text-mute mx-auto mt-6">Set up takes about ten minutes. Bring one client and one project to start.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Link to="/signup" className="mk-btn mk-btn-ink">Create your studio</Link>
          <Link to="/pricing" className="mk-btn mk-btn-line">See pricing</Link>
        </div>
      </Reveal>
    </div>
  </section>
);

export const HomePage = () => {
  const reduce = useReducedMotion();
  return (
    <MarketingLayout>
      {reduce ? <StaticHero /> : <PinnedHero />}
      <FilePile />
      <Roles />
      <Closing />
    </MarketingLayout>
  );
};

export default HomePage;
