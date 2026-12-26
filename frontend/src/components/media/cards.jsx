import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownUp, Check, ChevronDown, FolderClosed, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DropMenu } from '../ui/menu';
import CoverArt from './CoverArt';

// The parts Files and Reviews are both made of.

export const COVER_GRID = 'grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(232px,1fr))] gap-3 sm:gap-5';
export const CARD_GRID = 'grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(204px,1fr))] gap-3 sm:gap-4';

// A client or a project: its picture, its name on the picture, and when it
// last changed. The whole card opens it.
export const CoverCard = ({ to, onClick, name, sub, foot, image, menu }) => {
  const Tag = to ? Link : 'button';
  return (
    <li className="group relative rounded-2xl bg-ink-3 p-1.5 transition-colors duration-150 hover:bg-ink-4">
      <Tag {...(to ? { to } : { type: 'button', onClick })} className="block w-full text-left rounded-xl text-white">
        <span className="dark block relative aspect-square rounded-[14px] overflow-hidden bg-black">
          <span className="absolute inset-0 transition-transform duration-300 ease-out group-hover:scale-[1.03]">{image || <CoverArt name={name} />}</span>
          <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 via-35% to-transparent to-65%" aria-hidden="true" />
          <span className="absolute inset-x-3 sm:inset-x-4 bottom-3 sm:bottom-3.5">
            <span className="block text-section font-semibold leading-[22px] line-clamp-2 break-words tracking-[-0.015em]">{name}</span>
            {sub && <span className="block truncate text-small text-white/75">{sub}</span>}
          </span>
        </span>
        <span className={cn('flex items-center h-10 pointer-coarse:h-11 pl-2.5 text-small text-mute-dark', menu ? 'pr-10' : 'pr-2')}><span className="truncate">{foot}</span></span>
      </Tag>
      {menu && <DropMenu label={`More for ${name}`} items={menu} width="w-48" side="top" className="!absolute right-1.5 bottom-1.5" />}
    </li>
  );
};

export const NewCard = ({ label, onClick }) => (
  <li>
    <button type="button" onClick={onClick} className="group w-full h-full min-h-[180px] rounded-2xl bg-ink-3 hover:bg-ink-4 transition-colors flex flex-col items-center justify-center gap-4 text-body font-semibold text-mute hover:text-ink">
      <span className="w-14 h-14 rounded-full bg-ink-4 group-hover:bg-purple text-ink group-hover:text-white flex items-center justify-center transition-colors"><Plus className="w-5 h-5" aria-hidden="true" /></span>
      {label}
    </button>
  </li>
);

export const CoverSkeleton = ({ count = 4 }) => [...Array(count)].map((_, i) => <li key={i} className="rounded-2xl bg-ink-3 animate-pulse"><div className="aspect-square" /><div className="h-[52px]" /></li>);

// A folder with the first pictures inside it on the front. `previews` are
// ready-made thumbnails, newest first; up to three are shown.
export const FolderCard = ({ to, onClick, name, count, previews = [], menu, target = false, className, ...drag }) => {
  const Tag = to ? Link : 'button';
  const shown = previews.slice(0, 3);
  const cell = 'relative block overflow-hidden bg-ink-4 [&>*]:!absolute [&>*]:!inset-0 [&>*]:!w-full [&>*]:!h-full [&>*]:!aspect-auto @container';
  return (
    <li {...drag} className={cn('group/folder relative pt-2.5 transition-transform duration-150', target && '-translate-y-1 scale-[1.03] z-10', className)}>
      <span aria-hidden="true" className={cn('absolute top-0 left-0 h-6 w-[42%] rounded-t-xl transition-colors', target ? 'bg-purple' : 'bg-ink-3 group-hover/folder:bg-ink-4')} />
      <div className={cn('relative rounded-xl rounded-tl-none p-1.5 transition-colors', target ? 'bg-purple text-white' : 'bg-ink-3 group-hover/folder:bg-ink-4')}>
        <Tag {...(to ? { to, draggable: false } : { type: 'button', onClick })} className="block w-full text-left rounded-lg">
          <span className={cn('grid gap-1 aspect-[16/10] rounded-lg overflow-hidden', shown.length > 1 && 'grid-cols-[1.65fr_1fr]', shown.length > 2 && 'grid-rows-2')}>
            {shown.length ? shown.map((p, i) => <span key={i} className={cn(cell, shown.length > 2 && i === 0 && 'row-span-2')}>{p}</span>) : (
              <span className={cn('flex items-center justify-center', target ? 'bg-white/15' : 'bg-ink-4 text-mute-dark')}><FolderClosed className="w-7 h-7" strokeWidth={1.5} aria-hidden="true" /></span>
            )}
          </span>
          <span className="block px-2 pt-2.5 truncate text-body font-semibold">{name}</span>
          <span className={cn('flex items-center h-9 pointer-coarse:h-10 pl-2 pr-10 text-small', target ? 'text-white/85' : 'text-mute-dark')}><span className="truncate">{count}</span></span>
        </Tag>
        {menu && !target && <DropMenu label={`More for ${name}`} items={menu} width="w-44" side="top" className="!absolute right-1 bottom-1" />}
      </div>
    </li>
  );
};

// "3 folders" with a fold arrow, and an optional box that selects everything.
export const GroupHead = ({ title, note, open, onToggle, checked, onCheck, checkLabel }) => (
  <div className="flex items-center gap-1 h-10 -ml-1.5">
    {onCheck && (
      <button type="button" role="checkbox" aria-checked={checked} aria-label={checkLabel} onClick={onCheck} className="w-8 h-9 pointer-coarse:w-11 pointer-coarse:h-11 flex items-center justify-center rounded-lg">
        <span className={cn('w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center transition-colors', checked === true ? 'bg-purple border-purple text-white' : checked === 'mixed' ? 'bg-purple border-purple' : 'border-ink/40 hover:border-ink')}>
          {checked === true && <Check className="w-3 h-3" strokeWidth={3.5} aria-hidden="true" />}
          {checked === 'mixed' && <span className="w-2 h-0.5 rounded bg-[#fff]" aria-hidden="true" />}
        </span>
      </button>
    )}
    <h2 className="text-body font-normal tracking-normal">
      <button type="button" onClick={onToggle} aria-expanded={open} className="inline-flex items-center gap-2 h-9 px-1.5 rounded-lg text-ink">
        <ChevronDown className={cn('w-4 h-4 text-mute transition-transform duration-150', !open && '-rotate-90')} aria-hidden="true" />
        {title}{note && <span className="num text-mute">{note}</span>}
      </button>
    </h2>
  </div>
);

// "Sorted by Name": says what it's set to, and opens a menu to change it.
export const ToolMenu = ({ icon: Icon = ArrowDownUp, lead, options, value, onChange, align = 'left' }) => (
  <DropMenu label={lead} align={align} width="w-52"
    trigger={(
      <button type="button" aria-label={`${lead} ${options[value]}`} className="inline-flex items-center gap-2 h-9 pointer-coarse:h-11 px-2.5 rounded-full text-body text-ink hover:bg-mist whitespace-nowrap transition-colors">
        <Icon className="w-4 h-4" aria-hidden="true" /><span className="max-md:hidden">{lead}</span><span className="max-md:hidden text-mute">{options[value]}</span>
      </button>
    )}
    items={Object.entries(options).map(([id, label]) => ({ label, icon: value === id ? Check : undefined, onClick: () => onChange(id) }))} />
);

// The page frame of a media screen: a side panel on computers, then a header,
// a slim toolbar and the scrolling area.
export const MediaPage = ({ side, title, lead, path, actions, tools, children, bodyProps, className, ...rest }) => (
  <div className={cn('lg:h-full flex relative', className)} {...rest}>
    {side && <div className="hidden lg:flex flex-col w-[252px] shrink-0 bg-ink-2 border-r border-line">{side}</div>}
    <section className="@container flex-1 min-w-0 flex flex-col">
      <div className="shrink-0 px-4 sm:px-6 pt-4 lg:pt-5">
        {path}
        <div className="flex items-center gap-2 min-h-11">
          {lead}
          <h1 className="page-title flex-1 min-w-0 line-clamp-2 break-words max-sm:!text-[22px] max-sm:!leading-[26px]">{title}</h1>
          {actions}
        </div>
      </div>
      {tools && <div className="shrink-0 mt-3 mx-4 sm:mx-6 pb-3 flex items-center gap-1 sm:gap-2 border-b border-line">{tools}</div>}
      <div {...bodyProps} className="flex-1 lg:min-h-0 lg:overflow-y-auto px-4 sm:px-6 pt-4 pb-28">{children}</div>
    </section>
  </div>
);
