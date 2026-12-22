import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Link2, RotateCcw, Copy } from 'lucide-react';
import MarketingLayout from '../MarketingLayout';
import ReviewPlayer, { CLIP_SECONDS } from '../ReviewPlayer';
import { Reveal } from '../motion';

// ---------- the UI shown beside each part ----------

const STATUS = {
  todo: { label: 'To do', cls: 'bg-paper-2 text-ink-3' },
  progress: { label: 'In progress', cls: 'bg-[#E8EEFB] text-[#2E4C9A]' },
  review: { label: 'Waiting for approval', cls: 'bg-signal-50 text-signal-700' },
  back: { label: 'Sent back', cls: 'bg-[#FDECEC] text-[#A12A2A]' },
  done: { label: 'Approved', cls: 'bg-go-soft text-go' }
};

const TaskBoard = () => (
  <div className="rounded-[20px] bg-white ring-1 ring-line shadow-[0_30px_60px_-30px_rgba(23,20,15,0.35)] overflow-hidden">
    <div className="px-5 py-4 border-b border-line flex items-center justify-between">
      <span className="font-medium">This week</span>
      <span className="text-[13px] text-mute">Brew &amp; Co.</span>
    </div>
    <ul className="divide-y divide-line">
      {[
        ['Saturday spot, 30s', 'Rahul', 'review'],
        ['Menu carousel, 6 slides', 'Priya', 'done'],
        ['Barista intro, 15s', 'Jay', 'back'],
        ['Logo sting', 'Jay', 'progress'],
        ['December stories, x4', 'Unassigned', 'todo']
      ].map(([t, who, st]) => (
        <li key={t} className="px-5 py-3.5 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] truncate">{t}</div>
            <div className="text-[13px] text-mute">{who}</div>
          </div>
          <span className={`shrink-0 text-[12.5px] font-medium rounded-full px-2.5 py-1 ${STATUS[st].cls}`}>{STATUS[st].label}</span>
        </li>
      ))}
    </ul>
    <div className="px-5 py-3.5 bg-paper-2/60 flex items-center gap-2">
      <button type="button" tabIndex={-1} className="mk-btn mk-btn-ink !h-9 !text-[14px]"><Check className="w-4 h-4" /> Approve</button>
      <button type="button" tabIndex={-1} className="mk-btn mk-btn-line !h-9 !text-[14px]"><RotateCcw className="w-4 h-4" /> Send back with notes</button>
    </div>
  </div>
);

const ShareAndCompare = () => (
  <div className="space-y-3">
    <div className="rounded-[20px] bg-white ring-1 ring-line p-5 shadow-[0_30px_60px_-30px_rgba(23,20,15,0.35)]">
      <div className="flex items-center gap-2 font-medium"><Link2 className="w-4 h-4" /> Share with your client</div>
      <div className="mt-3 flex items-center gap-2 rounded-xl bg-paper-2 px-3 h-11">
        <span className="font-mono text-[13.5px] truncate flex-1">velnox.app/r/brew-sat-9f2k</span>
        <Copy className="w-4 h-4 text-mute" aria-hidden="true" />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-mute">
        <span>No account needed</span><span>Can comment</span><span>Downloads off</span>
      </div>
    </div>
    <div className="rounded-[20px] bg-suite-2 p-3">
      <div className="grid grid-cols-2 gap-2">
        {['v2', 'v3'].map((v, i) => (
          <div key={v}>
            <div className="text-white/70 text-[13px] mb-1.5 px-1">{v}</div>
            <div className="aspect-video rounded-lg overflow-hidden">
              <ReviewPlayerFrameOnly grade={i === 0 ? 1 : 0.2} />
            </div>
          </div>
        ))}
      </div>
      <p className="text-white/55 text-[13px] px-1 pt-2.5">Side by side, in sync. Scrub one and the other follows.</p>
    </div>
  </div>
);

// A tiny frame for the compare view, reusing the player's look.
const ReviewPlayerFrameOnly = ({ grade }) => (
  <div className="w-full h-full" style={{ background: `linear-gradient(180deg,#2B2240 0%, rgba(229,110,60,${0.55 + 0.45 * grade}) 55%, #F5C28A 100%)` }}>
    <div className="w-full h-full" style={{ background: 'radial-gradient(circle at 72% 52%, #FFF1DA 0 7%, transparent 7.5%), linear-gradient(transparent 70%, #20171C 70%)' }} />
  </div>
);

const ClientLedger = () => (
  <div className="rounded-[20px] bg-white ring-1 ring-line shadow-[0_30px_60px_-30px_rgba(23,20,15,0.35)] overflow-hidden">
    <div className="p-5 border-b border-line">
      <div className="text-[13px] text-mute">Client</div>
      <div className="mk-h3 mt-0.5">Brew &amp; Co.</div>
      <div className="mt-4 grid grid-cols-3 gap-3 text-[13px] text-mute">
        <div><div className="text-ink text-[22px] font-semibold tabular-nums">12</div>reels a month</div>
        <div><div className="text-ink text-[22px] font-semibold tabular-nums">9</div>delivered</div>
        <div><div className="text-ink text-[22px] font-semibold tabular-nums">2</div>revisions included</div>
      </div>
    </div>
    <ul className="divide-y divide-line text-[15px]">
      {[
        ['Saturday spot', 'Round 3', '₹1,500'],
        ['Barista intro', 'Round 4', '₹1,500'],
        ['Menu carousel', 'Round 2', 'Included']
      ].map(([t, r, fee]) => (
        <li key={t} className="px-5 py-3 flex items-center justify-between gap-3">
          <span className="truncate">{t} <span className="text-mute">{r}</span></span>
          <span className={`tabular-nums ${fee === 'Included' ? 'text-mute' : 'font-medium'}`}>{fee}</span>
        </li>
      ))}
    </ul>
    <div className="px-5 py-3.5 bg-go-soft flex justify-between font-medium text-[15px]">
      <span>Extra revisions this month</span>
      <span className="tabular-nums">₹3,000</span>
    </div>
  </div>
);

const PARTS = [
  {
    title: 'Every task has an owner and a finish line.',
    body: 'Managers brief a task once, with the client, the deadline and the references attached. Editors pick it up, and nothing counts as done until a manager approves it or sends it back with notes.',
    bg: 'bg-white',
    dark: false,
    visual: <TaskBoard />
  },
  {
    title: 'Feedback lands on the frame it is about.',
    body: 'Upload a cut and anyone can click the picture to leave a note. Each note keeps its timecode, so "the bit near the start" becomes 00:03:10. Upload the next version on top and see which notes it fixed.',
    bg: 'bg-suite',
    dark: true,
    visual: <ReviewPlayer t={CLIP_SECONDS * 0.62} shownComments={3} version={1} compact />
  },
  {
    title: 'Clients review without signing up.',
    body: 'Send a link. Your client watches, comments and approves in the browser. You choose whether they can download. Compare two versions side by side when they ask what changed.',
    bg: 'bg-paper-2',
    dark: false,
    visual: <ShareAndCompare />
  },
  {
    title: 'Extra revisions get counted, and billed.',
    body: 'Set how many reels and revision rounds each client pays for, and the fee for each extra round. Velnox counts as you go, so the month-end total is already there.',
    bg: 'bg-white',
    dark: false,
    visual: <ClientLedger />
  }
];

// After Aceternity UI's Sticky Scroll Reveal: text scrolls, the picture pins and swaps.
const StickyParts = () => {
  const [active, setActive] = useState(0);
  const refs = useRef([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActive(Number(e.target.dataset.index));
        });
      },
      { rootMargin: '-45% 0px -45% 0px' }
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const part = PARTS[active];

  return (
    <section
      {...(part.dark ? { 'data-nav-dark': true } : {})}
      className={`transition-colors duration-700 ${part.bg} ${part.dark ? 'text-white' : 'text-ink'}`}
    >
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8 grid lg:grid-cols-[1fr_1.1fr] gap-10 lg:gap-20">
        <div>
          {PARTS.map((p, i) => (
            <div key={p.title} className="min-h-0 lg:min-h-[90vh] flex flex-col justify-center py-16 lg:py-0">
              <div ref={(el) => (refs.current[i] = el)} data-index={i}>
              <div className={`text-[15px] font-medium tabular-nums ${p.dark ? 'text-signal-300' : 'text-signal-600'}`}>
                {i + 1} of {PARTS.length}
              </div>
              <h2
                className={`mk-h2 text-[clamp(32px,4vw,52px)] mt-3 max-w-[15ch] transition-opacity duration-500 ${
                  active === i ? 'opacity-100' : 'lg:opacity-30'
                }`}
              >
                {p.title}
              </h2>
              <p className={`mk-body mt-5 transition-opacity duration-500 ${p.dark ? 'text-white/65' : 'text-mute'} ${active === i ? 'opacity-100' : 'lg:opacity-30'}`}>
                {p.body}
              </p>
              </div>
              <div className="lg:hidden mt-8">{p.visual}</div>
            </div>
          ))}
        </div>
        <div className="hidden lg:block">
          <div className="sticky top-0 h-screen flex items-center">
            <div className="w-full">
              <AnimatePresence mode="wait">
                <motion.div
                  key={active}
                  initial={{ opacity: 0, y: 30, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -20, scale: 0.98 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                >
                  {part.visual}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

const ALSO = [
  ['Projects and folders', 'Group cuts by client and campaign, the way your drive already is.'],
  ['Version stacks', 'v1, v2 and v3 live on one item, so the link never changes.'],
  ['Live updates', 'New comments and uploads show up without refreshing.'],
  ['Bulk tasks', 'Set up a month of deliverables for a client in one go.'],
  ['Team workload', 'See who has room before you assign the next job.'],
  ['On your phone', 'Install Velnox to your home screen and approve from anywhere.']
];

export const SolutionPage = () => (
  <MarketingLayout>
    <section className="pt-[140px] sm:pt-[180px] pb-10 sm:pb-16">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <h1 className="mk-display text-[clamp(44px,7.6vw,112px)] max-w-[13ch]">One place for the brief, the cut and the sign-off.</h1>
        <p className="mk-lede text-mute mt-8">
          Velnox joins three things studios usually keep apart: the task list, the review, and the client's account. Here is how they fit.
        </p>
      </div>
    </section>

    <StickyParts />

    <section className="bg-white py-24 sm:py-32">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <Reveal>
          <h2 className="mk-h2 max-w-[16ch]">And the smaller things you'd otherwise build in a spreadsheet.</h2>
        </Reveal>
        <dl className="mt-14 grid sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-10">
          {ALSO.map(([t, d]) => (
            <div key={t} className="border-t border-ink pt-4">
              <dt className="font-medium text-[17px]">{t}</dt>
              <dd className="text-mute text-[15.5px] leading-relaxed mt-1.5">{d}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-16 flex flex-wrap gap-2">
          <Link to="/product" className="mk-btn mk-btn-ink">Try the demo studio</Link>
          <Link to="/pricing" className="mk-btn mk-btn-line">See pricing</Link>
        </div>
      </div>
    </section>
  </MarketingLayout>
);

export default SolutionPage;
