import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Columns2, LayoutGrid, MoveLeft, MoveRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog } from '../ui/dialog';
import { DropMenu } from '../ui/menu';
import { Field } from '../common/kit';
import { aboutSheet, freeMonth, monthOptions, suggestName } from '../../utils/taskSheets';
import { monthLabel } from '../../services/peopleService';

// The tabs under the table, like in a spreadsheet: everything here, then the
// sheets kept here. The open one has its own menu; a double click renames it.
export const SheetTabs = ({ first, sheets, value, onChange, lead, onNew, onCards, onRename, onMove, onDelete }) => {
  const box = useRef(null);
  const [room, setRoom] = useState({ left: false, right: false }); // more tabs than fit, on either side
  const measure = () => {
    const el = box.current;
    if (!el) return;
    const next = { left: el.scrollLeft > 1, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 };
    setRoom((cur) => (cur.left === next.left && cur.right === next.right ? cur : next));
  };
  useEffect(() => {
    const seen = new ResizeObserver(measure);
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);
  const names = sheets.map((s) => s.name).join('|');
  useEffect(() => { box.current.querySelector('[aria-selected="true"]')?.parentElement.scrollIntoView({ block: 'nearest', inline: 'nearest' }); measure(); }, [value, names]);
  const tabs = [{ id: '', name: first }, ...sheets];
  const open = tabs.some((t) => t.id === value) ? value : '';
  const onKeyDown = (e) => {
    if (e.target.getAttribute('role') !== 'tab') return;
    const at = tabs.findIndex((t) => t.id === open);
    const to = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
    if (e.key === 'F2' && lead && at > 0) { e.preventDefault(); onRename(sheets[at - 1]); return; }
    if (to === undefined) return;
    e.preventDefault();
    onChange(tabs[to].id);
    box.current.querySelectorAll('[role="tab"]')[to].focus();
  };
  const slide = (way) => box.current.scrollBy({ left: way * box.current.clientWidth * 0.7, behavior: 'smooth' });
  const tool = 'shrink-0 w-10 h-full pointer-coarse:w-11 flex items-center justify-center text-mute hover:text-ink hover:bg-mist disabled:opacity-30 disabled:pointer-events-none';
  return (
    <div className="shrink-0 h-10 pointer-coarse:h-11 flex items-stretch bg-white border-t border-line max-lg:sticky max-lg:z-20 max-lg:bottom-[calc(60px+env(safe-area-inset-bottom))]">
      {lead && <button type="button" onClick={onNew} aria-label="New sheet" title="New sheet" className={tool}><Plus className="w-[18px] h-[18px]" /></button>}
      <button type="button" onClick={onCards} aria-label="All sheets as cards" title="All sheets as cards" className={cn(tool, 'border-r border-line')}><LayoutGrid className="w-4 h-4" /></button>
      <div ref={box} role="tablist" aria-label="Sheets" onKeyDown={onKeyDown} onScroll={measure} className="flex-1 min-w-0 flex items-stretch overflow-x-auto no-scrollbar">
        {tabs.map((t, i) => {
          const on = t.id === open;
          const menu = on && lead && !!t.id;
          return (
            <div key={t.id} role="presentation" className={cn('relative shrink-0 flex items-stretch border-r border-line transition-colors', on ? 'bg-purple-soft text-purple-deep' : 'text-mute hover:text-ink hover:bg-mist')}>
              {on && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-purple" />}
              <button type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} title={t.name} onClick={() => onChange(t.id)} onDoubleClick={() => { if (lead && t.id) onRename(t); }}
                className={cn('max-w-[220px] text-body font-semibold focus-visible:-outline-offset-2', menu ? 'pl-4 pr-1' : 'px-4')}><span className="block truncate">{t.name}</span></button>
              {menu && (
                <DropMenu floating side="top" align="left" label={`Options for the sheet ${t.name}`} trigger={<button type="button" aria-label={`Options for the sheet ${t.name}`} title="Sheet options" className="w-8 pointer-coarse:w-10 flex items-center justify-center hover:bg-purple/10 focus-visible:-outline-offset-2"><ChevronDown className="w-4 h-4" /></button>} items={[
                  { label: 'Rename', icon: Pencil, onClick: () => onRename(t) },
                  i > 1 && { label: 'Move left', icon: MoveLeft, onClick: () => onMove(i - 1, i - 2) },
                  i < sheets.length && { label: 'Move right', icon: MoveRight, onClick: () => onMove(i - 1, i) },
                  'line', { label: 'Delete sheet', hint: 'Its tasks stay', icon: Trash2, danger: true, onClick: () => onDelete(t) }
                ]} />
              )}
            </div>
          );
        })}
      </div>
      {(room.left || room.right) && (
        <span className="flex border-l border-line pointer-coarse:hidden">
          <button type="button" onClick={() => slide(-1)} disabled={!room.left} aria-label="Earlier sheets" className={cn(tool, '!w-8')}><ChevronLeft className="w-4 h-4" /></button>
          <button type="button" onClick={() => slide(1)} disabled={!room.right} aria-label="Later sheets" className={cn(tool, '!w-8')}><ChevronRight className="w-4 h-4" /></button>
        </span>
      )}
    </div>
  );
};

// A new sheet, or a new name for one. place: whose it is; '' lets you choose
// from `places`, for when you aren't inside a client. sheets: every sheet, to
// know which months and names are taken. countIn: how many tasks a month already
// has there, so nobody expects an empty sheet.
export const SheetDialog = ({ sheet, sheets, place, places = [], countIn, onSave, onClose }) => {
  const [whose, setWhose] = useState(place || places[0]?.place || 'none');
  const kept = sheets.filter((s) => s.place === whose);
  const [picked, setPicked] = useState(null); // null: the first month without a sheet
  const month = picked ?? freeMonth(kept);
  const [typed, setTyped] = useState(sheet ? sheet.name : null); // null: still the suggested name
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const name = typed ?? suggestName(month, kept.map((s) => s.name));
  const [found, setFound] = useState(null); // { key, n }
  const key = `${whose} ${month}`;
  useEffect(() => {
    if (sheet) return undefined;
    let alive = true;
    countIn(whose, month).then((n) => { if (alive) setFound({ key: `${whose} ${month}`, n }); }).catch(() => {});
    return () => { alive = false; };
  }, [sheet, whose, month, countIn]);
  const n = found?.key === key ? found.n : null;
  const twin = !sheet && kept.find((s) => s.month === month);
  const [monthName] = monthLabel(month).split(' ');
  const title = places.find((p) => p.place === whose)?.name;
  const about = whose === 'all' ? 'every client’s tasks' : whose === 'none' ? 'tasks without a client' : `${title || 'this client'}’s tasks`;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const problem = await onSave(sheet ? { name } : { name, month, place: whose });
    if (problem) { setError(problem); setBusy(false); }
  };
  return (
    <Dialog title={sheet ? 'Rename the sheet' : 'New sheet'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
        {!sheet && !place && <Field id="sh-place" label="Client"><select id="sh-place" data-autofocus value={whose} onChange={(e) => { setWhose(e.target.value); setPicked(null); }} className="field">{places.map((p) => <option key={p.place} value={p.place}>{p.name}</option>)}</select></Field>}
        {!sheet && <Field id="sh-month" label="Month" hint={`Shows ${about} due in this month.${n === null ? '' : n ? ` The sheet starts with the ${n === 1 ? 'task' : `${n} tasks`} already due in ${monthName}.` : ' The sheet starts empty.'}`}><select id="sh-month" data-autofocus={place ? '' : undefined} value={month} onChange={(e) => setPicked(e.target.value)} className="field">{monthOptions(month).map(([m, label]) => <option key={m} value={m}>{label}</option>)}</select></Field>}
        {twin && <p role="status" className="rounded-lg bg-mist px-3 py-2.5 text-body text-ink">“{twin.name}” already shows {monthLabel(month)}. A second sheet would show the same tasks.</p>}
        <Field id="sh-name" label="Name" hint={sheet ? `Shows tasks ${aboutSheet(sheet)}.` : 'Your whole team uses the same sheets.'}><input id="sh-name" data-autofocus={sheet ? '' : undefined} required maxLength={40} value={name} onChange={(e) => setTyped(e.target.value)} className="field" /></Field>
        <div className="pt-1 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : sheet ? 'Save' : 'Create sheet'}</button></div>
      </form>
    </Dialog>
  );
};

const BUILT_IN = [['assignee', 'Assignee'], ['status', 'Status'], ['due', 'Due'], ['client', 'Client']];

// Which columns the open sheet shows.
export const ColumnsButton = ({ sheet, fields, onChange }) => {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const toggle = (id) => onChange(sheet.columns.includes(id) ? sheet.columns.filter((c) => c !== id) : [...sheet.columns, id]);
  return (
    <div ref={box} className="relative" onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus(); } }}>
      <button ref={button} type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} title="Choose the columns this sheet shows" aria-label="Columns" className="btn-line btn-sm max-sm:!px-3"><Columns2 className="w-4 h-4" /><span className="max-sm:hidden"> Columns</span></button>
      {open && (
        <div role="group" aria-label={`Columns in ${sheet.name}`} className="menu absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 z-40 w-64 max-h-[min(380px,60dvh)] overflow-y-auto !p-3">
          <p className="px-1 pb-1 text-small text-mute">Shown in {sheet.name}</p>
          {[...BUILT_IN, ...fields.map((f) => [f.id, f.name])].map(([id, label]) => (
            <label key={id} className="flex items-center gap-2.5 px-1 min-h-9 pointer-coarse:min-h-11 text-body cursor-pointer">
              <input type="checkbox" checked={sheet.columns.includes(id)} onChange={() => toggle(id)} className="w-4 h-4 accent-purple" /><span className="truncate">{label}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
};
