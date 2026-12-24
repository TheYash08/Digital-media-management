import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Minus, Plus, Info } from 'lucide-react';
import MarketingLayout from '../MarketingLayout';
import { Reveal } from '../motion';

// PLACEHOLDER PRICING: not final yet. Storage and monthly prices match PLANS in
// backend/src/services/quota.js; change both together.
const TIERS = [
  {
    name: 'Free',
    monthly: 0,
    yearly: 0,
    for: 'One person trying it with a client or two.',
    cta: 'Start free',
    points: ['1 Project Leader, 2 editors', '3 clients', '3 GB of storage', 'Client review links']
  },
  {
    name: 'Single editor',
    monthly: 1000,
    yearly: 800,
    for: 'One editor delivering every week.',
    cta: 'Start a free month',
    featured: true,
    points: ['Unlimited clients', '50 GB of storage', 'Revision fees and monthly totals', 'Version compare', 'Live updates']
  },
  {
    name: 'Agency',
    monthly: 4000,
    yearly: 3200,
    for: 'A team with a lot of clients.',
    cta: 'Start free',
    points: ['Unlimited people', '100 GB of storage', 'Everything in Single editor', 'Your logo on review links', 'Priority support']
  }
];

const TABLE = [
  ['Tasks with approval', true, true, true],
  ['Timecoded comments', true, true, true],
  ['Client review links', true, true, true],
  ['Version stacks', true, true, true],
  ['Compare two versions', false, true, true],
  ['Revision fees per client', false, true, true],
  ['Bulk task creation', false, true, true],
  ['Team workload view', false, true, true],
  ['Your logo on review links', false, false, true]
];

const FAQ = [
  ['Are these the real prices?', 'Not yet. Velnox is still setting its pricing, so the tiers on this page are examples. Anyone who signs up now keeps the free plan while we decide.'],
  ['Do clients need a seat?', 'No. Clients review through links and never count as people on your plan.'],
  ['What counts as storage?', 'Review videos with all their versions, files in your library, and files or voice notes on comments. Briefs, written comments, task history and the smaller copies Velnox makes for playback are not counted.'],
  ['Can I change plans later?', 'Yes, at any time. Moving up takes effect straight away; moving down applies from your next bill.']
];

const formatINR = (n) => (n === 0 ? '₹0' : `₹${n.toLocaleString('en-IN')}`);

const BillingToggle = ({ yearly, setYearly }) => (
  <div role="radiogroup" aria-label="Billing period" className="inline-flex p-1 rounded-full bg-mist relative">
    {[
      [false, 'Monthly'],
      [true, 'Yearly, save 20%']
    ].map(([val, label]) => (
      <button
        key={label}
        type="button"
        role="radio"
        aria-checked={yearly === val}
        onClick={() => setYearly(val)}
        className={`relative h-10 px-4 sm:px-5 rounded-full text-body font-semibold transition-colors ${yearly === val ? 'text-white' : 'text-ink/70 hover:text-ink'}`}
      >
        {yearly === val && (
          <motion.span layoutId="billing-pill" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />
        )}
        <span className="relative">{label}</span>
      </button>
    ))}
  </div>
);

const Price = ({ value }) => (
  <AnimatePresence mode="popLayout" initial={false}>
    <motion.span
      key={value}
      initial={{ y: 18, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -18, opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="inline-block tabular-nums"
    >
      {formatINR(value)}
    </motion.span>
  </AnimatePresence>
);

const FaqItem = ({ q, a }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-line">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full py-5 flex items-center justify-between gap-6 text-left text-[17px] font-semibold"
      >
        {q}
        {open ? <Minus className="w-5 h-5 shrink-0" /> : <Plus className="w-5 h-5 shrink-0" />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
            <p className="pb-5 text-mute text-base leading-relaxed max-w-[40em]">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const PricingPage = () => {
  const [yearly, setYearly] = useState(true);

  return (
    <MarketingLayout>
      <section className="pt-[140px] sm:pt-[180px] pb-12">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <h1 className="mk-display text-[clamp(44px,7.6vw,112px)] max-w-[12ch]">Pay for the team, not the clients.</h1>
          <p className="mk-lede text-mute mt-8">Clients review for free, always. Plans grow with the people on your side.</p>
          <div className="mt-8 inline-flex items-start gap-2.5 rounded-xl bg-bad-soft text-bad px-4 py-3 text-read max-w-[40em]">
            <Info className="w-[18px] h-[18px] mt-0.5 shrink-0" aria-hidden="true" />
            <span>These plans and prices are placeholders. Final pricing isn't set yet, and everyone who signs up now stays free until it is.</span>
          </div>
        </div>
      </section>

      <section className="pb-24 sm:pb-32">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <BillingToggle yearly={yearly} setYearly={setYearly} />
          <div className="mt-8 grid lg:grid-cols-3 gap-4 lg:gap-0 lg:items-stretch">
            {TIERS.map((t, i) => (
              <div
                key={t.name}
                className={`flex flex-col p-7 sm:p-9 ${
                  t.featured
                    ? 'bg-ink text-white rounded-[24px] lg:-my-4 lg:py-[52px] relative z-10'
                    : `bg-white ring-1 ring-line rounded-[24px] ${i === 0 ? 'lg:rounded-r-none' : 'lg:rounded-l-none'}`
                }`}
              >
                <div className="flex items-center justify-between">
                  <h2 className="mk-h3">{t.name}</h2>
                  {t.featured && <span className="text-small font-semibold text-purple-bright">Most editors</span>}
                </div>
                <p className={`mt-2 text-read ${t.featured ? 'text-white/60' : 'text-mute'}`}>{t.for}</p>
                <div className="mt-8 flex items-baseline gap-2 overflow-hidden">
                  <span className="mk-display text-[56px] sm:text-[64px] leading-none">
                    <Price value={yearly ? t.yearly : t.monthly} />
                  </span>
                  <span className={`text-body ${t.featured ? 'text-white/55' : 'text-mute'}`}>
                    {t.monthly === 0 ? 'forever' : `a month${yearly ? ', billed yearly' : ''}`}
                  </span>
                </div>
                <ul className="mt-8 space-y-2.5 text-read flex-1">
                  {t.points.map((p) => (
                    <li key={p} className="flex gap-2.5">
                      <Check className={`w-[18px] h-[18px] mt-0.5 shrink-0 ${t.featured ? 'text-purple-bright' : 'text-ok'}`} aria-hidden="true" />
                      {p}
                    </li>
                  ))}
                </ul>
                <Link
                  to="/signup"
                  className={`mk-btn mt-10 w-full ${t.featured ? 'mk-btn-rec' : 'mk-btn-line'}`}
                >
                  {t.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-mist py-24 sm:py-32">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <Reveal>
            <h2 className="mk-h2 max-w-[14ch]">What each plan includes.</h2>
          </Reveal>
          <div className="mt-12 overflow-x-auto -mx-5 px-5">
            <table className="w-full min-w-[560px] text-left text-read">
              <caption className="sr-only">Features by plan</caption>
              <thead>
                <tr className="border-b-2 border-ink">
                  <th scope="col" className="py-3 font-semibold w-[46%]">Feature</th>
                  {TIERS.map((t) => (
                    <th key={t.name} scope="col" className="py-3 font-semibold text-center">{t.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {TABLE.map(([f, ...has]) => (
                  <tr key={f} className="border-b border-line">
                    <th scope="row" className="py-3.5 font-normal">{f}</th>
                    {has.map((h, i) => (
                      <td key={i} className="py-3.5 text-center">
                        {h ? <Check className="w-5 h-5 inline text-ok" aria-label="Included" /> : <span className="text-faint" aria-label="Not included">–</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="bg-white py-24 sm:py-32">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8 grid lg:grid-cols-[1fr_1.4fr] gap-10 lg:gap-20">
          <h2 className="mk-h2 max-w-[10ch]">Questions people ask first.</h2>
          <div className="border-t border-line">
            {FAQ.map(([q, a]) => (
              <FaqItem key={q} q={q} a={a} />
            ))}
          </div>
        </div>
      </section>
    </MarketingLayout>
  );
};

export default PricingPage;
