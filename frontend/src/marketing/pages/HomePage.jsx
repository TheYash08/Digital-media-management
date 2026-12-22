import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react';
import MarketingLayout from '../MarketingLayout';
import HeroPlayer from '../HeroPlayer';
import { Reveal, clampMap } from '../motion';

const Hero = () => (
  <section data-nav-dark className="bg-ink text-white pt-[104px] lg:pt-[124px] pb-20 lg:pb-28">
    <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-x-12 gap-y-6 lg:items-end px-1 sm:px-0">
        <h1 className="mk-hero">
          Get the cut approved. <span className="dim">Every note stays on its frame.</span>
        </h1>
        <div className="lg:pb-2">
          <p className="mk-lede text-mute-dark">Velnox takes video work from brief to approved: tasks for your team, a review link for your client.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to="/signup" className="mk-btn mk-btn-ink">Start free</Link>
            <Link to="/product" className="mk-btn mk-btn-ghost-dark">See the whole app</Link>
          </div>
        </div>
      </div>
      <div className="mt-10 lg:mt-14 max-sm:-mx-1"><HeroPlayer /></div>
      <p className="mt-4 px-1 text-body text-mute-dark">This is the real thing, with a sample film. Press play, add a note, or switch to v2.</p>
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
            <h2 className="mk-h2 max-w-[12ch]">You know which file is the real one. <span className="dim">Does your client?</span></h2>
            <p className="mk-body text-mute mt-6">
              Cuts go out on WhatsApp, notes come back by voice memo, and the brief lives in someone's inbox. Every handover costs a day and a little goodwill.
            </p>
            <Link to="/problem" className="inline-block mt-6 text-base font-semibold underline underline-offset-[6px] decoration-purple decoration-2 hover:decoration-ink">
              See where the week goes
            </Link>
          </div>
          <div className="text-[clamp(13px,1.7vw,20px)] leading-none" aria-label="Five versions of the same file">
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
                  <span className={`shrink-0 font-sans text-small ${latest ? 'text-purple' : 'text-faint'}`}>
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
    who: 'Project Leaders',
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
  <section className="bg-mist py-24 sm:py-32">
    <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
      <Reveal>
        <h2 className="mk-h2 max-w-[14ch]">Everyone opens the same studio. <span className="dim">Each sees their part.</span></h2>
      </Reveal>
      <div className="mt-14 sm:mt-20 divide-y divide-line border-y border-line">
        {ROLES.map((r, i) => (
          <Reveal key={r.who} delay={i * 0.05} className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)] gap-4 md:gap-10 py-8 sm:py-10">
            <h3 className="mk-h3">{r.who}</h3>
            <p className="mk-body text-ink-3">{r.line}</p>
            <ul className="space-y-1.5 text-read text-mute">
              {r.items.map((it) => (
                <li key={it} className="flex gap-2.5">
                  <span className="mt-[9px] w-1.5 h-1.5 rounded-full bg-purple shrink-0" aria-hidden="true" />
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
        <h2 className="mk-display max-w-[16ch] mx-auto">Put this week's reels on one board.</h2>
        <p className="mk-lede text-mute mx-auto mt-6">Set up takes about ten minutes. Bring one client and one project to start.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Link to="/signup" className="mk-btn mk-btn-ink">Create your studio</Link>
          <Link to="/pricing" className="mk-btn mk-btn-line">See pricing</Link>
        </div>
      </Reveal>
    </div>
  </section>
);

export const HomePage = () => (
    <MarketingLayout>
      <Hero />
      <FilePile />
      <Roles />
      <Closing />
    </MarketingLayout>
);

export default HomePage;
