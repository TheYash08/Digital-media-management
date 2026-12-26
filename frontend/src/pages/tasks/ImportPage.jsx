import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, FileSpreadsheet, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { Card, Field } from '../../components/common/kit';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import clientService from '../../services/clientService';
import calendarService from '../../services/calendarService';
import { PLATFORMS, POST_STATUSES } from '../../components/calendar/calendarUtils';
import { TASK_STATUSES } from '../../utils/formatters';
import { firstDue, inSheet } from '../../utils/taskSheets';
import { dayOf, dayOrder, dueAt, parseDay, parseSheet } from '../../utils/sheet';

// Bringing in a spreadsheet: choose a file or paste cells, say which column is
// what, check the first rows, add them all. For tasks and for calendar posts.

const MAX_ROWS = 1000;
const MAX_FILE = 5 * 1024 * 1024;
const squash = (v) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// kind: how a cell is read. names: the column titles people use for it.
const TASK_FIELDS = [
  { id: 'title', label: 'Task name', kind: 'text', names: ['task', 'task name', 'name', 'title', 'deliverable', 'video', 'project name', 'item', 'content'] },
  { id: 'assignedTo', label: 'Assignee', kind: 'person', names: ['assignee', 'assigned to', 'assigned', 'owner', 'editor', 'person', 'who', 'responsible'] },
  { id: 'status', label: 'Status', kind: 'choice', names: ['status', 'stage', 'state', 'progress'], options: Object.values(TASK_STATUSES).map((s) => [s.key, s.label]), empty: 'not_started',
    also: { not_started: ['to do', 'todo', 'backlog', 'new', 'pending', 'not yet', 'open'], in_progress: ['doing', 'wip', 'working', 'editing', 'started', 'ongoing', 'active'], shared_for_approval: ['review', 'in review', 'for review', 'approval', 'waiting', 'sent'], changes_requested: ['changes', 'revision', 'revisions', 'rework'], finished: ['done', 'complete', 'completed', 'finished', 'posted', 'published', 'delivered', 'closed'] } },
  { id: 'deadline', label: 'Due date', kind: 'day', names: ['due', 'due date', 'deadline', 'date', 'delivery date', 'due on', 'end date'] },
  { id: 'client', label: 'Client', kind: 'client', names: ['client', 'brand', 'customer', 'account', 'client name', 'company'] },
  { id: 'description', label: 'Brief', kind: 'text', names: ['brief', 'description', 'notes', 'note', 'details', 'script'] },
  { id: 'type', label: 'Kind of work', kind: 'choice', names: ['type', 'kind', 'kind of work', 'department', 'category'], options: [['video_editing', 'Video editing'], ['graphic_design', 'Graphic design'], ['motion_graphics', 'Motion graphics']], empty: null,
    also: { video_editing: ['video', 'reel', 'edit', 'editing', 'short', 'shorts', 'reels'], graphic_design: ['design', 'graphic', 'graphics', 'poster', 'carousel', 'static', 'thumbnail'], motion_graphics: ['motion', 'animation', '3d', 'vfx'] } },
  { id: 'urgency', label: 'Urgency', kind: 'choice', names: ['urgency', 'priority'], options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'Urgent']], empty: 'medium', also: { low: ['p3', 'p4'], medium: ['normal', 'mid', 'p2'], high: ['high', 'critical', 'p0', 'p1'] } }
];
const POST_FIELDS = [
  { id: 'title', label: 'Hook or name', kind: 'text', names: ['hook', 'title', 'name', 'post', 'topic', 'idea', 'content', 'headline'] },
  { id: 'publishOn', label: 'Goes out on', kind: 'day', names: ['date', 'publish date', 'post date', 'posting date', 'publish', 'scheduled', 'schedule', 'day', 'go live'] },
  { id: 'platform', label: 'Platform', kind: 'choice', names: ['platform', 'channel', 'social', 'where'], options: Object.entries(PLATFORMS).map(([k, [l]]) => [k, l]), empty: null,
    also: { instagram: ['ig', 'insta', 'reel', 'reels'], youtube: ['yt', 'youtube shorts', 'shorts'], linkedin: ['li'], facebook: ['fb'], x: ['twitter', 'x twitter'], tiktok: ['tik tok'] } },
  { id: 'status', label: 'Status', kind: 'choice', names: ['status', 'stage', 'state'], options: Object.entries(POST_STATUSES), empty: 'idea',
    also: { idea: ['not started', 'to do', 'todo', 'backlog', 'planned'], scripted: ['script', 'script ready', 'written', 'draft'], shot: ['filmed', 'recorded'], editing: ['in progress', 'edit', 'in edit', 'design'], approved: ['ready', 'scheduled', 'done'], posted: ['published', 'live', 'complete', 'completed'] } },
  { id: 'client', label: 'Client', kind: 'client', names: ['client', 'brand', 'customer', 'account', 'client name'] },
  { id: 'caption', label: 'Caption', kind: 'text', names: ['caption', 'copy', 'description', 'text', 'notes'] },
  { id: 'liveUrl', label: 'Live link', kind: 'link', names: ['link', 'live link', 'url', 'post link', 'post url'] }
];
const NEW_KINDS = [['text', 'text'], ['number', 'number'], ['date', 'date'], ['select', 'dropdown'], ['link', 'link']];
const KIND_OF = { text: 'text', number: 'number', date: 'day', select: 'text', link: 'link' };

const isNumber = (v) => /\d/.test(v) && Number.isFinite(Number(v.replace(/[,\s₹$€£]/g, '')));
const isLink = (v) => /^https?:\/\/\S+$/i.test(v) || /^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(v);

const readFile = async (file) => {
  if (/\.xlsx?$/i.test(file.name)) throw new Error('That is an Excel file. In Excel, choose File, Save As, CSV, and bring in that one.');
  if (/\.zip$/i.test(file.name)) throw new Error('Notion packs its export in a ZIP. Open it, and choose the .csv file inside.');
  if (file.size > MAX_FILE) throw new Error('That file is over 5 MB. Split it in two.');
  const bytes = await file.arrayBuffer();
  const text = new TextDecoder('utf-8').decode(bytes);
  // Older versions of Excel don't write UTF-8.
  const good = text.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : text;
  if (good.includes('\u0000')) throw new Error('That doesn’t look like a CSV file.');
  return parseSheet(good);
};

export const ImportPage = ({ what = 'tasks' }) => {
  const posts = what === 'posts';
  const FIELDS = posts ? POST_FIELDS : TASK_FIELDS;
  const [params] = useSearchParams();
  const back = posts ? '/calendar' : params.get('sheet') ? `/tasks?sheet=${params.get('sheet')}` : params.get('clientId') ? `/tasks?clientId=${params.get('clientId')}` : '/tasks';
  const noun = (n) => `${n.toLocaleString('en-IN')} ${posts ? 'post' : 'task'}${n === 1 ? '' : 's'}`;
  const { user, isOwner } = useAuth();
  const { showToast } = useNotifications();
  const navigate = useNavigate();
  const pasted = useLocation().state?.rows;

  const [people, setPeople] = useState([]);
  const [clients, setClients] = useState([]);
  const [fields, setFields] = useState([]);
  const [sheet, setSheet] = useState(null);
  // The tab above the table these rows are meant for: { sheet, timeZone }
  const [into, setInto] = useState(null);
  const [headed, setHeaded] = useState(true);
  const [match, setMatch] = useState([]); // for each column: a field's id, 'f:<added column>', 'n:<kind>' or ''
  const [picked, setPicked] = useState({}); // choices made for words we didn't know: { person: { word: id } }
  const [order, setOrder] = useState('');
  const [fallback, setFallback] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 7); return { assignedTo: '', due: dayOf(d), type: 'video_editing', platform: 'instagram', clientId: params.get('clientId') || '' }; });
  const [error, setError] = useState('');
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    if (!posts) {
      userService.getUsers().then((r) => { setPeople(r.users || []); setFallback((f) => ({ ...f, assignedTo: f.assignedTo || user.id })); }).catch((err) => setError(err.message));
      taskService.getFields().then((r) => setFields(r.fields || [])).catch(() => {});
      if (params.get('sheet')) {
        taskService.getSheets().then((r) => {
          const s = r.sheets.find((x) => x.id === params.get('sheet'));
          if (!s) return;
          setInto({ sheet: s, timeZone: r.timeZone });
          setFallback((f) => ({ ...f, ...(s.place !== 'all' && { clientId: s.clientId || '' }), ...(s.month && { due: firstDue(s.month, r.timeZone) }) }));
        }).catch(() => {});
      }
    }
    clientService.getClients().then((r) => setClients((r.clients || []).filter((c) => c.status !== 'archived'))).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const take = (rows) => {
    setProblems([]);
    if (!rows.length) { setError('There is nothing in it.'); return; }
    if (rows[0].length > 100) { setError('That has more than 100 columns. Take out the ones you don’t need first.'); return; }
    const titles = rows[0].map(squash);
    const known = (t) => FIELDS.some((f) => f.names.includes(t)) || fields.some((f) => squash(f.name) === t);
    const hasHead = rows.length > 1 && titles.some(known);
    const used = new Set();
    const guess = titles.map((t, i) => {
      if (hasHead) {
        const f = FIELDS.find((x) => x.names.includes(t) && !used.has(x.id));
        if (f) { used.add(f.id); return f.id; }
        const own = fields.find((x) => squash(x.name) === t);
        return own ? `f:${own.id}` : '';
      }
      return i === 0 ? 'title' : '';
    });
    // Something has to be the name: the first column that isn't anything else.
    if (!guess.includes('title')) { const i = guess.indexOf(''); if (i >= 0) guess[i] = 'title'; }
    setSheet(rows); setHeaded(hasHead); setMatch(guess); setPicked({}); setOrder(''); setError('');
  };
  useEffect(() => { if (Array.isArray(pasted) && pasted.length) take(pasted); }, [fields.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = async (file) => { if (!file) return; try { take(await readFile(file)); } catch (err) { setError(err.message); } };

  const body = useMemo(() => (sheet ? sheet.slice(headed ? 1 : 0) : []), [sheet, headed]);
  const width = sheet?.[0]?.length || 0;
  const columnName = (i) => (headed && sheet[0][i]) || `Column ${i + 1}`;
  const at = (id) => match.indexOf(id);
  const kindAt = (i) => {
    const m = match[i];
    if (!m) return null;
    if (m.startsWith('n:')) return KIND_OF[m.slice(2)];
    if (m.startsWith('f:')) return KIND_OF[fields.find((f) => f.id === m.slice(2))?.type] || 'text';
    return FIELDS.find((f) => f.id === m)?.kind;
  };
  const dates = useMemo(() => dayOrder(match.flatMap((_, i) => (kindAt(i) === 'day' ? body.map((r) => r[i]) : []))), [match, body, fields]); // eslint-disable-line react-hooks/exhaustive-deps
  const useOrder = order || dates.order;

  // What a word in the sheet means, when we can tell.
  const meaning = (field, word) => {
    const w = squash(word);
    if (field.kind === 'person') {
      const full = people.filter((p) => squash(p.name) === w || (p.email || '').toLowerCase() === word.trim().toLowerCase());
      const first = people.filter((p) => squash(p.name).split(' ')[0] === w);
      return full[0]?.id || (first.length === 1 ? first[0].id : null);
    }
    if (field.kind === 'client') return clients.find((c) => squash(c.name) === w)?.id || null;
    return field.options.find(([, label]) => squash(label) === w)?.[0] || Object.entries(field.also || {}).find(([, words]) => words.includes(w))?.[0] || null;
  };
  // The words we need the person's help with.
  const unknown = useMemo(() => FIELDS.filter((f) => ['person', 'client', 'choice'].includes(f.kind)).map((f) => {
    const i = match.indexOf(f.id);
    if (i < 0) return null;
    const words = new Map();
    body.forEach((r) => { const v = (r[i] || '').trim(); if (v && !meaning(f, v)) words.set(squash(v), words.get(squash(v)) || v); });
    return words.size ? { field: f, words: [...words] } : null;
  }).filter(Boolean), [match, body, people, clients]); // eslint-disable-line react-hooks/exhaustive-deps

  const tooMany = (u) => u.words.length > 60;
  const pick = (field, word) => picked[field.id]?.[word];
  // A client we don't know is added, unless the person says otherwise.
  const unknownClient = (word) => { const p = pick({ id: 'client' }, word); return p === undefined ? (isOwner ? '+' : '') : p; };

  const result = useMemo(() => {
    const out = [];
    const lost = new Map(); // column -> how many cells couldn't be read
    let unnamed = 0;
    const cellOf = (r, id) => { const i = match.indexOf(id); return i < 0 ? '' : (r[i] || '').trim(); };
    const drop = (i) => lost.set(i, (lost.get(i) || 0) + 1);
    const resolve = (f, v) => (v ? meaning(f, v) || pick(f, squash(v)) || null : null);
    body.forEach((r, n) => {
      const title = cellOf(r, 'title').replace(/\s+/g, ' ');
      if (!title) { unnamed += 1; return; }
      const row = { title: title.slice(0, 200) };
      for (const f of FIELDS) {
        const v = cellOf(r, f.id);
        if (f.id === 'title') continue;
        if (f.kind === 'text') { if (v) row[f.id] = v; }
        else if (f.kind === 'link') { if (v) { if (isLink(v)) row[f.id] = v; else drop(at(f.id)); } }
        else if (f.kind === 'day') {
          const d = v ? parseDay(v, useOrder) : null;
          if (v && !d) drop(at(f.id));
          if (posts) row.publishOn = d; else row.deadline = dueAt(d || fallback.due);
        } else if (f.kind === 'person') row.assignedTo = resolve(f, v) || fallback.assignedTo;
        else if (f.kind === 'choice') row[f.id] = resolve(f, v) || f.empty || fallback[f.id];
        else if (f.kind === 'client') {
          const found = v ? meaning(f, v) : null;
          const chosen = v && !found ? unknownClient(squash(v)) : found;
          if (chosen === '+') row.clientName = v; else row.clientId = chosen || fallback.clientId || null;
        }
      }
      if (posts && row.caption) row.caption = row.caption.slice(0, 5000);
      match.forEach((m, i) => {
        if (!/^[fn]:/.test(m)) return;
        const v = (r[i] || '').trim();
        if (!v) return;
        const kind = kindAt(i);
        const value = kind === 'day' ? parseDay(v, useOrder) : kind === 'number' ? (isNumber(v) ? v : null) : kind === 'link' ? (isLink(v) ? v : null) : v.slice(0, 2000);
        if (value === null) { drop(i); return; }
        (row.custom ||= {})[m.startsWith('f:') ? m.slice(2) : `c${i}`] = value;
      });
      out.push({ line: n + (headed ? 2 : 1), row });
    });
    return { rows: out, lost, unnamed };
  }, [body, match, picked, fallback, useOrder, people, clients, fields, headed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rows whose own client or date belongs somewhere else are kept as they are.
  const outside = into ? result.rows.filter(({ row }) => !inSheet(row, into.sheet, into.timeZone)).length : 0;
  const newFields = match.map((m, i) => (m.startsWith('n:') ? { key: `c${i}`, name: columnName(i).slice(0, 60), type: m.slice(2) } : null)).filter(Boolean);
  const noClient = posts && result.rows.some(({ row }) => !row.clientId && !row.clientName);
  const stop = !match.includes('title') ? `Say which column is the ${posts ? 'hook or name' : 'task’s name'}.`
    : !result.rows.length ? 'No row has a name.' : result.rows.length > MAX_ROWS ? `You can bring in ${MAX_ROWS.toLocaleString('en-IN')} at a time. This has ${result.rows.length.toLocaleString('en-IN')}, so split it first.`
      : noClient ? 'Choose a client for the rows without one.' : !posts && !fallback.due ? 'Choose a due date for the rows without one.' : '';

  const add = async () => {
    setBusy(true); setError(''); setProblems([]);
    try {
      const data = { rows: result.rows.map((r) => r.row), newFields, newClients: isOwner, ...(into && { sheet: into.sheet.id }) };
      const res = await (posts ? calendarService.importPosts(data) : taskService.importTasks(data));
      showToast([res.message, res.clients && `${res.clients} new client${res.clients === 1 ? '' : 's'}.`, outside > 0 && `${outside === 1 ? 'One is' : `${outside} are`} not in ${into.sheet.name}: look under their own client, or in All tasks.`].filter(Boolean).join(' '), 'success');
      const first = posts && result.rows.map((r) => r.row.publishOn).filter(Boolean).sort()[0];
      navigate(posts ? `/calendar${first ? `?month=${first.slice(0, 7)}` : ''}` : back);
    } catch (err) {
      setError(err.data?.problems ? `Nothing was added. Fix ${err.data.problems.length === 1 ? 'this row' : 'these rows'} in your spreadsheet, or change the columns above.` : err.message);
      setProblems((err.data?.problems || []).map((p) => ({ line: result.rows[p.row - 1]?.line, message: p.message })));
      setBusy(false);
    }
  };

  const nameOf = (list, id) => list.find((x) => x.id === id)?.name;
  const show = (f, row) => {
    if (f.id === 'title') return row.title;
    if (f.kind === 'person') return nameOf(people, row.assignedTo);
    if (f.kind === 'client') return row.clientName ? `${row.clientName} (new)` : nameOf(clients, row.clientId);
    if (f.kind === 'day') { const d = posts ? row.publishOn : dayOf(row.deadline); return d ? new Date(`${d}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No date'; }
    if (f.kind === 'choice') return f.options.find(([k]) => k === row[f.id])?.[1];
    return row[f.id];
  };
  const shown = FIELDS.filter((f) => match.includes(f.id) || ['title', 'assignedTo', 'deadline', 'publishOn', 'client', 'status'].includes(f.id));

  return (
    <div className="max-w-[1100px] mx-auto space-y-4 pb-10">
      <nav aria-label="You are here" className="text-body text-mute"><Link to={back} className="hover:text-ink inline-flex items-center min-h-8">{posts ? 'Calendar' : 'Tasks'}</Link></nav>
      <h1 className="page-title">{posts ? 'Import a content calendar' : 'Import tasks'}</h1>

      {!sheet ? (
        <Card>
          <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }} className="rounded-xl border border-dashed border-line-strong px-5 py-9 text-center">
            <FileSpreadsheet className="w-7 h-7 mx-auto text-purple" aria-hidden="true" />
            <p className="mt-3 text-section font-semibold">Drop a CSV file here</p>
            <button type="button" onClick={() => input.current.click()} className="btn-ink mt-4"><Upload className="w-4 h-4" /> Choose a file</button>
            <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { choose(e.target.files[0]); e.target.value = ''; }} />
          </div>
          <Field id="im-paste" label="Or paste the cells" className="mt-5"><textarea id="im-paste" rows={3} value="" onChange={() => {}} onPaste={(e) => { e.preventDefault(); take(parseSheet(e.clipboardData.getData('text/plain'))); }} placeholder="Copy the rows in your sheet, with the titles above them, and paste here" className="field" /></Field>
          <dl className="mt-5 grid sm:grid-cols-2 gap-x-8 gap-y-3 text-body">
            <div><dt className="font-semibold">From Google Sheets</dt><dd className="text-mute">File, Download, Comma-separated values (.csv)</dd></div>
            <div><dt className="font-semibold">From Notion</dt><dd className="text-mute">The three dots on the database, Export, Markdown &amp; CSV. Unzip it and choose the .csv file.</dd></div>
          </dl>
          {error && <p role="alert" className="mt-5 rounded-xl bg-bad-soft px-4 py-3 text-body">{error}</p>}
        </Card>
      ) : (
        <>
          <Card title="What is in each column?" action={<button type="button" onClick={() => { setSheet(null); setError(''); setProblems([]); navigate('.', { replace: true, state: null }); }} className="btn-line btn-sm">Other file</button>}>
            <label className="flex items-center gap-2.5 min-h-9 mb-3 text-body w-fit cursor-pointer"><input type="checkbox" checked={headed} onChange={(e) => setHeaded(e.target.checked)} className="w-4 h-4 accent-purple" /> The first row has the column titles</label>
            <ul className="divide-y divide-line -my-2">
              {Array.from({ length: width }, (_, i) => (
                <li key={i} className="py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-1.5">
                  <div className="min-w-0 flex-1 basis-full sm:basis-0">
                    <p className="truncate text-body font-semibold">{columnName(i)}</p>
                    <p className="truncate text-small text-mute">{body.map((r) => r[i]).filter(Boolean).slice(0, 3).join(', ') || 'Empty'}</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-mute shrink-0 max-sm:hidden" aria-hidden="true" />
                  <select aria-label={`What is ${columnName(i)}?`} value={match[i]} onChange={(e) => { const v = e.target.value; setProblems([]); setMatch((cur) => cur.map((m, j) => (j === i ? v : v && !v.startsWith('n:') && m === v ? '' : m))); }} className={cn('field sm:!w-[270px] shrink-0', !match[i] && '!text-mute')}>
                    <option value="">Don’t bring in</option>
                    {FIELDS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                    {fields.length > 0 && <optgroup label="Your columns">{fields.map((f) => <option key={f.id} value={`f:${f.id}`}>{f.name}</option>)}</optgroup>}
                    {!posts && <optgroup label="As a new column">{NEW_KINDS.map(([k, l]) => <option key={k} value={`n:${k}`}>New column: {l}</option>)}</optgroup>}
                  </select>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Fill in the gaps" note={posts ? 'Used where your spreadsheet has nothing.' : 'Every task needs a person and a date. These are used where your spreadsheet has none.'}>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {!posts && <Field id="im-who" label="Assignee"><select id="im-who" value={fallback.assignedTo} onChange={(e) => setFallback((f) => ({ ...f, assignedTo: e.target.value }))} className="field">{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
              {!posts && <Field id="im-due" label="Due date"><input id="im-due" type="date" required min="2000-01-01" max="2100-12-31" value={fallback.due} onChange={(e) => setFallback((f) => ({ ...f, due: e.target.value }))} className="field" /></Field>}
              {!posts && !match.includes('type') && <Field id="im-type" label="Kind of work"><select id="im-type" value={fallback.type} onChange={(e) => setFallback((f) => ({ ...f, type: e.target.value }))} className="field">{TASK_FIELDS.find((f) => f.id === 'type').options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
              {posts && !match.includes('platform') && <Field id="im-platform" label="Platform"><select id="im-platform" value={fallback.platform} onChange={(e) => setFallback((f) => ({ ...f, platform: e.target.value }))} className="field">{POST_FIELDS.find((f) => f.id === 'platform').options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
              <Field id="im-client" label="Client"><select id="im-client" value={fallback.clientId} onChange={(e) => setFallback((f) => ({ ...f, clientId: e.target.value }))} className="field"><option value="">{posts ? 'Choose…' : 'No client'}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
              {!dates.sure && <Field id="im-order" label="Dates are written" hint={`${body.map((r) => r[match.findIndex((_, i) => kindAt(i) === 'day')]).find((v) => /^\s*\d{1,2}[-/.]\d/.test(v || '')) || ''} could be read two ways.`}><select id="im-order" value={useOrder} onChange={(e) => setOrder(e.target.value)} className="field"><option value="dmy">Day first (24/12)</option><option value="mdy">Month first (12/24)</option></select></Field>}
            </div>
          </Card>

          {unknown.map((u) => (
            <Card key={u.field.id} title={{ person: 'Who are these people?', client: 'New clients', choice: `${u.field.label}: what do these mean?` }[u.field.kind]}
              note={u.field.kind === 'client' && isOwner ? 'These aren’t in Velnox yet. They are added unless you choose another client.' : u.field.kind === 'client' ? 'Only the owner can add clients, so choose one you have.' : 'Velnox doesn’t know these words.'}>
              {tooMany(u) ? <p className="text-body">This column has {u.words.length} different values, so it is probably not the {u.field.label.toLowerCase()}. Choose something else for it above.</p> : (
                <ul className="grid sm:grid-cols-2 gap-x-8 gap-y-3">
                  {u.words.map(([key, word]) => (
                    <li key={key} className="flex items-center gap-3"><span className="min-w-0 flex-1 truncate text-body font-semibold" title={word}>{word}</span>
                      <select aria-label={`${word} means`} value={(u.field.kind === 'client' ? unknownClient(key) : pick(u.field, key)) || ''} onChange={(e) => setPicked((cur) => ({ ...cur, [u.field.id]: { ...cur[u.field.id], [key]: e.target.value } }))} className="field !w-[190px] shrink-0">
                        {u.field.kind === 'client' && isOwner && <option value="+">Add as a new client</option>}
                        <option value="">{u.field.kind === 'person' ? `${nameOf(people, fallback.assignedTo) || 'The person above'} (as above)` : u.field.kind === 'client' ? (fallback.clientId ? `${nameOf(clients, fallback.clientId)} (as above)` : 'No client') : u.field.options.find(([k]) => k === (u.field.empty || fallback[u.field.id]))?.[1]}</option>
                        {(u.field.kind === 'person' ? people : u.field.kind === 'client' ? clients : u.field.options.filter(([k]) => k !== (u.field.empty || fallback[u.field.id])).map(([k, l]) => ({ id: k, name: l }))).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </select></li>
                  ))}
                </ul>
              )}
            </Card>
          ))}

          <Card title={`How ${result.rows.length === 1 ? 'it' : 'they'} will look`} note={[
            result.unnamed > 0 && `${result.unnamed} row${result.unnamed === 1 ? '' : 's'} without a name ${result.unnamed === 1 ? 'is' : 'are'} left out.`,
            outside > 0 && `${outside} ${outside === 1 ? 'row has' : 'rows have'} another client or month, so ${outside === 1 ? 'it' : 'they'} won’t be in ${into.sheet.name}.`,
            ...[...result.lost].map(([i, n]) => `${n} ${n === 1 ? 'value' : 'values'} in ${columnName(i)} can’t be read and ${n === 1 ? 'is' : 'are'} left empty.`)
          ].filter(Boolean).join(' ') || undefined}>
            <div className="overflow-x-auto -mx-4 sm:-mx-6 px-4 sm:px-6">
              <table className="w-full text-body border-collapse">
                <thead><tr className="text-left text-small text-mute">{[...shown.map((f) => f.label), ...match.map((m, i) => (/^[fn]:/.test(m) ? columnName(i) : null)).filter(Boolean)].map((l, i) => <th key={i} className="!py-2 !pr-5 font-normal whitespace-nowrap border-b border-line">{l}</th>)}</tr></thead>
                <tbody>
                  {result.rows.slice(0, 6).map(({ line, row }) => (
                    <tr key={line}>{[...shown.map((f) => show(f, row)), ...match.map((m, i) => (/^[fn]:/.test(m) ? row.custom?.[m.startsWith('f:') ? m.slice(2) : `c${i}`] || '' : null)).filter((v) => v !== null)].map((v, i) => <td key={i} className="!py-2 !pr-5 border-b border-line max-w-[260px] truncate">{v || <span className="text-faint">Empty</span>}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.rows.length > 6 && <p className="mt-3 text-small text-mute">And {(result.rows.length - 6).toLocaleString('en-IN')} more.</p>}
          </Card>

          {error && (
            <div role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-body">
              <p className="font-semibold">{error}</p>
              {problems.length > 0 && <ul className="mt-1.5 space-y-0.5">{problems.slice(0, 10).map((p, i) => <li key={i}>Row {p.line}: {p.message}</li>)}{problems.length > 10 && <li>And {problems.length - 10} more.</li>}</ul>}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {stop && <p role="status" className="text-body text-mute">{stop}</p>}
            <button type="button" onClick={() => navigate(back)} className="btn-line">Cancel</button>
            <button type="button" onClick={add} disabled={busy || !!stop || unknown.some(tooMany)} className="btn-ink">{busy ? 'Adding…' : `Add ${noun(result.rows.length)}`}</button>
          </div>
        </>
      )}
    </div>
  );
};

export default ImportPage;
