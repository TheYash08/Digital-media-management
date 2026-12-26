import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { monthKey, monthLabel, shiftMonth } from '../../services/peopleService';
import { dayOf } from '../../utils/sheet';
import { daysOf, longDay } from './calendarUtils';

export const MonthSwitch = ({ month, onChange }) => (
  <div className="flex items-center gap-1">
    <h1 className="page-title mr-1 whitespace-nowrap" aria-live="polite">{monthLabel(month)}</h1>
    <button type="button" onClick={() => onChange(shiftMonth(month, -1))} className="btn-icon" aria-label="Previous month"><ChevronLeft className="w-5 h-5" /></button>
    <button type="button" onClick={() => onChange(shiftMonth(month, 1))} className="btn-icon" aria-label="Next month"><ChevronRight className="w-5 h-5" /></button>
    {month !== monthKey() && <button type="button" onClick={() => onChange(monthKey())} className="btn-quiet btn-sm">Today</button>}
  </div>
);

const DRAG = 'application/x-velnox-post';
export const draggable = (id) => ({ draggable: true, onDragStart: (e) => { e.dataTransfer.setData(DRAG, id); e.dataTransfer.effectAllowed = 'move'; } });
// Somewhere a card can be dropped. onDrop gets the post's id.
export const DropZone = ({ onDrop, className, children, as: Tag = 'div', ...rest }) => {
  const [over, setOver] = useState(false);
  const ours = (e) => onDrop && e.dataTransfer.types.includes(DRAG);
  return (
    <Tag {...rest} data-over={over || undefined}
      onDragOver={(e) => { if (ours(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!over) setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={(e) => { if (!ours(e)) return; e.preventDefault(); setOver(false); onDrop(e.dataTransfer.getData(DRAG)); }}
      className={cn(className, over && 'bg-purple-soft ring-2 ring-inset ring-purple')}>{children}</Tag>
  );
};

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// A month as a grid; on phones, a list of the days that have something.
export const MonthGrid = ({ month, posts, card, onMove, onAdd, empty }) => {
  const days = useMemo(() => daysOf(month), [month]);
  const by = useMemo(() => {
    const m = new Map();
    posts.forEach((p) => m.set(p.publishOn, [...(m.get(p.publishOn) || []), p]));
    return m;
  }, [posts]);
  const today = dayOf(new Date());
  const listed = days.filter((d) => d.startsWith(month) && by.has(d));
  return (
    <>
      <div className="max-md:hidden border-l border-t border-line" role="grid" aria-label={monthLabel(month)}>
        <div role="row" className="grid grid-cols-7">{WEEK.map((w) => <div key={w} role="columnheader" className="px-2.5 py-2 text-small text-mute border-r border-b border-line">{w}</div>)}</div>
        {Array.from({ length: days.length / 7 }, (_, w) => (
          <div key={days[w * 7]} role="row" className="grid grid-cols-7">
            {days.slice(w * 7, w * 7 + 7).map((d) => {
              const inside = d.startsWith(month);
              return (
                <DropZone key={d} role="gridcell" aria-label={longDay(d)} onDrop={onMove && ((id) => onMove(id, d))} className={cn('group/day relative min-w-0 min-h-[116px] p-1.5 pt-0 border-r border-b border-line', !inside && 'bg-mist/50')}>
                  <div className="flex items-center justify-between h-8 pl-1">
                    <span className={cn('num text-small', d === today ? 'min-w-6 h-6 px-1.5 rounded-full bg-purple text-white font-semibold flex items-center justify-center -ml-1' : inside ? 'text-ink' : 'text-faint')}>{Number(d.slice(8))}{d === today && <span className="sr-only"> (today)</span>}</span>
                    {onAdd && <button type="button" onClick={() => onAdd(d)} aria-label={`New post on ${longDay(d)}`} title="New post" className="w-7 h-7 rounded-md flex items-center justify-center text-mute hover:text-ink hover:bg-mist opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100"><Plus className="w-4 h-4" /></button>}
                  </div>
                  <div className="space-y-1.5">{(by.get(d) || []).map(card)}</div>
                </DropZone>
              );
            })}
          </div>
        ))}
      </div>
      <div className="md:hidden space-y-6">
        {listed.length === 0 && empty}
        {listed.map((d) => (
          <section key={d} aria-label={longDay(d)}>
            <h2 className={cn('mb-2 text-body font-semibold', d === today && 'text-purple-deep')}>{longDay(d)}{d === today && ', today'}</h2>
            <div className="space-y-2">{by.get(d).map(card)}</div>
          </section>
        ))}
      </div>
    </>
  );
};

export default MonthGrid;
