import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Columns2, MoveLeft, MoveRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { Dialog } from '../ui/dialog';
import { DropMenu } from '../ui/menu';
import { Field } from '../common/kit';
import SlideTabs from '../ui/tabs';
import { aboutSheet, freeMonth, monthOptions, suggestName } from '../../utils/taskSheets';
import { monthLabel } from '../../services/peopleService';

// The tabs above the table: everything here, then the sheets kept here.
export const SheetTabs = ({ first, sheets, value, onChange, lead, onNew, onRename, onMove, onDelete }) => {
  const box = useRef(null);
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [value, sheets.length]);
  const at = sheets.findIndex((s) => s.id === value);
  const sheet = sheets[at];
  return (
    <div ref={box} className="mt-3 flex items-center gap-1.5 min-w-0">
      <SlideTabs look="pill" label="Sheets" className="min-w-0" value={sheet ? value : ''} onChange={onChange} tabs={[{ id: '', label: first }, ...sheets.map((s) => ({ id: s.id, label: s.name }))]} />
      {lead && sheet && (
        <DropMenu label={`Options for the sheet ${sheet.name}`} trigger={<button type="button" aria-label={`Options for the sheet ${sheet.name}`} title="Sheet options" className="btn-icon"><ChevronDown className="w-4 h-4" /></button>} items={[
          { label: 'Rename', icon: Pencil, onClick: () => onRename(sheet) },
          at > 0 && { label: 'Move left', icon: MoveLeft, onClick: () => onMove(at, at - 1) },
          at < sheets.length - 1 && { label: 'Move right', icon: MoveRight, onClick: () => onMove(at, at + 1) },
          'line', { label: 'Delete sheet', hint: 'Its tasks stay', icon: Trash2, danger: true, onClick: () => onDelete(sheet) }
        ]} />
      )}
      {lead && <button type="button" onClick={onNew} aria-label="New sheet" title="New sheet" className="btn-quiet btn-sm shrink-0 whitespace-nowrap"><Plus className="w-4 h-4" /><span className={sheets.length ? 'max-sm:hidden' : ''}>New sheet</span></button>}
    </div>
  );
};

// A new sheet, or a new name for one. Where you are says whose it is, so a new
// one only needs a month. sheets: the ones already kept here. countIn: how many
// tasks a month already has here, so nobody expects an empty sheet.
export const SheetDialog = ({ sheet, sheets, about, countIn, onSave, onClose }) => {
  const [month, setMonth] = useState(() => freeMonth(sheets));
  const [typed, setTyped] = useState(sheet ? sheet.name : null); // null: still the suggested name
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const name = typed ?? suggestName(month, sheets.map((s) => s.name));
  const [found, setFound] = useState(null); // { month, n }
  useEffect(() => {
    if (sheet) return undefined;
    let alive = true;
    countIn(month).then((n) => { if (alive) setFound({ month, n }); }).catch(() => {});
    return () => { alive = false; };
  }, [sheet, month, countIn]);
  const n = found?.month === month ? found.n : null;
  const twin = !sheet && sheets.find((s) => s.month === month);
  const [monthName] = monthLabel(month).split(' ');
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const problem = await onSave(sheet ? { name } : { name, month });
    if (problem) { setError(problem); setBusy(false); }
  };
  return (
    <Dialog title={sheet ? 'Rename the sheet' : 'New sheet'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
        {!sheet && <Field id="sh-month" label="Month" hint={`Shows ${about} due in this month.${n === null ? '' : n ? ` The sheet starts with the ${n === 1 ? 'task' : `${n} tasks`} already due in ${monthName}.` : ' The sheet starts empty.'}`}><select id="sh-month" data-autofocus value={month} onChange={(e) => setMonth(e.target.value)} className="field">{monthOptions(month).map(([m, label]) => <option key={m} value={m}>{label}</option>)}</select></Field>}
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
