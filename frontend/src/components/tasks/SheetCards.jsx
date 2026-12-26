import React, { useCallback, useEffect, useState } from 'react';
import { format, isThisYear, isToday, isYesterday } from 'date-fns';
import { LayoutGrid, Pencil, Plus, Rows3, Search, Table2, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DropMenu } from '../ui/menu';
import EmptyState from '../common/EmptyState';
import SlideTabs from '../ui/tabs';
import { ToolMenu } from '../media/cards';
import taskService from '../../services/taskService';
import { getStatusConfig } from '../../utils/formatters';

// Sheets as cards with a small picture of their first rows, or as a list.

const LAYOUT_KEY = 'velnox_sheets_layout';
export const useSheetLayout = () => {
  const [layout, set] = useState(() => { try { return localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'cards'; } catch { return 'cards'; } });
  return [layout, (v) => { set(v); try { localStorage.setItem(LAYOUT_KEY, v); } catch { /* private window */ } }];
};
export const LayoutSwitch = ({ value, onChange }) => <SlideTabs look="pill" label="Show sheets as" value={value} onChange={onChange} tabs={[{ id: 'cards', name: 'Cards', icon: LayoutGrid }, { id: 'list', name: 'List of sheets', icon: Rows3 }]} />;

const SORTS = { opened: 'last opened', name: 'name', most: 'most tasks' };
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const byMonth = (a, b) => (a.month || '').localeCompare(b.month || '') || byName(a, b);
const sorters = {
  opened: (a, b) => (b.openedAt || '').localeCompare(a.openedAt || '') || byMonth(a, b),
  name: byName,
  most: (a, b) => b.tasks - a.tasks || byMonth(a, b)
};
export const SheetSort = ({ value, onChange }) => <ToolMenu lead="Sorted by" options={SORTS} value={value} onChange={onChange} align="right" />;

const day = (iso) => { const d = new Date(iso); return isToday(d) ? 'today' : isYesterday(d) ? 'yesterday' : format(d, isThisYear(d) ? 'd MMM' : 'd MMM yyyy'); };
const opened = (c) => (c.openedAt ? `Opened ${day(c.openedAt)}` : 'Not opened yet');
const count = (n) => (n ? `${n} task${n === 1 ? '' : 's'}` : 'No tasks');
export const ownerOf = (c) => c.clientName || (c.place === 'none' ? 'General' : 'Every client');

// The first rows, too small to read closely: it is there to be recognised.
// Phones only have room for the name and the status.
const COLS = [['title', 'Task', '2.2fr'], ['assignee', 'Assignee', '1.2fr'], ['status', 'Status', '1.2fr'], ['due', 'Due', '0.8fr']];
const LINES = 9;
const Preview = ({ card }) => {
  const cols = COLS.filter(([id]) => card.columns.includes(id));
  const small = cols.filter(([id]) => id === 'title' || id === 'status');
  const style = { '--wide': cols.map((c) => c[2]).join(' '), '--small': small.length > 1 ? '1.6fr 1fr' : '1fr' };
  const line = 'grid grid-cols-[var(--small)] sm:grid-cols-[var(--wide)]';
  const hide = (id) => (id === 'assignee' || id === 'due' ? 'max-sm:hidden' : '');
  const cell = 'px-1.5 truncate border-r border-line/70 last:border-r-0';
  return (
    <span aria-hidden="true" className="block h-full bg-white text-[8px] leading-[15px] text-ink">
      <span style={style} className={cn(line, 'bg-purple text-[#fff] font-semibold leading-[17px]')}>{cols.map(([id, label]) => <span key={id} className={cn('px-1.5 truncate', hide(id))}>{label}</span>)}</span>
      {[...Array(LINES)].map((_, i) => {
        const r = card.rows[i];
        const s = r && getStatusConfig(r.status);
        const text = r ? { title: r.title, assignee: r.assignee, status: s.label, due: r.due && format(new Date(r.due), 'd MMM') } : {};
        return <span key={i} style={style} className={cn(line, 'h-4 border-b border-line/70')}>{cols.map(([id]) => <span key={id} className={cn(cell, hide(id), id === 'title' ? 'font-semibold' : id === 'status' ? s?.badgeClass : 'text-mute')}>{text[id]}</span>)}</span>;
      })}
    </span>
  );
};

const menuOf = (c, { lead, onRename, onDelete }) => (lead && c.id ? [
  { label: 'Rename', icon: Pencil, onClick: () => onRename(c) },
  'line', { label: 'Delete sheet', hint: 'Its tasks stay', icon: Trash2, danger: true, onClick: () => onDelete(c) }
] : []);
const Mark = ({ className }) => <span aria-hidden="true" className={cn('shrink-0 w-5 h-5 rounded-[5px] bg-purple text-[#fff] flex items-center justify-center', className)}><Table2 className="w-3 h-3" /></span>;

const Card = ({ card, name, sub, menu, onOpen }) => (
  <li className="group relative rounded-xl border border-line bg-white hover:border-purple focus-within:border-purple transition-colors">
    <button type="button" onClick={onOpen} className="block w-full text-left rounded-xl">
      <span className="block h-[161px] overflow-hidden rounded-t-[11px] border-b border-line"><Preview card={card} /></span>
      <span className="block px-3 pt-2.5 truncate text-read font-semibold text-ink">{name}</span>
      <span className="flex items-center gap-2 h-10 pointer-coarse:h-11 pl-3 pr-11 text-small text-mute"><Mark /><span className="truncate">{sub}</span></span>
    </button>
    <DropMenu label={`More for ${name}`} items={menu} width="w-48" side="top" className="!absolute right-1 bottom-0.5" />
  </li>
);

const GRID = 'grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(232px,1fr))] gap-3 sm:gap-4';

// place: '' for the sheets of every client. sheets: the ones the page knows
// about; when they change, the cards are read again.
export const SheetCards = ({ place = '', allName, sheets, layout, sort, query = '', client = '', lead, onOpen, onNew, onRename, onDelete }) => {
  const [cards, setCards] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    let alive = true;
    taskService.getSheetCards(place).then((r) => { if (alive) { setCards(r.cards || []); setError(''); } }).catch((err) => { if (alive) setError(err.message || 'The sheets did not load.'); });
    return () => { alive = false; };
  }, [place]);
  const known = sheets.map((s) => `${s.id} ${s.name}`).join('|');
  useEffect(() => load(), [load, known]);

  const q = query.trim().toLowerCase();
  const all = place && cards?.find((c) => !c.id); // everything the client has always comes first
  const shown = (cards || []).filter((c) => c.id && (!client || c.place === client) && (!q || `${c.name} ${ownerOf(c)}`.toLowerCase().includes(q))).sort(sorters[sort]);
  const list = all ? [all, ...shown] : shown;
  const nameOf = (c) => (c.id ? c.name : allName);
  const about = (c) => <>{place ? count(c.tasks) : ownerOf(c)}{c.id && <span className={layout === 'cards' ? 'max-sm:sr-only' : ''}>, {opened(c).toLowerCase()}</span>}</>;
  const actions = { lead, onRename, onDelete };

  return (
    <>
      {error && <div className="mb-4 p-4 rounded-xl border border-bad/30 flex flex-wrap items-center justify-between gap-3" role="alert"><p className="text-body text-ink">{error}</p><button type="button" onClick={load} className="btn-line btn-sm">Try again</button></div>}
      {layout === 'cards' ? (
        <ul className={GRID} aria-label="Sheets">
          {!cards && !error && [...Array(4)].map((_, i) => <li key={i} className="h-[236px] rounded-xl bg-mist animate-pulse" />)}
          {list.map((c) => <Card key={c.id} card={c} name={nameOf(c)} sub={about(c)} menu={menuOf(c, actions)} onOpen={() => onOpen(c)} />)}
          {cards && lead && !q && (
            <li>
              <button type="button" onClick={onNew} className="group w-full h-full min-h-[236px] rounded-xl border border-dashed border-line-strong hover:border-purple transition-colors flex flex-col items-center justify-center gap-3 text-body font-semibold text-mute hover:text-ink">
                <span className="w-12 h-12 rounded-full bg-mist group-hover:bg-purple group-hover:text-[#fff] flex items-center justify-center transition-colors"><Plus className="w-5 h-5" aria-hidden="true" /></span>New sheet
              </button>
            </li>
          )}
        </ul>
      ) : (
        <>
          {!cards && !error && <div className="space-y-2 animate-pulse">{[...Array(4)].map((_, i) => <div key={i} className="h-12 rounded-lg bg-mist" />)}</div>}
          <ul aria-label="Sheets" className="divide-y divide-line">
            {list.map((c) => (
              <li key={c.id} className="group flex items-center rounded-lg hover:bg-mist">
                <button type="button" onClick={() => onOpen(c)} className="flex-1 min-w-0 h-14 px-2 flex items-center gap-3 text-left">
                  <Mark className="w-7 h-7 [&>svg]:w-4 [&>svg]:h-4" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-read font-semibold text-ink">{nameOf(c)}</span><span className="block truncate text-small text-mute sm:hidden">{about(c)}</span></span>
                  {!place && <span className="hidden sm:block w-40 truncate text-body text-mute">{ownerOf(c)}</span>}
                  <span className="num hidden sm:block w-24 text-body text-mute">{count(c.tasks)}</span>
                  <span className="num hidden sm:block w-36 text-body text-mute">{c.id ? opened(c) : ''}</span>
                </button>
                <span className="w-11 shrink-0"><DropMenu label={`More for ${nameOf(c)}`} items={menuOf(c, actions)} width="w-48" /></span>
              </li>
            ))}
          </ul>
          {cards && lead && !q && <button type="button" onClick={onNew} className="btn-line mt-4"><Plus className="w-4 h-4" /> New sheet</button>}
        </>
      )}
      {cards && !list.length && (q || client ? <EmptyState icon={Search} title="No sheet matches" description="Try another name or client." />
        : !lead && <EmptyState icon={Table2} title="No sheets with your work" description="A sheet shows here once it has a task for you." />)}
    </>
  );
};

export default SheetCards;
