import React, { useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, PanelRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DropMenu } from '../ui/menu';
import SlideTabs from '../ui/tabs';
import { remember, remembered } from './reviewUtils';

// The dark room a video is reviewed in. It covers the whole window: a top bar,
// then whatever is being watched. Windows and messages go outside of it.
export const Room = ({ children }) => (
  <div className="room dark h-dvh overflow-y-auto flex flex-col bg-ink text-white">{children}</div>
);

export const RoomBar = ({ back, onBack, backLabel, mark, title, sub, children }) => (
  <header className="h-14 shrink-0 pl-2 pr-3 flex items-center gap-2 sm:gap-3 border-b border-line-dark">
    {back && <Link to={back} aria-label={backLabel} title={backLabel} className="btn-icon"><ArrowLeft className="w-5 h-5" /></Link>}
    {onBack && <button type="button" onClick={onBack} aria-label={backLabel} title={backLabel} className="btn-icon"><ArrowLeft className="w-5 h-5" /></button>}
    {mark}
    <div className="min-w-0">
      <h1 className="text-read truncate">{title}</h1>
      {sub && <div className="max-sm:hidden -mt-0.5 text-small text-mute-dark truncate">{sub}</div>}
    </div>
    {children}
  </header>
);

// Goes to the video before or after this one in its folder. at: { position, total, prev, next }
export const Stepper = ({ at, onGo }) => (!at || at.total < 2 ? null : (
  <nav aria-label="Videos in this folder" className="max-md:hidden shrink-0 flex items-center text-small text-mute-dark">
    <button type="button" onClick={() => onGo(at.prev)} disabled={!at.prev} aria-label="Previous video" title="Previous video" className="btn-icon"><ChevronLeft className="w-[18px] h-[18px]" /></button>
    <span className="num whitespace-nowrap">{at.position} of {at.total}</span>
    <button type="button" onClick={() => onGo(at.next)} disabled={!at.next} aria-label="Next video" title="Next video" className="btn-icon"><ChevronRight className="w-[18px] h-[18px]" /></button>
  </nav>
));

// Whether the side panel is open on wide screens. Remembered on this device.
export const usePanel = () => {
  const [open, setOpen] = useState(() => remembered('velnox_review_panel', 'open') === 'open');
  return [open, (next) => { setOpen(next); remember('velnox_review_panel', next ? 'open' : 'closed'); }];
};
export const PanelToggle = ({ open, onChange }) => (
  <button type="button" onClick={() => onChange(!open)} aria-pressed={open} aria-label={open ? 'Hide comments' : 'Show comments'} title={open ? 'Hide comments' : 'Show comments'} className={`btn-icon !hidden side:!inline-flex ${open ? '!text-purple-bright' : ''}`}><PanelRight className="w-[18px] h-[18px]" /></button>
);

const decided = { approved: 'Approved', changes_requested: 'Changes asked' };

// Up to three versions sit side by side; more go into a menu, as on phones.
export const VersionSwitch = ({ assets, value, onChange }) => {
  if (!assets.length) return null;
  const at = assets.find((a) => a.id === value) || assets[assets.length - 1];
  const few = assets.length > 1 && assets.length < 4;
  return (
    <>
      {few && <SlideTabs dark look="pill" label="Version" className="max-md:hidden shrink-0" value={at.id} onChange={onChange}
        tabs={assets.map((a) => ({ id: a.id, label: `v${a.version}`, name: `Version ${a.version}${decided[a.decision] ? `, ${decided[a.decision].toLowerCase()}` : ''}` }))} />}
      <DropMenu label="Version" align="left" className={`shrink-0 ${few ? 'md:hidden' : ''}`} width="w-52" trigger={<button type="button" className="btn-glass btn-sm" aria-label={`Version ${at.version}. Change version`}>v{at.version}{assets.length > 1 && <ChevronDown className="w-4 h-4 -mr-1" />}</button>}
        items={[...assets].reverse().map((a, i) => ({ label: `Version ${a.version}`, hint: [i === 0 && 'Latest', decided[a.decision]].filter(Boolean).join(', '), icon: a.id === at.id ? Check : undefined, onClick: () => onChange(a.id) }))} />
    </>
  );
};

export const RoomMessage = ({ title, children }) => (
  <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
    {title && <h2 className="text-section">{title}</h2>}
    <div className="mt-1 text-body text-mute-dark max-w-sm">{children}</div>
  </div>
);

export const RoomLoading = ({ label }) => (
  <div className="flex-1 flex items-center justify-center" role="status" aria-label={label}><span className="w-8 h-8 rounded-full border-2 border-white/20 border-t-purple-bright animate-spin" /></div>
);
