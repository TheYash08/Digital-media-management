import React, { useState } from 'react';
import { Download, Trash2, X } from 'lucide-react';
import { Dialog } from '../ui/dialog';
import { Field } from '../common/kit';
import { TASK_STATUSES } from '../../utils/formatters';
import { dueAt } from '../../utils/sheet';

const TYPES = [['text', 'Text'], ['number', 'Number'], ['date', 'Date'], ['select', 'Dropdown'], ['link', 'Link']];

// Add a column, or change its name and choices.
export const FieldDialog = ({ field, onSave, onClose }) => {
  const [name, setName] = useState(field?.name || '');
  const [type, setType] = useState(field?.type || 'text');
  const [options, setOptions] = useState((field?.options || []).join('\n'));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const problem = await onSave({ name, type, options: options.split('\n') });
    setBusy(false);
    if (problem) setError(problem);
  };
  return (
    <Dialog title={field ? 'Change the column' : 'Add a column'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
        <Field id="tf-name" label="Name" hint={field ? undefined : 'Everyone on your team can see it.'}><input id="tf-name" data-autofocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Footage link" className="field" /></Field>
        {!field && <Field id="tf-type" label="What goes in it"><select id="tf-type" value={type} onChange={(e) => setType(e.target.value)} className="field">{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>}
        {type === 'select' && <Field id="tf-options" label="Choices" hint="One on each line."><textarea id="tf-options" rows={5} value={options} onChange={(e) => setOptions(e.target.value)} placeholder={'Reel\nCarousel\nLong video'} className="field" /></Field>}
        <div className="pt-1 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : field ? 'Save' : 'Add column'}</button></div>
      </form>
    </Dialog>
  );
};

const COLUMN = { title: 'Task', assignedTo: 'Assignee', status: 'Status', deadline: 'Due', clientId: 'Client', urgency: 'Urgency', type: 'Kind of work' };

// After a fill, a paste or an undo: the cells that were not saved. The same
// reason in the same column is said once, with every task it is about.
const NAMES = 12;
export const RefusedDialog = ({ list, fields, onClose }) => {
  const notes = list.filter((p) => !p.key);
  const cells = list.length - notes.length;
  const reasons = new Map();
  list.filter((p) => p.key).forEach((p) => { const k = `${p.key}|${p.message}`; reasons.set(k, [...(reasons.get(k) || []), p]); });
  return (
    <Dialog title={cells ? `${cells} ${cells === 1 ? 'cell was' : 'cells were'} not changed` : 'Not everything fit'} onClose={onClose} footer={<button type="button" onClick={onClose} data-autofocus className="btn-ink">OK</button>}>
      {cells > 0 && <p className="text-body text-mute">Everything else is saved.</p>}
      {notes.map((p, i) => <p key={i} className="mt-2 text-body">{p.message}</p>)}
      {cells > 0 && (
        <ul className="mt-3 divide-y divide-line">
          {[...reasons].map(([k, same]) => (
            <li key={k} className="py-2.5 break-words">
              <p className="text-body"><span className="font-semibold">{COLUMN[same[0].key] || fields.find((f) => f.id === same[0].key)?.name || 'Column'}:</span> {same[0].message}</p>
              <p className="text-small text-mute">{same.slice(0, NAMES).map((p) => p.title).join(', ')}{same.length > NAMES && ` and ${same.length - NAMES} more`}</p>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
};

// Shows while tasks are ticked: change one thing on all of them, export or delete.
export const BulkBar = ({ count, people, clients, fields, busy, onApply, onExport, onDelete, onClear }) => {
  const [what, setWhat] = useState('status');
  const [value, setValue] = useState('');
  const field = fields.find((f) => f.id === what);
  const pick = (id) => { setWhat(id); setValue(''); };
  const choices = {
    status: Object.values(TASK_STATUSES).filter((s) => s.key !== 'changes_requested').map((s) => [s.key, s.label]),
    assignedTo: people.map((p) => [p.id, p.name]),
    clientId: [['-', 'No client'], ...clients.filter((c) => c.status !== 'archived').map((c) => [c.id, c.name])],
    urgency: [['high', 'Urgent'], ['medium', 'Not urgent']],
    type: [['video_editing', 'Video editing'], ['graphic_design', 'Graphic design'], ['motion_graphics', 'Motion graphics']]
  }[what] || (field?.type === 'select' ? [['-', 'Empty'], ...field.options.map((o) => [o, o])] : null);
  const date = what === 'deadline' || field?.type === 'date';
  // An added column may be emptied; everything else needs a value.
  const ready = value !== '' || (field && !choices);
  const apply = (e) => {
    e.preventDefault();
    if (!ready) return;
    const v = value === '-' ? null : value;
    onApply(field ? { custom: { [field.id]: v || null } } : { [what]: what === 'deadline' ? dueAt(v) : v });
  };
  const box = '!h-9 !w-auto max-w-[180px] !rounded-full';
  return (
    <div role="region" aria-label="Selected tasks" className="absolute z-20 inset-x-2 bottom-[calc(116px+env(safe-area-inset-bottom))] lg:bottom-14 flex justify-center pointer-events-none max-lg:fixed">
      <form onSubmit={apply} className="menu !p-2 pointer-events-auto flex flex-wrap items-center justify-center gap-2 max-w-full">
        <span className="num pl-2 text-body font-semibold whitespace-nowrap">{count} selected</span>
        <select value={what} onChange={(e) => pick(e.target.value)} aria-label="What to change" className={`field ${box}`}>
          <option value="status">Status</option><option value="assignedTo">Assignee</option><option value="deadline">Due date</option><option value="clientId">Client</option><option value="urgency">Urgency</option><option value="type">Kind of work</option>
          {fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        {choices
          ? <select value={value} onChange={(e) => setValue(e.target.value)} aria-label="New value" className={`field ${box}`}><option value="">Choose…</option>{choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          : <input type={date ? 'date' : 'text'} min={date ? '2000-01-01' : undefined} max={date ? '2100-12-31' : undefined} value={value} onChange={(e) => setValue(e.target.value)} placeholder={date ? undefined : 'New value'} aria-label="New value" className={`field ${box}`} />}
        <button type="submit" disabled={!ready || busy} className="btn-ink btn-sm !h-9">{busy ? 'Changing…' : 'Change'}</button>
        <span className="flex items-center">
          <button type="button" onClick={onExport} disabled={busy} className="btn-icon" aria-label="Export the selected tasks" title="Export as CSV"><Download className="w-[18px] h-[18px]" /></button>
          <button type="button" onClick={onDelete} disabled={busy} className="btn-icon hover:!text-bad" aria-label="Delete the selected tasks" title="Delete"><Trash2 className="w-[18px] h-[18px]" /></button>
          <button type="button" onClick={onClear} className="btn-icon" aria-label="Unselect all" title="Unselect all"><X className="w-[18px] h-[18px]" /></button>
        </span>
      </form>
    </div>
  );
};
