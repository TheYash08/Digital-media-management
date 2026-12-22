import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { AlertCircle, Download, Monitor, Smartphone } from 'lucide-react';
import MarketingLayout from '../MarketingLayout';
import { useAuth, DEMO_ACCOUNTS } from '../../context/AuthContext';

const DEMO_INTRO = {
  owner: 'Sees every client, the money, and the whole team.',
  manager: 'Briefs, assigns and approves tasks; shares review links.',
  employee: 'Works through their own list and uploads new versions.'
};

// Signs straight into one of the seeded demo accounts, as the sign-in page does.
const DemoPicker = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const accounts = ['owner', 'manager', 'employee'].map((r) => DEMO_ACCOUNTS.find((a) => a.role === r));

  const go = async (acc) => {
    setBusy(acc.id);
    setError('');
    const res = await login(acc.id, acc.defaultPass || 'password123', acc.role);
    setBusy('');
    if (res.success) navigate('/dashboard');
    else setError(res.message || 'The demo studio did not answer. Try again in a few seconds.');
  };

  return (
    <div>
      <div className="grid sm:grid-cols-3 gap-3">
        {accounts.map((acc) => (
          <button
            key={acc.id}
            type="button"
            onClick={() => go(acc)}
            disabled={!!busy}
            className="group text-left rounded-2xl border border-white/15 hover:border-white/60 p-5 transition-colors disabled:opacity-60"
          >
            <div className="text-white text-[18px] font-medium capitalize">{acc.role}</div>
            <div className="text-white/50 text-[14px] mt-0.5">as {acc.name}</div>
            <p className="text-white/70 text-[15px] leading-snug mt-4">{DEMO_INTRO[acc.role]}</p>
            <div className="mt-5 text-[14.5px] font-medium text-signal-300 group-hover:text-white transition-colors">
              {busy === acc.id ? 'Opening the studio…' : `Open as ${acc.role}`}
            </div>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-4 flex items-start gap-2 text-[14.5px] text-signal-200">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {error}
        </p>
      )}
    </div>
  );
};

// Install as an app where the browser allows it; otherwise say how.
const InstallBlock = () => {
  const [prompt, setPrompt] = useState(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setPrompt(e);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!prompt) return;
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'accepted') setInstalled(true);
    setPrompt(null);
  };

  return (
    <div className="grid md:grid-cols-[1.1fr_1fr] gap-10 md:gap-16 items-start">
      <div>
        <h2 className="mk-h2 text-[clamp(32px,4vw,52px)] max-w-[14ch]">Install it like an app.</h2>
        <p className="mk-body text-mute mt-5">
          Velnox runs in the browser and installs to your phone or laptop from there. You get its own icon, a full-screen window and notifications, with nothing to download from a store.
        </p>
        <div className="mt-7">
          {installed ? (
            <p className="text-go font-medium">Velnox is installed. Open it from your home screen or dock.</p>
          ) : prompt ? (
            <button type="button" onClick={install} className="mk-btn mk-btn-ink">
              <Download className="w-4 h-4" /> Install Velnox
            </button>
          ) : (
            <p className="text-[15px] text-mute">Your browser hasn't offered an install here yet. Follow the steps for your device.</p>
          )}
        </div>
      </div>
      <dl className="space-y-6">
        <div className="flex gap-4">
          <Smartphone className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <dt className="font-medium">iPhone and iPad</dt>
            <dd className="text-mute text-[15.5px] mt-1">Open Velnox in Safari, tap Share, then Add to Home Screen.</dd>
          </div>
        </div>
        <div className="flex gap-4">
          <Smartphone className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <dt className="font-medium">Android</dt>
            <dd className="text-mute text-[15.5px] mt-1">Open Velnox in Chrome, tap the menu, then Install app.</dd>
          </div>
        </div>
        <div className="flex gap-4">
          <Monitor className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <dt className="font-medium">Windows and Mac</dt>
            <dd className="text-mute text-[15.5px] mt-1">In Chrome or Edge, click the install icon at the right of the address bar.</dd>
          </div>
        </div>
      </dl>
    </div>
  );
};

const SETUP = [
  { title: 'Create your studio', body: 'Sign up as a freelancer or an agency owner. You are in straight away.', time: '2 minutes' },
  { title: 'Add a client', body: 'Set how many reels a month they pay for, the revision rounds included, and the fee for extras.', time: '3 minutes' },
  { title: 'Invite your team', body: 'Add editors and designers by department, so you can see who has room.', time: '3 minutes' },
  { title: 'Send the first review link', body: 'Upload a cut, copy the link, and send it to your client. Their notes come back on the frame.', time: '2 minutes' }
];

// Pinned section whose cards travel sideways as you scroll down.
const SetupRail = () => {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const trackRef = useRef(null);
  const [travel, setTravel] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const x = useTransform(scrollYProgress, [0.05, 0.95], [0, -travel]);

  // How far the cards must move so the last one ends inside the screen.
  useEffect(() => {
    const measure = () => {
      const el = trackRef.current;
      if (el) setTravel(Math.max(0, el.scrollWidth - window.innerWidth + 32));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const fill = useTransform(scrollYProgress, [0.05, 0.95], ['0%', '100%']);

  const cards = (
    <ol className={`flex ${reduce ? 'flex-col gap-4' : 'gap-5 w-max'}`}>
      {SETUP.map((s, i) => (
        <li
          key={s.title}
          className={`${reduce ? '' : 'w-[78vw] sm:w-[46vw] lg:w-[34vw] max-w-[480px]'} shrink-0 rounded-[24px] bg-white text-ink p-7 sm:p-9 min-h-[300px] flex flex-col`}
        >
          <div className="mk-display text-[72px] sm:text-[96px] text-signal-500 leading-none">{i + 1}</div>
          <h3 className="mk-h3 mt-auto pt-10">{s.title}</h3>
          <p className="text-mute text-[15.5px] leading-relaxed mt-2">{s.body}</p>
          <div className="text-[13.5px] text-faint mt-4">About {s.time}</div>
        </li>
      ))}
    </ol>
  );

  if (reduce) {
    return (
      <section data-nav-dark className="bg-suite py-24">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <h2 className="mk-h2 text-white max-w-[14ch] mb-10">Ten minutes from sign-up to first review.</h2>
          {cards}
        </div>
      </section>
    );
  }

  return (
    <section ref={ref} data-nav-dark className="relative bg-suite h-[300vh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden flex flex-col justify-center gap-10">
        <div className="mx-auto max-w-[1240px] w-full px-5 sm:px-8 flex items-end justify-between gap-6">
          <h2 className="mk-h2 text-white max-w-[14ch]">Ten minutes from sign-up to first review.</h2>
          <div className="hidden sm:block w-48 h-[3px] rounded-full bg-white/15 overflow-hidden mb-3" aria-hidden="true">
            <motion.div style={{ width: fill }} className="h-full bg-signal-500" />
          </div>
        </div>
        <motion.div ref={trackRef} style={{ x }} className="w-max pl-5 sm:pl-8 lg:pl-[max(2rem,calc((100vw-1240px)/2+2rem))]">
          {cards}
        </motion.div>
      </div>
    </section>
  );
};

export const GetProductPage = () => {
  const { isAuthenticated } = useAuth();
  return (
    <MarketingLayout>
      <section className="pt-[140px] sm:pt-[180px] pb-16 sm:pb-24">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <h1 className="mk-display text-[clamp(44px,7.6vw,112px)] max-w-[12ch]">Start with one client this week.</h1>
          <div className="mt-8 flex flex-col md:flex-row md:items-end justify-between gap-8">
            <p className="mk-lede text-mute">
              Create a studio and you are working in minutes. Or look around a demo studio first, already full of clients, tasks and reviews.
            </p>
            <div className="flex flex-wrap gap-2">
              {isAuthenticated ? (
                <Link to="/dashboard" className="mk-btn mk-btn-ink">Open the app</Link>
              ) : (
                <Link to="/signup" className="mk-btn mk-btn-ink">Create your studio</Link>
              )}
              <a href="#demo" className="mk-btn mk-btn-line">Try the demo</a>
            </div>
          </div>
        </div>
      </section>

      <SetupRail />

      <section id="demo" data-nav-dark className="bg-suite-2 py-24 sm:py-32 scroll-mt-16">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <h2 className="mk-h2 text-white max-w-[15ch]">Look around a studio that's already busy.</h2>
          <p className="mk-body text-white/60 mt-5 mb-10">
            Pick a seat. Each opens the same demo studio from that person's side. It's shared, so others may be clicking around too.
          </p>
          <DemoPicker />
        </div>
      </section>

      <section className="bg-white py-24 sm:py-32">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <InstallBlock />
        </div>
      </section>
    </MarketingLayout>
  );
};

export default GetProductPage;
