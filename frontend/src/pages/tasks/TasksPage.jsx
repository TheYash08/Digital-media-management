import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, CircleCheckBig, Columns3, Download, FileSpreadsheet, List, Redo2, SearchX, Table2, Undo2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import clientService from '../../services/clientService';
import TaskCard from '../../components/tasks/TaskCard';
import { FilterButton, FilterChips, EMPTY_FILTERS } from '../../components/tasks/TaskFilters';
import { dueOf, groupByPerson, groupTasks, nextTask } from '../../components/tasks/taskGroups';
import TaskTable from '../../components/tasks/TaskTable';
import { BulkBar, FieldDialog, RefusedDialog } from '../../components/tasks/TableTools';
import useTableEdits from '../../components/tasks/useTableEdits';
import { ColumnsButton, SheetDialog, SheetTabs } from '../../components/tasks/SheetTabs';
import { LayoutSwitch, SheetCards, SheetSort, useSheetLayout } from '../../components/tasks/SheetCards';
import SheetsHome from '../../components/tasks/SheetsHome';
import { confirmDialog } from '../../components/ui/dialog';
import { dueAt, dayOf, saveText } from '../../utils/sheet';
import { aboutSheet, firstDue, inPlace, inSheet } from '../../utils/taskSheets';
import { isMonth } from '../../components/calendar/calendarUtils';
import { storageService } from '../../services/storageService';
import NewTaskMenu from '../../components/tasks/NewTaskMenu';
import TaskDetailModal from '../../components/tasks/TaskDetailModal';
import TaskCreateModal from '../../components/tasks/TaskCreateModal';
import Avatar from '../../components/common/Avatar';
import EmptyState from '../../components/common/EmptyState';
import SlideTabs from '../../components/ui/tabs';
import { isValidDay, isValidDateField } from '../../utils/taskDateFilter';
import { StatusMark, getStatusConfig, formatUrgencyDot } from '../../utils/formatters';

const PAGE_SIZE = 50;
const BOARD_SIZE = 200; // columns need the whole picture, so the board and the table ask for more
const TAB_STATUS = { changes: 'changes_requested', approval: 'shared_for_approval', completed: 'finished' };
const BOARD = [
  ['Not started', ['not_started']],
  ['In progress', ['changes_requested', 'in_progress']],
  ['Needs approval', ['shared_for_approval']],
  ['Approved', ['finished']]
];
const VIEW_KEY = 'velnox_tasks_view';
const BOARD_KEY = 'velnox_tasks_board_by';

const readFilters = (params) => ({
  search: params.get('search') || '',
  status: params.get('status') || '',
  urgency: params.get('urgency') || '',
  type: params.get('type') || '',
  // ?clientId=<id>, or "none" for internal work
  clientId: params.get('clientId') || '',
  date: isValidDay(params.get('date')) ? params.get('date') : '',
  month: isMonth(params.get('month')) ? params.get('month') : '',
  dateBy: isValidDateField(params.get('dateBy')) ? params.get('dateBy') : 'due'
});

// One line in the list. It drops details as the column gets narrower, never
// the title, the status or the date.
const Row = ({ task, assignee, showAssignee, selected, onOpen }) => {
  const due = dueOf(task);
  const status = getStatusConfig(task.status);
  return (
    <li>
      <button type="button" data-task={task.id} onClick={() => onOpen(task)} aria-current={selected || undefined}
        className={`relative w-full text-left flex items-center gap-3 px-3 min-h-[60px] py-2 rounded-lg transition-colors ${selected ? 'bg-purple-soft' : 'hover:bg-mist'}`}>
        <StatusMark status={task.status} size={20} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-read font-semibold text-ink">{task.title}</span>
            {formatUrgencyDot(task.urgency)}
          </span>
          <span className="block truncate text-small text-mute">
            <span className={`@2xl:hidden ${status.badgeClass}`}>{status.label}</span>{task.clientName && <><span className="@2xl:hidden">, </span>{task.clientName}</>}
          </span>
        </span>
        <span className={`hidden @2xl:block w-32 shrink-0 text-body ${status.badgeClass}`}>{status.label}</span>
        {showAssignee && (
          <span className="shrink-0 flex items-center gap-2 @3xl:w-40" title={assignee?.name || 'Nobody yet'}>
            <Avatar name={assignee?.name || '?'} src={assignee?.avatarUrl} size={26} />
            <span className="hidden @3xl:block truncate text-body text-ink">{assignee?.name || 'Nobody yet'}</span>
            <span className="@3xl:hidden sr-only">{assignee?.name || 'Nobody yet'}</span>
          </span>
        )}
        <span className={`num shrink-0 min-w-[64px] text-right text-body ${due.late ? 'text-bad font-semibold' : due.today ? 'text-ink font-semibold' : 'text-mute'}`}>{due.text}</span>
      </button>
    </li>
  );
};

export const TasksPage = () => {
  const { user, isOwner, isManager } = useAuth();
  const { showToast } = useNotifications();
  const navigate = useNavigate();
  const lead = isOwner || isManager;
  const [params, setParams] = useSearchParams();

  const [tasks, setTasks] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({});
  const [loadingMore, setLoadingMore] = useState(false);
  const [users, setUsers] = useState([]);
  const [clients, setClients] = useState([]);
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setViewState] = useState(() => { if (params.get('sheet') || params.get('all')) return 'table'; try { return localStorage.getItem(VIEW_KEY) || 'list'; } catch { return 'list'; } });
  const setView = (v) => { setViewState(v); keepSheet(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private window */ } };
  // Leads can also see the board with one column per person.
  const [boardBy, setBoardByState] = useState(() => { try { return localStorage.getItem(BOARD_KEY) === 'person' ? 'person' : 'status'; } catch { return 'status'; } });
  const setBoardBy = (v) => { setBoardByState(v); try { localStorage.setItem(BOARD_KEY, v); } catch { /* private window */ } };
  const byPerson = lead && boardBy === 'person';
  const pageSize = view === 'list' ? PAGE_SIZE : BOARD_SIZE;
  const [sort, setSort] = useState({ by: '', desc: false }); // the table's columns
  const sortKey = view === 'table' && sort.by ? `${sort.by}|${sort.desc ? 'desc' : 'asc'}` : '';
  const [tab, setTab] = useState('all');
  const listRef = useRef(null);
  const asked = useRef(0);

  // Filters live in the address, so a link or the Back button brings them back.
  const paramKey = params.toString();
  const filters = useMemo(() => readFilters(new URLSearchParams(paramKey)), [paramKey]);
  const taskId = params.get('taskId');
  const setFilter = (change) => setParams((cur) => {
    const next = new URLSearchParams(cur);
    Object.entries(change).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    return next;
  }, { replace: true });

  // ---------- Where you are in the sheets ----------
  // The table is kept client by client, like Files:
  //   /tasks                     the client cards
  //   /tasks?clientId=<id|none>  one client, or General
  //   /tasks?all=1               every client at once
  // &cards=1 shows the sheets kept there as cards; without a client, every sheet.
  // and &sheet=<id> for one of the sheets kept there. Lists and boards read
  // clientId as an ordinary filter, so switching the view keeps the client.
  const inTable = view === 'table';
  const sheetId = inTable ? params.get('sheet') || '' : '';
  const all = inTable && !!params.get('all');
  const [sheets, setSheets] = useState([]);
  const [places, setPlaces] = useState(null);
  const [placesError, setPlacesError] = useState('');
  const sheet = sheets.find((s) => s.id === sheetId) || null;
  const narrowed = ['search', 'status', 'urgency', 'type', 'date', 'month'].some((k) => filters[k]);
  const place = !inTable ? '' : sheet?.place || (!all && filters.clientId) || (all || sheetId || narrowed ? 'all' : '');
  const atHome = inTable && !place;
  const inCards = inTable && !!place && !sheetId && !!params.get('cards');
  const front = atHome || inCards; // cards instead of a table
  const ofClient = !!place && place !== 'all'; // the client is where you are, not a filter
  const placeName = place === 'none' ? 'General' : place === 'all' ? (lead ? 'All tasks' : 'All my tasks')
    : places?.find((p) => p.place === place)?.name || clients.find((c) => c.id === place)?.name || sheet?.clientName || 'Client';
  // What this place holds, even when no month is open: a task that gets another client leaves it.
  const here = sheet || (ofClient ? { id: '', place, name: placeName, clientId: place === 'none' ? null : place, clientName: place === 'none' ? null : placeName, month: null } : null);
  const go = (to) => setParams(new URLSearchParams(Object.entries(to).filter(([, v]) => v))); // a real step, so Back works
  // Links that only name a sheet, or only filter, get the full address.
  useEffect(() => {
    if (!place || (sheetId && !sheet)) return;
    if (place === 'all' ? !all : all || filters.clientId !== place) setFilter(place === 'all' ? { all: '1' } : { all: '', clientId: place });
  }, [place, sheetId, sheet?.id, all, filters.clientId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Leaving the table remembers where you were in it.
  const lastPlace = useRef(null);
  const keepSheet = (v) => {
    if (v !== 'table' && inTable) {
      lastPlace.current = { sheet: sheetId, all: all ? '1' : '', clientId: filters.clientId };
      if (sheetId || all) setFilter({ sheet: '', all: '' });
    } else if (v === 'table' && lastPlace.current?.clientId === filters.clientId) setFilter({ sheet: lastPlace.current.sheet, all: lastPlace.current.all });
  };
  const clearFilters = () => { setTab('all'); setFilter({ ...EMPTY_FILTERS, clientId: ofClient ? place : '' }); };
  const filterKey = JSON.stringify(filters);

  // The server pages, filters and counts; the browser only holds what's shown.
  const askFor = useCallback(() => {
    const f = JSON.parse(filterKey);
    let range = {};
    if (f.date) {
      const from = new Date(`${f.date}T00:00:00`);
      const to = new Date(from);
      to.setDate(to.getDate() + 1);
      range = { dateFrom: from.toISOString(), dateTo: to.toISOString(), dateBy: f.dateBy };
    }
    const [by, dir] = sortKey.split('|');
    if (f.month) range = { month: f.month, dateBy: f.dateBy };
    return { status: TAB_STATUS[tab] || f.status, urgency: f.urgency, type: f.type, search: f.search, clientId: f.clientId, sheet: sheetId, ...range, sort: by, dir };
  }, [filterKey, tab, sortKey, sheetId]);
  const queryFor = useCallback((offset) => taskService.getTasks({ ...askFor(), limit: pageSize, offset }), [askFor, pageSize]);

  const loadPlaces = useCallback(() => taskService.getPlaces().then((r) => { setPlaces(r.places || []); setPlacesError(''); }).catch((err) => setPlacesError(err.message || 'The clients did not load.')), []);
  const loadTasks = useCallback(async () => {
    asked.current += 1;
    const mine = asked.current;
    if (front) { loadPlaces(); return; }
    try {
      const res = await queryFor(0);
      if (mine !== asked.current) return; // a newer filter already answered
      setTasks(res.tasks || []);
      setTotal(res.total ?? (res.tasks || []).length);
      setCounts(res.counts || {});
      setError('');
    } catch (err) {
      if (mine !== asked.current) return;
      if (err.data?.code === 'SHEET_GONE') { live.current.sheetGone(); return; }
      setError(err.message || 'The tasks did not load.');
    } finally {
      if (mine === asked.current) setIsLoading(false);
    }
  }, [queryFor, front, loadPlaces]);
  // The cards show no tasks, so the next client starts empty instead of with the last one's rows.
  useEffect(() => { if (front) { setTasks([]); setTotal(0); setCounts({}); setTab('all'); setIsLoading(true); } }, [front]);

  useEffect(() => {
    loadTasks();
    window.addEventListener('task-created', loadTasks);
    return () => window.removeEventListener('task-created', loadTasks);
  }, [loadTasks]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await queryFor(tasks.length);
      setTasks((cur) => [...cur, ...(res.tasks || []).filter((t) => !cur.some((c) => c.id === t.id))]);
      setTotal(res.total ?? total);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    userService.getUsers().then((res) => setUsers(res.users || [])).catch(() => {});
  }, []);
  useEffect(() => {
    if (lead) clientService.getClients().then((res) => setClients(res.clients || [])).catch(() => setClients([]));
  }, [lead]);
  const people = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  // ?taskId= decides which task is open, even one that isn't on this page.
  const open = (task) => { setSelected(task); setFilter({ taskId: task.id }); };
  const close = useCallback(() => {
    setSelected(null);
    setParams((cur) => { const next = new URLSearchParams(cur); next.delete('taskId'); return next; }, { replace: true });
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-task="${taskId}"]`)?.focus({ preventScroll: true }));
  }, [setParams, taskId]);
  useEffect(() => {
    if (!taskId) { setSelected(null); return undefined; }
    if (selected?.id === taskId) return undefined;
    let alive = true;
    taskService.getTaskById(taskId).then((r) => {
      if (!alive || !r.task) return;
      setSelected(r.task);
      if (atHome) setFilter({ clientId: r.task.clientId || 'none', cards: '' }); // a link to a task opens in its client
    }).catch(() => { if (alive) close(); });
    return () => { alive = false; };
  }, [taskId]); // eslint-disable-line react-hooks/exhaustive-deps

  const updated = (task, { quiet } = {}) => {
    const before = tasks.find((t) => t.id === task.id);
    if (!quiet && here && before && inSheet(before, here, timeZone) && !inSheet(task, here, timeZone)) {
      const was = { ...((before.clientId || null) !== (task.clientId || null) && { clientId: before.clientId || null }), ...(before.deadline !== task.deadline && { deadline: before.deadline }) };
      sayLeft(here, [{ before, after: task }], () => edits.putBack([{ id: task.id, before: was, after: Object.fromEntries(Object.keys(was).map((k) => [k, task[k] ?? null])) }]));
    }
    setSelected(task);
    setTasks((cur) => cur.map((t) => (t.id === task.id ? { ...t, ...task } : t)));
    if (!quiet) loadTasks();
  };

  // Another sheet never shows the last one's rows while its own are loading, or
  // when they fail to load. Rows that belong in both can stay.
  useLayoutEffect(() => {
    if (!inTable || front) return;
    const kept = here ? tasks.filter((t) => inSheet(t, here, timeZone)) : tasks;
    if (kept.length === tasks.length && kept.length) return;
    setTasks(kept);
    setTotal(kept.length);
    if (!kept.length) setIsLoading(true);
  }, [sheetId, filters.clientId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- The table ----------
  const [fields, setFields] = useState([]);
  const [fieldDialog, setFieldDialog] = useState(null); // { field } or {} for a new one
  const [checkedIds, setChecked] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  useEffect(() => { if (inTable) taskService.getFields().then((r) => setFields(r.fields || [])).catch(() => {}); }, [inTable]);
  useEffect(() => { setChecked(new Set()); }, [filterKey, tab, view, sheetId]);
  // Only what is on the screen can be ticked.
  const checked = useMemo(() => new Set(tasks.filter((t) => checkedIds.has(t.id)).map((t) => t.id)), [tasks, checkedIds]);

  // ---------- Sheets ----------
  const [timeZone, setTimeZone] = useState('Asia/Kolkata');
  const [sheetDialog, setSheetDialog] = useState(null); // { sheet } or {} for a new one
  const tabs = sheets.filter((s) => s.place === place); // the sheets kept here
  const loadSheets = useCallback(() => taskService.getSheets().then((r) => { setSheets(r.sheets || []); setTimeZone(r.timeZone); return r.sheets || []; }).catch(() => null), []);
  useEffect(() => {
    // A sheet with nothing of yours in it isn't in your list, so it can't stay open.
    if (inTable) loadSheets().then((list) => { if (list && sheetId && !list.some((s) => s.id === sheetId)) setFilter({ sheet: '' }); });
    if (inTable) loadPlaces();
  }, [inTable]); // eslint-disable-line react-hooks/exhaustive-deps
  // The same goes for a client you have no work for, or one that was deleted.
  useEffect(() => {
    if (ofClient && places && (!lead || clients.length > 0) && !places.some((p) => p.place === place) && !clients.some((c) => c.id === place)) go({});
  }, [ofClient, place, places, clients]); // eslint-disable-line react-hooks/exhaustive-deps
  // What the open sheet decides can't also be a filter.
  useEffect(() => { if (sheet?.id) taskService.sheetOpened(sheet.id).catch(() => {}); }, [sheet?.id]);
  const [layout, setLayout] = useSheetLayout();
  const [cardSort, setCardSort] = useState('opened');
  const goSheet = (s) => go({ ...(s.place === 'all' ? { all: '1' } : { clientId: s.place }), sheet: s.id });
  const openSheet = (id) => setFilter({ sheet: id, ...(sheets.find((x) => x.id === id)?.month && { month: '', date: '' }) });
  const patchSheet = (next) => setSheets((cur) => cur.map((s) => (s.id === next.id ? { ...s, ...next } : s)));
  const saveSheet = async (data) => {
    try {
      if (sheetDialog.sheet) patchSheet((await taskService.updateSheet(sheetDialog.sheet.id, data)).sheet);
      else {
        const { place: whose, ...rest } = data;
        const made = (await taskService.addSheet({ ...rest, clientId: whose === 'all' ? null : whose })).sheet;
        setSheets((cur) => [...cur, made]);
        if (front) goSheet(made); else setFilter({ sheet: made.id, month: '', date: '' });
      }
      setSheetDialog(null);
      return null;
    } catch (err) { return err.message; }
  };
  // How many tasks a new sheet for this month would start with.
  const countIn = useCallback((whose, month) => taskService.getTasks({ clientId: whose === 'all' ? '' : whose, month, dateBy: 'due', limit: 1, offset: 0 }).then((r) => r.total), []);
  const choices = place ? [{ place, name: placeName }] : [...(places || []).filter((p) => p.status !== 'archived').map((p) => ({ place: p.place, name: p.place === 'none' ? 'General (no client)' : p.name })), { place: 'all', name: 'Every client' }];
  const moveSheet = async (from, to) => {
    const next = [...tabs];
    next.splice(to, 0, ...next.splice(from, 1));
    setSheets((cur) => [...cur.filter((s) => s.place !== place), ...next]);
    try { await taskService.orderSheets(next.map((s) => s.id)); } catch (err) { problem(err.message); loadSheets(); }
  };
  const deleteSheet = async (s) => {
    if (!(await confirmDialog({ title: `Delete the sheet ${s.name}?`, body: `No task is deleted. They all stay in ${s.clientName || (s.place === 'none' ? 'General' : 'All tasks')}. The sheet goes for your whole team.`, action: 'Delete sheet', danger: true }))) return;
    try {
      await taskService.deleteSheet(s.id);
      showToast('Sheet deleted. Its tasks are still here.', 'success');
      setFilter({ sheet: '' });
      setSheets((cur) => cur.filter((x) => x.id !== s.id));
    } catch (err) { problem(err.message); loadSheets(); }
  };
  // Boxes can be ticked faster than they are saved, so they are saved in turn.
  const columnLine = useRef(Promise.resolve());
  const setColumns = (columns) => {
    const { id } = sheet;
    patchSheet({ id, columns });
    columnLine.current = columnLine.current.then(() => taskService.updateSheet(id, { columns })).catch((err) => { problem(err.message); loadSheets(); });
  };
  // A task that no longer fits the open sheet leaves it. Say where it is now,
  // and offer to put it back. list: [{ before, after }]
  const sayLeft = (from, list, undo) => {
    const now = list.map(({ after }) => after);
    const other = now[0].clientId || null;
    const to = from.place === 'all' || now.every((t) => inPlace(t, from.place))
      ? sheets.find((s) => s.place === from.place && s.id !== from.id && now.every((t) => inSheet(t, s, timeZone)))?.name || (from.place === 'all' ? 'All tasks' : 'All')
      : now.every((t) => (t.clientId || null) === other) ? (other ? now[0].clientName || 'another client' : 'General') : 'other clients';
    const one = list.length === 1;
    showToast(`${one ? `“${list[0].after.title.slice(0, 60)}”` : `${list.length} tasks`} left ${from.name}. Now in ${to}.`, 'info', { label: 'Undo', onClick: undo });
  };
  const sheetGone = () => { problem('That sheet was deleted. Its tasks are still here.'); setFilter({ sheet: '' }); loadSheets(); };
  // For work that finishes later, when another sheet may be open.
  const live = useRef({});
  live.current = { sheetGone, loadTasks };

  const [refused, setRefused] = useState(null); // the cells a paste, a fill or an undo could not save
  const problem = useCallback((message, kind = 'error') => showToast(message, kind), []); // eslint-disable-line react-hooks/exhaustive-deps
  const edits = useTableEdits({
    tasks, setTasks, setTotal, setSelected, clients, here, timeZone, reload: loadTasks, say: problem, onLeft: sayLeft,
    // One goes in a message; more, or one while another message is up, get a list.
    onRefused: (list, busy) => { if (list.length === 1 && list[0].key && !busy) problem(`“${list[0].title.slice(0, 60)}” was not changed. ${list[0].message}`); else setRefused(list); }
  });
  const { edit, undo, redo } = edits;
  useEffect(() => {
    if (!inTable || front) return undefined;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target.closest?.('input:not([type="checkbox"]), textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      e.preventDefault();
      if (key === 'y' || e.shiftKey) redo(); else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inTable, front, undo, redo]);

  // A new row starts as what you are looking at: the sheet's client and month.
  const fill = {
    clientId: filters.clientId !== 'none' ? filters.clientId : '',
    month: sheet?.month || (filters.dateBy === 'due' ? filters.month : '')
  };
  const addTask = async (title) => {
    try {
      const { task } = await taskService.createTask({ title, type: filters.type || 'video_editing', assignedTo: user.id, deadline: dueAt(firstDue(fill.month, timeZone)), clientId: fill.clientId || null });
      setTasks((cur) => [task, ...cur]);
      setTotal((n) => n + 1);
      return true;
    } catch (err) { problem(err.message); return false; }
  };
  const importUrl = `/tasks/import${sheet ? `?sheet=${sheet.id}` : fill.clientId ? `?clientId=${fill.clientId}` : ''}`;
  const created = (task) => {
    loadTasks();
    if (here && task && !inSheet(task, here, timeZone)) showToast(`Task created. It isn’t in ${here.name}: it has another client or month.`, 'success');
  };
  const exportCsv = async (ids) => {
    setBulkBusy(true);
    try {
      const res = await taskService.exportCsv(ids ? {} : askFor(), ids);
      saveText(`${[ofClient && placeName, sheet?.name].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]/g, ' ') || 'Tasks'} ${dayOf(new Date())}.csv`, res.csv);
      showToast(`${res.count} task${res.count === 1 ? '' : 's'} exported`, 'success');
    } catch (err) { problem(err.message); }
    setBulkBusy(false);
  };
  const applyToChecked = async (changes) => {
    const ids = [...checked];
    setBulkBusy(true);
    await edit(ids.map((id) => ({ id, changes })), { whole: true }); // the rows themselves show it worked; a message would cover the bar
    setBulkBusy(false);
  };
  const deleteChecked = async () => {
    const ids = [...checked];
    const many = ids.length !== 1;
    if (!(await confirmDialog({ title: many ? `Delete ${ids.length} tasks?` : 'Delete this task?', body: `${many ? 'They go' : 'It goes'}, with ${many ? 'their' : 'its'} comments and history. The owner can bring ${many ? 'them' : 'it'} back for 7 days.`, action: many ? 'Delete tasks' : 'Delete task', danger: true }))) return;
    setBulkBusy(true);
    try {
      const gone = [];
      for (let i = 0; i < ids.length; i += 200) gone.push((await taskService.deleteMany(ids.slice(i, i + 200))).deletedId);
      const undo = async () => {
        try { for (const id of gone) await storageService.restore(id); showToast('Brought back', 'success'); } catch (err) { problem(err.message); }
        live.current.loadTasks();
      };
      showToast(many ? `${ids.length} tasks deleted` : 'Task deleted', 'success', isOwner ? { label: 'Undo', onClick: undo } : null);
    } catch (err) { problem(err.message); }
    setChecked(new Set());
    setBulkBusy(false);
    loadTasks();
  };
  const onField = async (what, field) => {
    if (what === 'hide') { setColumns(sheet.columns.filter((c) => c !== field.id)); return; }
    if (what !== 'delete') { setFieldDialog({ field: what === 'edit' ? field : null }); return; }
    if (!(await confirmDialog({ title: `Delete the column ${field.name}?`, body: `Everything in it goes, on every task${sheets.length ? ' and in every sheet' : ''}, for good.${sheet ? ' To only take it off this sheet, use Columns.' : ''}`, action: 'Delete column', danger: true }))) return;
    try { await taskService.deleteField(field.id); setFields((cur) => cur.filter((f) => f.id !== field.id)); } catch (err) { problem(err.message); }
  };
  const saveField = async (data) => {
    const { field } = fieldDialog;
    try {
      const res = await (field ? taskService.updateField(field.id, data) : taskService.addField({ ...data, sheet: sheet?.id }));
      if (!field && sheet) patchSheet({ id: sheet.id, columns: [...sheet.columns, res.field.id] });
      setFields((cur) => (field ? cur.map((f) => (f.id === field.id ? res.field : f)) : [...cur, res.field]));
      setFieldDialog(null);
      return null;
    } catch (err) { return err.message; }
  };
  const VIEWS = [{ id: 'list', name: 'List', icon: List }, { id: 'board', name: 'Board', icon: Columns3 }, { id: 'table', name: 'Sheets', icon: Table2 }];
  const viewSwitch = <SlideTabs look="pill" label="View" value={view} onChange={setView} tabs={VIEWS} />;
  const filterProps = { filters: ofClient ? { ...filters, clientId: '' } : filters, setFilter, clients };
  const filterButton = <FilterButton {...filterProps} compact={inTable} showClients={lead && !ofClient} showMonth={!sheet?.month} />;
  const sheetButtons = inTable && (
    <>
      {(edits.canUndo || edits.canRedo) && (
        <span className="flex items-center">
          <button type="button" onClick={undo} disabled={!edits.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className="btn-icon"><Undo2 className="w-[18px] h-[18px]" /></button>
          <button type="button" onClick={redo} disabled={!edits.canRedo} aria-label="Redo" title="Redo (Ctrl+Y)" className="btn-icon max-sm:disabled:hidden"><Redo2 className="w-[18px] h-[18px]" /></button>
        </span>
      )}
      {lead && sheet && <ColumnsButton key={sheet.id} sheet={sheet} fields={fields} onChange={setColumns} />}
      {lead && <button type="button" onClick={() => navigate(importUrl)} className="btn-line btn-sm max-sm:hidden" title="Bring in tasks from Google Sheets, Notion or a CSV file"><FileSpreadsheet className="w-4 h-4" /> Import</button>}
      <button type="button" onClick={() => exportCsv()} disabled={bulkBusy || !total} aria-label="Export" className="btn-line btn-sm max-sm:!px-3" title="Download these tasks as a CSV file"><Download className="w-4 h-4" /><span className="max-sm:hidden"> Export</span></button>
    </>
  );

  const sheetActions = { onNew: () => setSheetDialog({}), onRename: (s) => setSheetDialog({ sheet: s }), onDelete: deleteSheet };

  // Up and down arrows walk the list.
  const onKeyDown = (e) => {
    if (inTable) return; // the table has its own keys
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...listRef.current.querySelectorAll('[data-task]')];
    const at = rows.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    rows[at + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
  };

  const filtering = narrowed || (!ofClient && !!filters.clientId);
  const plain = tab === 'all' && !filtering;
  const groups = useMemo(() => groupTasks(tasks), [tasks]);
  const columns = useMemo(() => (byPerson ? groupByPerson(tasks, people) : BOARD.map(([label, keys]) => ({
    id: label, label, mark: keys[keys.length - 1], tasks: tasks.filter((t) => keys.includes(t.status))
  }))), [byPerson, tasks, people]);
  const more = tasks.length < total;
  const next = !lead && plain ? nextTask(tasks) : null;

  return (
    <div className="lg:h-full flex">
      <section className={`@container relative flex-1 min-w-0 flex flex-col lg:h-full ${inTable && !front ? 'max-lg:min-h-[calc(100dvh-120px)]' : ''}`} aria-label="Tasks">
        <div className="px-4 sm:px-6 lg:px-8 pt-5 lg:pt-6 shrink-0">
          {inTable && !atHome && (
            <nav aria-label="You are here" className="flex items-center text-body -ml-1.5 -mt-1">
              <button type="button" onClick={() => go({})} className="px-1.5 min-h-8 rounded text-mute hover:text-ink inline-flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5 rotate-180" aria-hidden="true" />All clients</button>
            </nav>
          )}
          <div className="flex items-center justify-between gap-3 min-h-10">
            <h1 className="page-title min-w-0 truncate">{inTable && !atHome ? placeName : lead ? 'Tasks' : 'My tasks'}</h1>
            {lead && <NewTaskMenu onSingle={() => setCreating(true)} clientId={fill.clientId} importUrl={importUrl} />}
          </div>
          {inCards && (
            <div className="mt-3 pb-3 flex flex-wrap items-center gap-1 border-b border-line">
              <SheetSort value={cardSort} onChange={setCardSort} /><LayoutSwitch value={layout} onChange={setLayout} /><span className="ml-auto">{viewSwitch}</span>
            </div>
          )}
          {!front && (
            <>
              <div className="mt-3 flex items-end gap-3 border-b border-line">
                <SlideTabs className="flex-1 min-w-0 !border-0" label="Show" value={tab} onChange={setTab} tabs={[
                  { id: 'all', label: inTable ? 'Any status' : 'All' },
                  { id: 'approval', label: 'Needs approval', count: counts.shared_for_approval },
                  { id: 'changes', label: 'Changes asked', count: counts.changes_requested },
                  { id: 'completed', label: 'Approved' }
                ]} />
                {/* The table has more buttons, so they get a row of their own sooner. */}
                <div className={`hidden items-center gap-2 pb-1.5 ${inTable ? '@4xl:flex' : 'sm:flex'}`}>{filterButton}{sheetButtons}{viewSwitch}</div>
              </div>
              <div className={`mt-3 pb-3 flex flex-wrap items-center justify-between gap-2 ${inTable ? '@4xl:hidden' : 'sm:hidden'}`}>
                <span className="flex flex-wrap gap-2 max-sm:gap-1.5">{filterButton}{sheetButtons}</span>{viewSwitch}
              </div>
              <div className="my-3 empty:hidden"><FilterChips {...filterProps} onClear={clearFilters} /></div>
            </>
          )}
        </div>
        {atHome && (
          <SheetsHome places={places} error={placesError} onRetry={loadPlaces} lead={lead} viewSwitch={viewSwitch} sheets={sheets} showSheets={!!params.get('cards')} onShowSheets={(on) => setFilter({ cards: on ? '1' : '' })}
            onOpen={(p) => go({ clientId: p, cards: sheets.some((s) => s.place === p) ? '1' : '' })} onAll={() => go({ all: '1' })} onSheet={goSheet} {...sheetActions} onSearch={(text) => go({ all: '1', search: text })} />
        )}

        {inCards && (
          <div className="flex-1 lg:min-h-0 lg:overflow-y-auto px-4 sm:px-6 lg:px-8 pt-4 pb-28">
            <SheetCards key={place} place={place} allName={lead ? 'All tasks' : 'All my tasks'} sheets={tabs} layout={layout} sort={cardSort} lead={lead} onOpen={(c) => (c.id ? goSheet(c) : go(ofClient ? { clientId: place } : { all: '1' }))} {...sheetActions} />
          </div>
        )}

        {!front && <div ref={listRef} onKeyDown={onKeyDown} className={inTable ? 'flex-1 lg:min-h-0 flex flex-col' : 'flex-1 lg:min-h-0 lg:overflow-y-auto px-1 sm:px-3 lg:px-5 pb-8'}>
          {error && (
            <div className="m-3 p-4 rounded-xl border border-bad/30 flex flex-wrap items-center justify-between gap-3" role="alert">
              <p className="text-body text-ink">{error}</p><button type="button" onClick={loadTasks} className="btn-line btn-sm">Try again</button>
            </div>
          )}
          {isLoading ? (
            <div className="px-3 pt-4 space-y-2 animate-pulse" aria-label="Loading tasks">{[...Array(7)].map((_, i) => <div key={i} className="h-[52px] rounded-lg bg-mist" />)}</div>
          ) : inTable && (lead || tasks.length > 0) ? (
            <div className="flex-1 min-h-0">
              <TaskTable tasks={tasks} people={people} clients={clients} fields={fields} columns={sheet?.columns} noClient={ofClient} lead={lead} selectedId={selected?.id} sort={sort} onSort={setSort} checked={checked} setChecked={setChecked}
                onOpen={open} onEdit={edit} onAdd={addTask} onPasteRows={(rows) => navigate(importUrl, { state: { rows } })} onProblem={problem} onField={onField}
                footer={more ? <button type="button" onClick={loadMore} disabled={loadingMore} className="btn-line">{loadingMore ? 'Loading…' : `Show ${Math.min(pageSize, total - tasks.length)} more of ${total}`}</button>
                  : tasks.length === 0 && !error ? <p className="text-body text-mute">{plain ? (here ? `No tasks yet ${aboutSheet(here)}.` : 'No tasks yet.') : <>No tasks match. <button type="button" onClick={clearFilters} className="text-purple-deep font-semibold underline underline-offset-4">Show all tasks</button></>}</p> : null} />
            </div>
          ) : tasks.length === 0 && !error ? (
            plain
              ? <EmptyState icon={CircleCheckBig} title={lead ? 'No tasks yet' : 'Nothing assigned to you'} description={lead ? 'Write the first brief and give it to someone.' : 'New work shows up here, with its brief and date.'} actionLabel={lead ? 'New task' : undefined} onAction={() => setCreating(true)} />
              : <div className="text-center"><EmptyState icon={SearchX} title="No tasks match" description="Take a filter off to see more." /><button type="button" onClick={clearFilters} className="btn-line -mt-8">Show all tasks</button></div>
          ) : view === 'board' ? (
            <>
              {lead && (
                <div className="px-3 pt-4">
                  <SlideTabs look="pill" label="Group the board" value={boardBy} onChange={setBoardBy} tabs={[{ id: 'status', label: 'By status' }, { id: 'person', label: 'By person' }]} />
                </div>
              )}
              {/* People can be many, so on a computer their columns wrap instead of running off the side. */}
              <div className={`relative flex gap-4 overflow-x-auto sm:[scrollbar-width:none] px-3 scroll-px-3 pt-4 pb-2 snap-x ${byPerson ? 'sm:grid sm:grid-cols-[repeat(auto-fill,minmax(250px,1fr))] sm:gap-y-8' : ''}`}>
                {columns.map((c) => (
                  <section key={c.id} aria-label={c.label} className="snap-start flex-1 min-w-[250px]">
                    <h2 className="flex items-center gap-2 pb-3 text-body font-semibold">
                      {c.mark ? <StatusMark status={c.mark} /> : <Avatar name={c.person ? c.label : '?'} src={c.person?.avatarUrl} size={24} />}
                      <span className="truncate">{c.label}</span> <span className="num font-normal text-mute">{c.tasks.length}{more && '+'}</span>
                    </h2>
                    <div className="space-y-2">
                      {c.tasks.map((t) => <TaskCard key={t.id} task={t} assignee={lead && !byPerson ? people.get(t.assignedTo) : null} showStatus={byPerson} selected={selected?.id === t.id} onClick={open} />)}
                      {c.tasks.length === 0 && <p className="text-small text-mute">Nothing here.</p>}
                    </div>
                  </section>
                ))}
              </div>
            </>
          ) : (
            <>
              {next && (
                <div className="dark mx-3 mt-4 rounded-xl bg-ink text-white p-4 pl-5 flex flex-wrap items-center gap-x-4 gap-y-3">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="text-small text-purple-bright">{next.status === 'changes_requested' ? 'Fix this first' : next.status === 'in_progress' ? 'You’re working on' : 'Start with this'}</p>
                    <p className="text-section font-semibold break-words">{next.title}</p>
                    <p className="text-small text-mute-dark">{[next.clientName, dueOf(next).late ? `was due ${dueOf(next).text}` : next.deadline ? `due ${dueOf(next).text}` : null].filter(Boolean).join(', ')}</p>
                  </div>
                  <button type="button" onClick={() => open(next)} className="btn-white">Open task</button>
                </div>
              )}
              {groups.map((g) => (
                <section key={g.id} aria-label={g.label} className="pt-5">
                  <h2 className="px-3 pb-1.5 text-body font-semibold text-ink">{g.label} <span className="num font-normal text-mute ml-1">{g.tasks.length}</span></h2>
                  <ul>
                    {g.tasks.map((t) => <Row key={t.id} task={t} assignee={people.get(t.assignedTo)} showAssignee={lead} selected={selected?.id === t.id} onOpen={open} />)}
                  </ul>
                </section>
              ))}
            </>
          )}
          {!isLoading && more && !inTable && (
            <div className="flex justify-center pt-6">
              <button type="button" onClick={loadMore} disabled={loadingMore} className="btn-line">{loadingMore ? 'Loading…' : `Show ${Math.min(pageSize, total - tasks.length)} more`}</button>
            </div>
          )}
        </div>}
        {inTable && !front && (lead || tabs.length > 0) && <SheetTabs first={ofClient ? 'All' : placeName} sheets={tabs} value={sheetId} onChange={openSheet} lead={lead} onCards={() => go({ ...(ofClient ? { clientId: place } : { all: '1' }), cards: '1' })} onMove={moveSheet} {...sheetActions} />}
        {inTable && lead && checked.size > 0 && (
          <BulkBar count={checked.size} people={users} clients={clients} fields={fields} busy={bulkBusy} onApply={applyToChecked} onExport={() => exportCsv([...checked])} onDelete={deleteChecked} onClear={() => setChecked(new Set())} />
        )}
      </section>
      {fieldDialog && <FieldDialog field={fieldDialog.field} onSave={saveField} onClose={() => setFieldDialog(null)} />}

      {refused && <RefusedDialog list={refused} fields={fields} onClose={() => setRefused(null)} />}
      {sheetDialog && <SheetDialog sheet={sheetDialog.sheet} sheets={sheets} place={sheetDialog.sheet ? sheetDialog.sheet.place : place} places={choices} countIn={countIn} onSave={saveSheet} onClose={() => setSheetDialog(null)} />}

      {selected && (
        <TaskDetailModal
          docked
          isOpen
          onClose={close}
          task={selected}
          assignee={people.get(selected.assignedTo)}
          manager={people.get(selected.managerId)}
          onTaskUpdated={updated}
          onTaskDeleted={() => { close(); loadTasks(); }}
        />
      )}

      <TaskCreateModal isOpen={creating} onClose={() => setCreating(false)} onTaskCreated={created} defaultClientId={fill.clientId} defaultDay={fill.month ? firstDue(fill.month, timeZone) : ''} />
    </div>
  );
};

export default TasksPage;
