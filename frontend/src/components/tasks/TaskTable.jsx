import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ExternalLink, Maximize2, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import Avatar from '../common/Avatar';
import { DropMenu } from '../ui/menu';
import { StatusMark, TASK_STATUSES, getStatusConfig, formatUrgencyDot } from '../../utils/formatters';
import { dayOf, dueAt, parseDay, parseSheet, toCells } from '../../utils/sheet';
import { safeHref } from '../clients/clientUtils';
import { dueOf } from './taskGroups';

// The Tasks table: click a cell and type. Arrow keys move, Enter or a second
// click edits, Esc takes it back. Drag, or hold Shift, to pick a block of cells:
// copy, paste and Delete work on all of it, and dragging its corner fills the
// rows below. Saving and undo are in useTableEdits.js.

const STATUSES = Object.values(TASK_STATUSES);
const TEXT = ['text', 'number', 'link'];
const isPick = (col) => !TEXT.includes(col.type) && col.key !== 'title';
// What the server calls each column.
export const KEYS = { title: 'title', assignee: 'assignedTo', status: 'status', due: 'deadline', client: 'clientId' };
const WIDTH = { title: 'var(--name-col)', assignee: 190, status: 170, due: 140, client: 180, text: 200, number: 130, date: 150, select: 160, link: 200 };

// What a cell shows, and what copying it gives.
export const cellText = (task, col, { people, clients }) => {
  switch (col.key) {
    case 'title': return task.title;
    case 'assignee': return people.get(task.assignedTo)?.name || '';
    case 'status': return getStatusConfig(task.status).label;
    case 'due': return dayOf(task.deadline);
    case 'client': return task.clientName || clients.find((c) => c.id === task.clientId)?.name || '';
    default: { const v = task.custom?.[col.id]; return v === undefined || v === null ? '' : String(v); }
  }
};

// Text typed or pasted into a cell -> the change to send, or { error }.
export const changeFrom = (task, col, text, { people, clients }) => {
  const v = text.trim();
  const find = (list, name) => list.find((x) => name(x).toLowerCase() === v.toLowerCase());
  const twins = (list) => list.filter((x) => x.name.toLowerCase() === v.toLowerCase()).length > 1;
  if (!v && !['title', 'client'].includes(col.key) && !col.id) return { error: `Every task needs ${{ assignee: 'a person', status: 'a status', due: 'a due date' }[col.key]}.` };
  switch (col.key) {
    case 'title': return v ? { title: v } : { error: 'A task needs a name.' };
    case 'assignee': { if (twins([...people.values()])) return { error: `More than one person is called “${v}”. Choose them in the cell.` }; const p = find([...people.values()], (x) => x.name); return p ? { assignedTo: p.id } : { error: `Nobody on your team is called “${v}”.` }; }
    case 'status': { const s = find(STATUSES, (x) => x.label); return s ? { status: s.key } : { error: `“${v}” isn’t a status.` }; }
    case 'client': { if (!v) return { clientId: null }; if (twins(clients)) return { error: `More than one client is called “${v}”. Choose it in the cell.` }; const c = find(clients, (x) => x.name); return c ? { clientId: c.id } : { error: `There is no client called “${v}”.` }; }
    case 'due': { const d = parseDay(v); return d ? { deadline: dueAt(d, task.deadline) } : { error: 'That isn’t a date.' }; }
    default:
      if (col.type === 'date' && v) { const d = parseDay(v); return d ? { custom: { [col.id]: d } } : { error: 'That isn’t a date.' }; }
      return { custom: { [col.id]: v || null } };
  }
};

// The change that makes a cell the same as `from`'s, or null when there is nothing to take over.
const copyOf = (from, col, task) => {
  switch (col.key) {
    case 'title': return { title: from.title };
    case 'assignee': return from.assignedTo ? { assignedTo: from.assignedTo } : null;
    case 'status': return { status: from.status };
    case 'due': return from.deadline ? { deadline: dueAt(dayOf(from.deadline), task.deadline) } : null;
    case 'client': return { clientId: from.clientId || null };
    default: return { custom: { [col.id]: from.custom?.[col.id] ?? null } };
  }
};
const merge = (a, b) => ({ ...a, ...b, ...((a.custom || b.custom) && { custom: { ...a.custom, ...b.custom } }) });

// The box you type or choose in, over the cell.
const Editor = ({ task, col, start, people, clients, onSave, onCancel }) => {
  const ref = useRef(null);
  const done = useRef(false);
  const kind = col.key === 'due' || col.type === 'date' ? 'date' : ['assignee', 'status', 'client'].includes(col.key) || col.type === 'select' ? 'select' : 'text';
  const first = kind === 'date' ? (col.key === 'due' ? dayOf(task.deadline) : task.custom?.[col.id] || '')
    : col.key === 'assignee' ? task.assignedTo || '' : col.key === 'status' ? task.status : col.key === 'client' ? task.clientId || ''
      : col.key === 'title' ? task.title : String(task.custom?.[col.id] ?? '');
  const [value, setValue] = useState(start ?? first);

  useEffect(() => {
    const el = ref.current;
    el.focus();
    if (kind === 'text') { if (start === null) el.select(); else el.setSelectionRange(el.value.length, el.value.length); } else { try { el.showPicker(); } catch { /* the browser wants another click */ } }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // move: where to go next. 'stay' goes back to the cell, 'blur' means you already left it.
  const save = (v = value, move = 'stay') => {
    if (done.current) return;
    done.current = true;
    if (String(v) === String(first)) { onCancel(move); return; }
    if (kind === 'text') onSave(changeFrom(task, col, String(v), { people, clients }), move);
    else if (col.key === 'due') onSave(v ? { deadline: dueAt(v, task.deadline) } : { error: 'A task needs a due date.' }, move);
    else if (col.key === 'assignee') onSave(v ? { assignedTo: v } : null, move);
    else if (col.key === 'status') onSave({ status: v }, move);
    else if (col.key === 'client') onSave({ clientId: v || null }, move);
    else onSave({ custom: { [col.id]: v || null } }, move);
  };
  const onKeyDown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); done.current = true; onCancel('stay'); }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save(value, 'down'); }
    if (e.key === 'Tab') { e.preventDefault(); save(value, e.shiftKey ? 'left' : 'right'); }
  };
  const common = { ref, value, onKeyDown, onBlur: () => save(value, 'blur'), onPaste: (e) => e.stopPropagation(), 'aria-label': col.label, className: 'absolute inset-0 w-full h-full px-3 bg-white text-ink text-body outline-none ring-2 ring-inset ring-purple pointer-coarse:text-base' };
  if (kind === 'text') return <input {...common} type="text" inputMode={col.type === 'number' ? 'decimal' : undefined} maxLength={col.key === 'title' ? 200 : 2000} onChange={(e) => setValue(e.target.value)} />;
  // A date being typed changes on every key, so it is saved when you leave the cell.
  if (kind === 'date') return <input {...common} type="date" min="2000-01-01" max="2100-12-31" onChange={(e) => setValue(e.target.value)} />;
  const options = col.key === 'status' ? STATUSES.filter((s) => s.key !== 'changes_requested' || first === s.key).map((s) => [s.key, s.label])
    : col.key === 'assignee' ? [...(people.has(first) ? [] : [[first, 'Nobody yet']]), ...[...people.values()].map((p) => [p.id, p.name])]
      : col.key === 'client' ? [['', 'No client'], ...clients.filter((c) => c.status !== 'archived' || c.id === first).map((c) => [c.id, c.name])]
        : [['', 'Empty'], ...[...new Set([...(col.options || []), first].filter(Boolean))].map((o) => [o, o])];
  return <select {...common} onChange={(e) => { setValue(e.target.value); save(e.target.value); }}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
};

const Cell = ({ task, col, ctx }) => {
  const text = cellText(task, col, ctx);
  if (col.key === 'title') return <span className="flex items-center gap-2 min-w-0"><span className="truncate font-semibold">{text}</span>{formatUrgencyDot(task.urgency)}</span>;
  if (col.key === 'assignee') return <span className="flex items-center gap-2 min-w-0"><Avatar name={text || '?'} src={ctx.people.get(task.assignedTo)?.avatarUrl} size={22} /><span className={cn('truncate', !text && 'text-mute')}>{text || 'Nobody yet'}</span></span>;
  if (col.key === 'status') return <span className={cn('flex items-center gap-2 min-w-0', getStatusConfig(task.status).badgeClass)}><StatusMark status={task.status} /><span className="truncate">{text}</span></span>;
  if (col.key === 'due') { const due = dueOf(task); return <span className={cn('num truncate', due.late && 'text-bad font-semibold')}>{due.text}{due.late && <span className="sr-only"> (late)</span>}</span>; }
  if (!text) return null;
  if (col.type === 'link' && safeHref(text)) return <a href={safeHref(text)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} tabIndex={-1} className="flex items-center gap-1.5 min-w-0 text-purple-deep underline underline-offset-2"><span className="truncate">{text.replace(/^https?:\/\/(www\.)?/, '')}</span><ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /></a>;
  if (col.type === 'number') return <span className="num block w-full truncate text-right">{Number(text).toLocaleString('en-IN', { maximumFractionDigits: 6 })}</span>;
  if (col.type === 'date') return <span className="num truncate">{new Date(`${text}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>;
  if (col.type === 'select') return <span className="truncate px-2 rounded bg-mist font-semibold text-small leading-6">{text}</span>;
  return <span className="truncate">{text}</span>;
};

// Only the row you are in is drawn again when you move or type.
// left and right: the columns of it that are picked (-1: none). end: the picked
// block ends in this row, so its corner is here. filling: about to be filled.
const Row = memo(({ task, n, cols, ctx, at, left, right, end, filling, editing, checked, lead, open, stop, onCheck, onDown, onPoint, onFill, onOpen, onSave, onCancel }) => (
  <div role="row" aria-rowindex={n + 2} aria-selected={checked} className={cn('table-row-grid group', checked ? '[--row:var(--color-purple-soft)]' : '[--row:var(--color-page)] hover:[--row:var(--color-mist)]')}>
    <div role="gridcell" className="sticky left-0 z-[2] bg-[var(--row)] border-b border-line flex items-center justify-center">
      {lead && <label className="w-full h-full flex items-center justify-center cursor-pointer"><input type="checkbox" checked={checked} onChange={(e) => onCheck(task.id, e.target.checked, e.nativeEvent.shiftKey)} aria-label={`Select ${task.title}`} className="w-4 h-4 accent-purple" /></label>}
    </div>
    {cols.map((col, c) => {
      const here = at === c;
      const can = lead || !!col.id;
      const picked = c >= left && c <= right;
      return (
        <div key={col.key} role="gridcell" aria-colindex={c + 2} aria-readonly={!can} aria-selected={picked || undefined} data-cell={`${task.id}|${col.key}`} tabIndex={here || (stop && c === 0) ? 0 : -1}
          onPointerDown={(e) => { if (!(here && editing)) onDown(e, task.id, c); }} onClick={(e) => { if (!(here && editing)) onPoint(task.id, c, e.nativeEvent.pointerType); }}
          className={cn('relative flex items-center px-3 min-w-0 text-body text-ink border-b border-r border-line outline-none select-none', picked && (!here || filling) ? 'bg-purple-soft' : 'bg-[var(--row)]', filling && picked && 'border-dashed !border-b-purple', can ? 'cursor-cell' : 'cursor-default',
            col.key === 'title' && 'sticky left-10 z-[1] pr-10', here && 'ring-2 ring-inset ring-purple', open && col.key === 'title' && 'shadow-[inset_3px_0_0_var(--color-purple)]')}>
          {here && editing
            ? <Editor task={task} col={col} start={editing.start} people={ctx.people} clients={ctx.clients} onSave={(change, move) => onSave(task, change, move)} onCancel={onCancel} />
            : <Cell task={task} col={col} ctx={ctx} />}
          {here && can && !editing && isPick(col) && <ChevronDown className="ml-auto shrink-0 w-4 h-4 text-mute" aria-hidden="true" />}
          {end && c === right && !editing && (
            <span data-fill onPointerDown={onFill} onClick={(e) => e.stopPropagation()} title="Drag down to fill the rows below" aria-hidden="true"
              className="absolute z-[3] right-0 bottom-0 w-4 h-4 pointer-coarse:w-9 pointer-coarse:h-9 flex items-end justify-end cursor-crosshair touch-none"><span className="w-2 h-2 pointer-coarse:w-3.5 pointer-coarse:h-3.5 bg-purple ring-1 ring-white" /></span>
          )}
          {col.key === 'title' && !(here && editing) && (
            <button type="button" tabIndex={here ? 0 : -1} onClick={(e) => { e.stopPropagation(); onOpen(task); }} aria-label={`Open ${task.title}`} title="Open"
              className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md flex items-center justify-center text-mute hover:text-ink bg-[var(--row)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"><Maximize2 className="w-4 h-4" aria-hidden="true" /></button>
          )}
        </div>
      );
    })}
    <div role="presentation" className="border-b border-line bg-[var(--row)]" />
  </div>
));

export const TaskTable = ({ tasks, people, clients, fields, columns = null, noClient = false, lead, selectedId, sort, onSort, checked, setChecked, onOpen, onEdit, onAdd, onPasteRows, onProblem, onField, footer }) => {
  const cols = useMemo(() => [
    { key: 'title', label: 'Task', sort: 'title' }, { key: 'assignee', label: 'Assignee', sort: 'assignee' }, { key: 'status', label: 'Status', sort: 'status' },
    { key: 'due', label: 'Due', sort: 'deadline' }, ...(lead && (columns || !noClient) ? [{ key: 'client', label: 'Client', sort: 'client' }] : []),
    ...fields.map((f) => ({ ...f, key: f.id, label: f.name }))
  ].filter((c) => !columns || c.key === 'title' || columns.includes(c.key)), [fields, lead, columns, noClient]);
  const ctx = useMemo(() => ({ people, clients }), [people, clients]);
  const [at, setAt] = useState(null); // { id, col }
  const [to, setTo] = useState(null); // the other corner of the block, when more than one cell is picked
  const [editing, setEditing] = useState(null); // { start }
  const [fillTo, setFillTo] = useState(-1); // the row a fill would reach
  // The place in the table is counted in columns, so it means nothing once they change.
  useEffect(() => { setAt(null); setTo(null); setEditing(null); }, [cols.map((c) => c.key).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const grid = useRef(null);
  const last = useRef(null); // the last box ticked, for Shift+click
  const press = useRef({}); // what the mouse is doing
  const live = useRef({});

  // The picked block as row and column numbers, or null.
  const block = useMemo(() => {
    const row = (id) => tasks.findIndex((t) => t.id === id);
    const [a, b] = [at ? row(at.id) : -1, to ? row(to.id) : -1];
    if (a < 0 || !cols[at.col]) return null;
    const e = b < 0 || !cols[to.col] ? { r: a, c: at.col } : { r: b, c: to.col };
    return { top: Math.min(a, e.r), bottom: Math.max(a, e.r), left: Math.min(at.col, e.c), right: Math.max(at.col, e.c) };
  }, [tasks, cols, at, to]);
  live.current = { tasks, cols, at, to, editing, checked, block };

  const canEdit = useCallback((col) => lead || !!col?.id, [lead]);
  const focus = (id, key) => {
    const el = grid.current?.querySelector(`[data-cell="${CSS.escape(`${id}|${key}`)}"]`);
    if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  };
  const go = useCallback((id, col) => { setAt({ id, col }); setTo(null); setEditing(null); focus(id, live.current.cols[col].key); }, []);

  const step = useCallback((dir) => {
    const { tasks: list, cols: all, at: from } = live.current;
    if (!from) return false;
    const r = list.findIndex((t) => t.id === from.id);
    const row = r + (dir === 'down' ? 1 : dir === 'up' ? -1 : 0);
    const col = from.col + (dir === 'right' ? 1 : dir === 'left' ? -1 : 0);
    if (r < 0 || !list[row] || !all[col]) { if (all[from.col]) focus(from.id, all[from.col].key); return false; }
    go(list[row].id, col);
    return true;
  }, [go]);

  // Shift and an arrow key make the block bigger or smaller.
  const stretch = (dir) => {
    const { tasks: list, cols: all, at: a, to: t } = live.current;
    const from = t || a;
    const r = list.findIndex((x) => x.id === from.id) + (dir === 'down' ? 1 : dir === 'up' ? -1 : 0);
    const c = from.col + (dir === 'right' ? 1 : dir === 'left' ? -1 : 0);
    if (!list[r] || !all[c]) return;
    setTo({ id: list[r].id, col: c });
    grid.current.querySelector(`[data-cell="${CSS.escape(`${list[r].id}|${all[c].key}`)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  // Follows the mouse until it is let go, also past the edge, where the table scrolls along.
  const follow = (onMove, onEnd) => {
    const box = grid.current;
    let [x, y, frame] = [0, 0, 0];
    const cellAt = () => {
      const b = box.getBoundingClientRect();
      const el = document.elementFromPoint(Math.min(Math.max(x, b.left + 2), b.left + box.clientWidth - 2), Math.min(Math.max(y, b.top + 2), Math.min(b.top + box.clientHeight, window.innerHeight) - 2))?.closest('[data-cell]');
      if (!el || !box.contains(el)) return;
      const cut = el.dataset.cell.lastIndexOf('|');
      const row = live.current.tasks.findIndex((t) => t.id === el.dataset.cell.slice(0, cut));
      const col = live.current.cols.findIndex((c) => c.key === el.dataset.cell.slice(cut + 1));
      if (row >= 0 && col >= 0) onMove(row, col);
    };
    const roll = () => {
      const b = box.getBoundingClientRect();
      const low = Math.min(b.top + box.clientHeight, window.innerHeight);
      const dy = y > low - 28 ? 1 : y < b.top + 60 ? -1 : 0;
      const dx = x > b.left + box.clientWidth - 24 ? 1 : 0;
      if (dy || dx) { box.scrollBy(dx * 12, dy * 12); cellAt(); }
      frame = requestAnimationFrame(roll);
    };
    const move = (e) => { [x, y] = [e.clientX, e.clientY]; if (!frame) frame = requestAnimationFrame(roll); cellAt(); };
    const stop = (e) => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', esc, true);
      onEnd(e.type === 'pointerup');
    };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(e); } };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', esc, true);
  };

  // Pressing the mouse picks a cell at once; moving on from there picks a block.
  const onDown = useCallback((e, id, col) => {
    if (e.pointerType === 'touch' || e.button !== 0 || e.target.closest('button,a')) return;
    const { at: a, editing: open } = live.current;
    press.current = { same: a?.id === id && a?.col === col && !live.current.to, moved: false };
    if (open) document.activeElement?.blur(); // saves what was being typed
    if (e.shiftKey && a) { e.preventDefault(); press.current.moved = true; setEditing(null); setTo({ id, col }); return; }
    setAt({ id, col }); setTo(null); setEditing(null);
    follow((r, c) => {
      const t = live.current.tasks[r];
      if (t.id === id && c === col && !press.current.moved) return;
      press.current.moved = true;
      setTo((cur) => (cur?.id === t.id && cur.col === c ? cur : { id: t.id, col: c }));
    }, () => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A second click on the same cell edits it. A finger can't press twice as
  // easily, so there one tap is enough.
  const onPoint = useCallback((id, col, pointer) => {
    const { same, moved } = press.current;
    press.current = {};
    if (moved) return;
    if (canEdit(live.current.cols[col]) && (same || pointer === 'touch')) { setAt({ id, col }); setTo(null); setEditing({ start: null }); } else go(id, col);
  }, [canEdit, go]);

  // ---------- Blocks ----------
  // Puts `make(task, col, r, c)` in every cell of a block: a change, { error }, or null to leave it.
  const put = (area, make, refused = []) => {
    const rows = [];
    for (let r = area.top; r <= Math.min(area.bottom, tasks.length - 1); r++) {
      let changes = {};
      for (let c = area.left; c <= Math.min(area.right, cols.length - 1); c++) {
        const made = make(tasks[r], cols[c], r, c);
        if (made?.error) refused.push({ id: tasks[r].id, key: cols[c].id || KEYS[cols[c].key], message: made.error });
        else if (made) changes = merge(changes, made);
      }
      if (Object.keys(changes).length) rows.push({ id: tasks[r].id, changes });
    }
    onEdit(rows, { refused });
  };
  const NOT_YOURS = { error: 'Only the owner or a Project Leader can change that.' };
  const same = (task, col, change) => {
    if (col.id) return (task.custom?.[col.id] ?? null) === change.custom[col.id];
    const key = KEYS[col.key];
    return (task[key] || null) === (change[key] || null);
  };
  // Repeats the block's own rows in the rows under it.
  const fill = (area, last) => {
    const high = area.bottom - area.top + 1;
    put({ ...area, top: area.bottom + 1, bottom: last }, (t, col, r) => {
      const change = copyOf(tasks[area.top + ((r - area.top) % high)], col, t);
      return !change || same(t, col, change) ? null : canEdit(col) ? change : NOT_YOURS;
    });
    setAt({ id: tasks[area.top].id, col: area.left });
    setTo({ id: tasks[last].id, col: area.right });
  };
  const onFill = useCallback((e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const area = live.current.block;
    let last = area.bottom;
    follow((r) => { last = Math.max(r, area.bottom); setFillTo(last > area.bottom ? last : -1); }, (ok) => {
      setFillTo(-1);
      if (ok && last > area.bottom) live.current.fill(area, last);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  live.current.fill = fill;

  const clear = () => {
    let kept = false;
    put(block, (t, c) => {
      if (!cellText(t, c, ctx)) return null;
      if (c.id) return { custom: { [c.id]: null } };
      if (c.key === 'client' && lead) return { clientId: null };
      kept = true;
      return null;
    });
    if (kept) onProblem(lead ? 'A name, assignee, status and due date can be changed, but not emptied.' : 'You can only empty the added columns.', 'info');
  };

  // Pasted cells go in from the block's first cell. A block that is a few times
  // as big gets them repeated, so one value fills all of it.
  const paste = (rows) => {
    const [h, w] = [rows.length, rows[0].length];
    const [bh, bw] = [block.bottom - block.top + 1, block.right - block.left + 1];
    const repeat = bh % h === 0 && bw % w === 0;
    const area = { top: block.top, left: block.left, bottom: block.top + (repeat ? bh : h) - 1, right: block.left + (repeat ? bw : w) - 1 };
    const refused = [];
    const over = area.bottom - (tasks.length - 1);
    if (over > 0) refused.push({ message: `${over} more ${over === 1 ? 'row' : 'rows'} didn’t fit: there ${over === 1 ? 'is no task' : 'are no tasks'} below the last one shown.${lead ? ' To add them as new tasks, paste them in the “New task” row.' : ''}` });
    const wide = area.right - (cols.length - 1);
    if (wide > 0) refused.push({ message: `${wide} more ${wide === 1 ? 'column' : 'columns'} didn’t fit to the right.` });
    put(area, (t, c, r, k) => {
      const text = rows[(r - area.top) % h][(k - area.left) % w];
      if (text === cellText(t, c, ctx)) return null;
      return canEdit(c) ? changeFrom(t, c, text, ctx) : NOT_YOURS;
    }, refused);
    if (area.top !== area.bottom || area.left !== area.right) {
      setAt({ id: tasks[area.top].id, col: area.left });
      setTo({ id: tasks[Math.min(area.bottom, tasks.length - 1)].id, col: Math.min(area.right, cols.length - 1) });
    }
  };

  const onSave = useCallback((task, change, move) => {
    setEditing(null);
    if (change?.error) onProblem(change.error);
    else if (change) onEdit([{ id: task.id, changes: change }], { whole: true });
    const { at: a, cols: all } = live.current;
    if (move === 'stay') { if (a) focus(a.id, all[a.col].key); } else if (move !== 'blur') step(move);
  }, [onEdit, onProblem, step]);
  const onCancel = useCallback((move) => {
    setEditing(null);
    const { at: a, cols: all } = live.current;
    if (move === 'stay') { if (a) focus(a.id, all[a.col].key); } else if (move !== 'blur') step(move);
  }, [step]);

  const onCheck = useCallback((id, on, shift) => {
    const { tasks: list, checked: cur } = live.current;
    const next = new Set(cur);
    const [a, b] = [list.findIndex((t) => t.id === last.current), list.findIndex((t) => t.id === id)];
    const range = shift && a >= 0 ? list.slice(Math.min(a, b), Math.max(a, b) + 1) : [list[b]];
    range.forEach((t) => (on ? next.add(t.id) : next.delete(t.id)));
    last.current = id;
    setChecked(next);
  }, [setChecked]);

  const task = at && tasks.find((t) => t.id === at.id);
  const col = at && cols[at.col];
  const onKeyDown = (e) => {
    if (!task || !col || editing || !e.target.closest('[data-cell]') || e.target.closest('button')) return;
    const move = { ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (move) { e.preventDefault(); if (e.shiftKey) stretch(move); else step(move); return; }
    if (e.key === 'Escape' && to) { e.preventDefault(); setTo(null); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === 'a') { e.preventDefault(); setAt({ id: tasks[0].id, col: 0 }); setTo({ id: tasks[tasks.length - 1].id, col: cols.length - 1 }); }
      if (key === 'd') { e.preventDefault(); if (block.bottom > block.top) fill({ ...block, bottom: block.top }, block.bottom); }
    }
    if (e.key === 'Tab') { if (step(e.shiftKey ? 'left' : 'right')) e.preventDefault(); return; }
    if (e.key === ' ' && e.shiftKey) { e.preventDefault(); onCheck(task.id, !checked.has(task.id), false); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); clear(); return; }
    if (!canEdit(col)) return;
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); setTo(null); setEditing({ start: null }); return; }
    if (e.key.length === 1) { e.preventDefault(); e.stopPropagation(); setTo(null); setEditing({ start: TEXT.includes(col.type) || col.key === 'title' ? e.key : null }); }
  };
  const onCopy = (e) => {
    if (!task || editing || window.getSelection()?.toString()) return;
    e.preventDefault();
    const across = cols.slice(block.left, block.right + 1);
    e.clipboardData.setData('text/plain', toCells(tasks.slice(block.top, block.bottom + 1).map((t) => across.map((c) => cellText(t, c, ctx)))));
  };
  const onPaste = (e) => {
    if (editing) return;
    const text = e.clipboardData.getData('text/plain');
    const inCells = task && !!e.target.closest('[data-cell]');
    const rows = parseSheet(text, '\t', { blank: inCells });
    if (!rows.length) return;
    if (inCells) { e.preventDefault(); paste(rows); return; }
    // In the "New task" row, or with nothing picked: rows become new tasks.
    if (e.target.tagName === 'INPUT' && e.target.type === 'text' && rows.length === 1 && rows[0].length === 1) return; // the new task's name
    e.preventDefault();
    if (lead) onPasteRows(rows); else onProblem('Only the owner or a Project Leader can add tasks.');
  };

  const allOn = tasks.length > 0 && tasks.every((t) => checked.has(t.id));
  const widths = `40px ${cols.map((c) => typeof WIDTH[c.type || c.key] === 'string' ? WIDTH.title : `${WIDTH[c.type || c.key]}px`).join(' ')} minmax(56px, 1fr)`;
  return (
    <div ref={grid} role="grid" aria-label="Tasks" aria-rowcount={tasks.length + 1} aria-colcount={cols.length + 1} aria-multiselectable="true" onKeyDown={onKeyDown} onCopy={onCopy} onPaste={onPaste}
      style={{ '--cols': widths }} className="task-table h-full max-lg:max-h-[calc(100dvh-230px)] overflow-auto border-t border-line overscroll-x-contain">
      <div role="row" aria-rowindex={1} className="table-row-grid sticky top-0 z-[4] [--row:var(--color-ink-2)]">
        <div role="columnheader" className="sticky left-0 z-[2] bg-[var(--row)] border-b border-line flex items-center justify-center">
          {lead && <label className="w-full h-full flex items-center justify-center cursor-pointer"><input type="checkbox" checked={allOn} ref={(el) => { if (el) el.indeterminate = !allOn && checked.size > 0; }} onChange={() => setChecked(new Set(allOn ? [] : tasks.map((t) => t.id)))} aria-label="Select every task shown" className="w-4 h-4 accent-purple" /></label>}
        </div>
        {cols.map((c) => (
          <div key={c.key} role="columnheader" aria-sort={sort.by === c.sort && c.sort ? (sort.desc ? 'descending' : 'ascending') : undefined}
            className={cn('flex items-center justify-between gap-1 pl-3 pr-1 min-w-0 bg-[var(--row)] border-b border-r border-line text-small font-semibold text-mute', c.key === 'title' && 'sticky left-10 z-[1]')}>
            {c.sort
              ? <button type="button" onClick={() => onSort(sort.by !== c.sort ? { by: c.sort, desc: false } : sort.desc ? { by: '', desc: false } : { by: c.sort, desc: true })} className="flex items-center gap-1 min-w-0 h-full hover:text-ink"><span className="truncate">{c.label}</span>{sort.by === c.sort && (sort.desc ? <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" /> : <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />)}</button>
              : <span className="truncate" title={c.label}>{c.label}</span>}
            {c.id && lead && <DropMenu label={`Options for the column ${c.label}`} width="w-48" items={[{ label: c.type === 'select' ? 'Name and choices' : 'Rename', onClick: () => onField('edit', c) }, columns && { label: 'Hide in this sheet', onClick: () => onField('hide', c) }, { label: 'Delete column', danger: true, onClick: () => onField('delete', c) }]} />}
          </div>
        ))}
        <div role="columnheader" className="bg-[var(--row)] border-b border-line flex items-center px-2">
          {lead && <button type="button" onClick={() => onField('add')} aria-label="Add a column" title="Add a column" className="btn-icon !w-8 !h-8"><Plus className="w-4 h-4" /></button>}
        </div>
      </div>
      {lead && <AddRow onAdd={onAdd} />}
      {tasks.map((t, n) => (
        <Row key={t.id} task={t} n={n} cols={cols} ctx={ctx} lead={lead} stop={!task && n === 0} at={at?.id === t.id ? at.col : -1} editing={at?.id === t.id ? editing : null}
          left={block && n >= block.top && n <= Math.max(block.bottom, fillTo) ? block.left : -1} right={block && n >= block.top && n <= Math.max(block.bottom, fillTo) ? block.right : -1} filling={!!block && n > block.bottom && n <= fillTo}
          end={!!block && fillTo < 0 && n === block.bottom && cols.slice(block.left, block.right + 1).every(canEdit)} onDown={onDown} onFill={onFill}
          checked={checked.has(t.id)} open={selectedId === t.id} onCheck={onCheck} onPoint={onPoint} onOpen={onOpen} onSave={onSave} onCancel={onCancel} />
      ))}
      {footer && <div className="sticky left-0 w-[min(100%,100vw)] flex justify-center py-5">{footer}</div>}
    </div>
  );
};

// Type a name, press Enter: a new task. The rest can be filled in after.
const AddRow = ({ onAdd }) => {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const add = async () => {
    const t = title.trim();
    if (!t || busy) return;
    input.current.focus(); // also after a click on Add
    setBusy(true);
    if (await onAdd(t)) setTitle('');
    setBusy(false);
  };
  return (
    <div className="sticky left-0 z-[3] w-[min(100%,100vw)] h-10 border-b border-line bg-page flex items-center">
      <span className="w-10 flex justify-center text-mute"><Plus className="w-4 h-4" aria-hidden="true" /></span>
      <input ref={input} value={title} maxLength={200} readOnly={busy} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }}
        placeholder="New task: type a name and press Enter, or paste rows from a spreadsheet" aria-label="Name of a new task" className="flex-1 min-w-0 h-full px-3 bg-transparent text-body text-ink outline-none pointer-coarse:text-base" />
      {title.trim() && <button type="button" onClick={add} disabled={busy} className="btn-ink btn-sm mr-2">{busy ? 'Adding…' : 'Add'}</button>}
    </div>
  );
};

export default TaskTable;
