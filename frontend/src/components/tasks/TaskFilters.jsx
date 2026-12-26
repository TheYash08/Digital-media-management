import React, { useEffect, useRef, useState } from 'react';
import { ListFilter, X } from 'lucide-react';
import { TASK_STATUSES } from '../../utils/formatters';
import { DATE_FIELDS, formatDay } from '../../utils/taskDateFilter';
import { monthOptions } from '../../utils/taskSheets';
import { monthLabel } from '../../services/peopleService';

const DEPARTMENT_NAMES = { video_editing: 'Video editing', graphic_design: 'Graphic design', motion_graphics: 'Motion graphics' };
export const EMPTY_FILTERS = { search: '', status: '', urgency: '', type: '', clientId: '', date: '', month: '', dateBy: 'due' };

// Everything you can narrow by sits behind one button; what is on shows as
// chips you can take off one by one.
export const FilterButton = ({ filters, setFilter, clients, showClients, showMonth = true, compact = false }) => {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const pick = (key, label, options) => (
    <label className="block text-small text-mute">{label}
      <select value={filters[key]} onChange={(e) => setFilter({ [key]: e.target.value })} className="field mt-1 cursor-pointer">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  return (
    <div ref={box} className="relative" onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus(); } }}>
      <button ref={button} type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="Filter" className={`btn-line btn-sm ${compact ? 'max-sm:!px-3' : ''}`}><ListFilter className="w-4 h-4" /><span className={compact ? 'max-sm:hidden' : ''}> Filter</span></button>
      {open && (
        <div className="menu absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 z-40 w-80 !p-4 space-y-3" style={{ transformOrigin: "top" }} role="group" aria-label="Filter tasks">
          {pick('status', 'Status', [['', 'Any'], ...Object.values(TASK_STATUSES).map((s) => [s.key, s.label])])}
          {showClients && pick('clientId', 'Client', [['', 'Any'], ...clients.map((c) => [c.id, c.name]), ['none', 'No client (internal)']])}
          {pick('type', 'Department', [['', 'Any'], ...Object.entries(DEPARTMENT_NAMES)])}
          {pick('dateBy', 'Date', DATE_FIELDS.map((f) => [f.value, f.label]))}
          {/* One day or a whole month, not both. */}
          <div className={showMonth ? 'grid grid-cols-2 gap-2' : ''}>
            {showMonth && (
              <label className="block text-small text-mute">Month
                <select value={filters.month} onChange={(e) => setFilter({ month: e.target.value, date: '' })} className="field mt-1 cursor-pointer">
                  <option value="">Any</option>{monthOptions(filters.month).map(([m, l]) => <option key={m} value={m}>{l}</option>)}
                </select>
              </label>
            )}
            <label className="block text-small text-mute">Day
              <input type="date" value={filters.date} onChange={(e) => setFilter({ date: e.target.value, month: '' })} className="field mt-1 !px-2" />
            </label>
          </div>
          <label className="flex items-center gap-2.5 min-h-9 text-body cursor-pointer">
            <input type="checkbox" checked={filters.urgency === 'high'} onChange={(e) => setFilter({ urgency: e.target.checked ? 'high' : '' })} className="w-4 h-4 accent-purple" /> Urgent only
          </label>
        </div>
      )}
    </div>
  );
};

export const FilterChips = ({ filters, setFilter, clients, onClear }) => {
  const status = Object.values(TASK_STATUSES).find((s) => s.key === filters.status);
  const chips = [
    filters.search && ['search', `“${filters.search}”`],
    status && ['status', status.label],
    filters.clientId && ['clientId', filters.clientId === 'none' ? 'No client' : clients.find((c) => c.id === filters.clientId)?.name || 'Client'],
    filters.type && ['type', DEPARTMENT_NAMES[filters.type] || filters.type],
    filters.urgency && ['urgency', filters.urgency === 'high' ? 'Urgent' : `${filters.urgency} priority`],
    filters.month && ['month', `${filters.dateBy === 'added' ? 'Added' : 'Due'} in ${monthLabel(filters.month)}`],
    filters.date && ['date', `${filters.dateBy === 'added' ? 'Added' : 'Due'} ${formatDay(filters.date)}`]
  ].filter(Boolean);
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 animate-fade-in">
      {chips.map(([key, label]) => (
        <button key={key} type="button" onClick={() => setFilter({ [key]: '' })} aria-label={`Remove filter: ${label}`}
          className="inline-flex items-center gap-1.5 h-8 pointer-coarse:h-11 pl-3 pr-2 rounded-full bg-purple-soft text-purple-deep text-small font-semibold hover:bg-purple hover:text-white transition-colors max-w-[260px]">
          <span className="truncate">{label}</span><X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </button>
      ))}
      {chips.length > 1 && <button type="button" onClick={onClear} className="btn-quiet btn-sm">Clear all</button>}
    </div>
  );
};
