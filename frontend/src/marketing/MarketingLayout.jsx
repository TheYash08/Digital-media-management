import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import BrandMark from '../components/common/BrandMark';
import { useAuth } from '../context/AuthContext';

const LINKS = [
  { to: '/problem', label: 'The problem' },
  { to: '/solution', label: 'How it works' },
  { to: '/product', label: 'Get Velnox' },
  { to: '/pricing', label: 'Pricing' }
];

// Sections marked data-nav-dark turn the nav light-on-dark while they sit under it.
const isDarkUnderNav = () =>
  [...document.querySelectorAll('[data-nav-dark]')].some((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= 32 && r.bottom >= 32;
  });

const Nav = () => {
  const { isAuthenticated } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [overDark, setOverDark] = useState(false);
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
      setOverDark(isDarkUnderNav());
    };
    onScroll();
    const id = window.setTimeout(onScroll, 50); // after lazy page content mounts
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [location.pathname]);

  useEffect(() => setOpen(false), [location.pathname]);

  const dark = overDark && !open;

  return (
    <header
      className={`fixed top-0 inset-x-0 z-50 transition-colors duration-300 ${
        open
          ? 'bg-white border-b border-line'
          : !scrolled
            ? 'bg-transparent border-b border-transparent'
            : dark
              ? 'bg-suite/75 backdrop-blur-md border-b border-white/10'
              : 'bg-white/85 backdrop-blur-md border-b border-line'
      }`}
    >
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8 h-[64px] flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5" aria-label="Velnox home">
          <BrandMark size={28} tone={dark ? 'light' : 'dark'} />
          <span className={`font-display text-[20px] font-semibold tracking-[-0.03em] ${dark ? 'text-white' : 'text-ink'}`}>
            Velnox
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-1" aria-label="Main">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                `px-3 py-2 rounded-full text-[14.5px] transition-colors ${
                  dark
                    ? isActive ? 'text-white' : 'text-white/70 hover:text-white'
                    : isActive ? 'text-ink bg-paper-2' : 'text-ink/70 hover:text-ink'
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-2">
          {isAuthenticated ? (
            <Link to="/dashboard" className="mk-btn mk-btn-ink">Open the app</Link>
          ) : (
            <>
              <Link to="/login" className={`px-3 py-2 text-[14.5px] ${dark ? 'text-white/80 hover:text-white' : 'text-ink/75 hover:text-ink'}`}>
                Sign in
              </Link>
              <Link to="/signup" className={`mk-btn ${dark ? 'mk-btn-light' : 'mk-btn-ink'}`}>Start free</Link>
            </>
          )}
        </div>

        <button
          type="button"
          className={`md:hidden p-2 -mr-2 ${dark ? 'text-white' : 'text-ink'}`}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? 'Close menu' : 'Open menu'}
        >
          {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="md:hidden overflow-hidden bg-white border-t border-line"
          >
            <div className="px-5 py-4 flex flex-col">
              {LINKS.map((l) => (
                <NavLink key={l.to} to={l.to} className="py-3 font-display text-[24px] font-semibold tracking-[-0.02em] text-ink border-b border-line/70">
                  {l.label}
                </NavLink>
              ))}
              <div className="grid grid-cols-2 gap-2 pt-5">
                {isAuthenticated ? (
                  <Link to="/dashboard" className="mk-btn mk-btn-ink col-span-2">Open the app</Link>
                ) : (
                  <>
                    <Link to="/login" className="mk-btn mk-btn-line">Sign in</Link>
                    <Link to="/signup" className="mk-btn mk-btn-ink">Start free</Link>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};

const Footer = () => (
  <footer data-nav-dark className="bg-suite text-white/70">
    <div className="mx-auto max-w-[1240px] px-5 sm:px-8 pt-16 pb-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-10">
        <div className="max-w-[420px]">
          <div className="flex items-center gap-2.5">
            <BrandMark size={30} tone="light" />
            <span className="font-display text-[22px] font-semibold tracking-[-0.03em] text-white">Velnox</span>
          </div>
          <p className="mt-4 text-[15px] leading-relaxed">
            Tasks, reviews and client revisions for video and design studios.
          </p>
        </div>
        <nav className="grid grid-cols-2 sm:grid-cols-3 gap-x-12 gap-y-3 text-[14.5px]" aria-label="Footer">
          <Link className="hover:text-white" to="/problem">The problem</Link>
          <Link className="hover:text-white" to="/solution">How it works</Link>
          <Link className="hover:text-white" to="/product">Get Velnox</Link>
          <Link className="hover:text-white" to="/pricing">Pricing</Link>
          <Link className="hover:text-white" to="/login">Sign in</Link>
          <Link className="hover:text-white" to="/signup">Create an account</Link>
        </nav>
      </div>
      <div className="mt-14 pt-6 border-t border-white/10 text-[13px] text-white/40 flex flex-col sm:flex-row justify-between gap-2">
        <span>© {new Date().getFullYear()} Velnox</span>
        <span>Made for studios that ship every week.</span>
      </div>
    </div>
  </footer>
);

// Public site shell.
export const MarketingLayout = ({ children, footer = true }) => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="mk min-h-screen bg-white text-ink">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] mk-btn mk-btn-ink">
          Skip to content
        </a>
        <Nav />
        <main id="main">{children}</main>
        {footer && <Footer />}
      </div>
    </MotionConfig>
  );
};

export default MarketingLayout;
