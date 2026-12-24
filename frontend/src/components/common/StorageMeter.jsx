import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertCircle, HardDrive } from 'lucide-react';
import { levelOf, sizeText, useStorage } from '../../services/storageService';

export const StorageBar = ({ used, limit, className = '' }) => (
  <span className={`block rounded-full overflow-hidden bg-purple/20 ${className}`} aria-hidden="true">
    <span className="block h-full rounded-full bg-purple transition-[width] duration-500" style={{ width: `${used > 0 ? Math.min(100, Math.max(1.5, (used / limit) * 100)) : 0}%` }} />
  </span>
);

const WORDS = { ok: 'Storage', near: 'Storage nearly full', full: 'Storage full' };

// At the foot of the sidebar, for everyone. Owners can open the Storage page.
export const StorageMeter = ({ slim, isOwner }) => {
  const usage = useStorage();
  const { pathname } = useLocation();
  if (!usage || (slim && !isOwner)) return null;
  const level = levelOf(usage);
  const amount = `${sizeText(usage.used)} of ${sizeText(usage.limit)}`;
  const Icon = level === 'ok' ? HardDrive : AlertCircle;
  const Tag = isOwner ? Link : 'div';
  const here = pathname === '/storage';
  return (
    <Tag {...(isOwner ? { to: '/storage', 'aria-current': here ? 'page' : undefined } : {})}
      className={`group/nav relative block mt-auto mb-3 rounded-lg ${slim ? 'mx-2.5 h-10 flex items-center justify-center' : 'mx-2.5 px-3 py-2.5'} ${isOwner ? 'transition-colors hover:bg-white/[0.06]' : ''} ${here ? 'bg-white/[0.08]' : ''}`}>
      {slim ? (
        <>
          <Icon className={`w-[18px] h-[18px] ${level === 'ok' ? 'text-mute-dark' : 'text-bad'}`} strokeWidth={1.8} aria-hidden="true" />
          <span className="absolute left-full ml-3 h-8 px-3 flex items-center rounded-lg bg-ink-4 text-white text-small font-semibold whitespace-nowrap pointer-events-none opacity-0 group-hover/nav:opacity-100 group-focus-visible/nav:opacity-100 transition-opacity">{WORDS[level]}, {amount}</span>
        </>
      ) : (
        <>
          <span className={`flex items-center gap-2 text-small font-semibold ${level === 'ok' ? 'text-mute-dark' : 'text-white'}`}><Icon className={`w-4 h-4 shrink-0 ${level === 'ok' ? '' : 'text-bad'}`} aria-hidden="true" />{WORDS[level]}</span>
          <StorageBar {...usage} className="mt-2 h-1.5" />
          <span className="num block mt-1.5 text-small text-mute-dark">{amount} used</span>
        </>
      )}
    </Tag>
  );
};

export default StorageMeter;
