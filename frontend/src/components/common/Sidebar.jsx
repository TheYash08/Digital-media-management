import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import BrandMark from './BrandMark';
import StorageMeter from './StorageMeter';
import { navFor, isHere, isInside } from './navigation';

export const Sidebar = () => {
  const auth = useAuth();
  const location = useLocation();
  const { pathname } = location;
  const slim = isInside(location);
  const lead = auth.isOwner || auth.isManager;

  return (
    <aside className={`dark hidden lg:flex flex-col ${slim ? 'w-16 z-40' : 'w-[216px]'} shrink-0 bg-[#09080E] border-r border-line text-white h-dvh sticky top-0 select-none`}>
      <div className={`h-14 flex items-center ${slim ? 'justify-center' : 'pl-4 pr-3'}`}>
        <Link to={lead ? '/dashboard' : '/tasks'} className="flex items-center gap-2.5 rounded-lg">
          <BrandMark size={24} tone="light" />
          <span className={slim ? 'sr-only' : 'font-semibold text-section tracking-[-0.03em]'}>Velnox</span>
        </Link>
      </div>

      <nav aria-label="Main" className="px-2.5 pt-3 space-y-0.5">
        {navFor(auth).map((item) => {
          const on = isHere(item, pathname);
          return (
            <Link key={item.to} to={item.to} aria-current={on ? 'page' : undefined}
              className={`group/nav relative flex items-center gap-3 h-10 ${slim ? 'justify-center' : 'px-3'} rounded-lg text-read transition-colors duration-150 ${on ? 'text-white font-semibold' : 'text-mute-dark hover:text-white hover:bg-white/[0.06]'}`}>
              {on && (
                <motion.span layoutId="nav-here" aria-hidden="true" transition={{ type: 'tween', duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
                  className="absolute inset-0 rounded-lg bg-purple" />
              )}
              <item.icon className="relative w-[18px] h-[18px] shrink-0" strokeWidth={on ? 2.1 : 1.8} aria-hidden="true" />
              {slim
                ? <span className="absolute left-full ml-3 h-8 px-3 flex items-center rounded-lg bg-ink-4 text-white text-small font-semibold whitespace-nowrap pointer-events-none opacity-0 group-hover/nav:opacity-100 group-focus-visible/nav:opacity-100 transition-opacity">{item.label}</span>
                : <span className="relative truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>
      <StorageMeter slim={slim} isOwner={auth.isOwner} />
    </aside>
  );
};

export default Sidebar;
