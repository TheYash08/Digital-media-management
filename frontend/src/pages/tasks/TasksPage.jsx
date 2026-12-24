import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CircleCheckBig, Columns3, List, SearchX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import clientService from '../../services/clientService';
import TaskCard from '../../components/tasks/TaskCard';
import { FilterButton, FilterChips, EMPTY_FILTERS } from '../../components/tasks/TaskFilters';
import { dueOf, groupByPerson, groupTasks, nextTask } from '../../components/tasks/taskGroups';
import NewTaskMenu from '../../components/tasks/NewTaskMenu';
import TaskDetailModal from '../../components/tasks/TaskDetailModal';
import TaskCreateModal from '../../components/tasks/TaskCreateModal';
import Avatar from '../../components/common/Avatar';
import EmptyState from '../../components/common/EmptyState';
import SlideTabs from '../../components/ui/tabs';
import { isValidDay, isValidDateField } from '../../utils/taskDateFilter';
import { StatusMark, getStatusConfig, formatUrgencyDot } from '../../utils/formatters';

const PAGE_SIZE = 50;
const BOARD_SIZE = 200; // columns need the whole picture, so the board asks for more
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
  const { isOwner, isManager } = useAuth();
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
  const [view, setViewState] = useState(() => { try { return localStorage.getItem(VIEW_KEY) || 'list'; } catch { return 'list'; } });
  const setView = (v) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private window */ } };
  // Leads can also see the board with one column per person.
  const [boardBy, setBoardByState] = useState(() => { try { return localStorage.getItem(BOARD_KEY) === 'person' ? 'person' : 'status'; } catch { return 'status'; } });
  const setBoardBy = (v) => { setBoardByState(v); try { localStorage.setItem(BOARD_KEY, v); } catch { /* private window */ } };
  const byPerson = lead && boardBy === 'person';
  const pageSize = view === 'board' ? BOARD_SIZE : PAGE_SIZE;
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
  const clearFilters = () => { setTab('all'); setFilter(EMPTY_FILTERS); };
  const filterKey = JSON.stringify(filters);

  // The server pages, filters and counts; the browser only holds what's shown.
  const queryFor = useCallback((offset) => {
    const f = JSON.parse(filterKey);
    let range = {};
    if (f.date) {
      const from = new Date(`${f.date}T00:00:00`);
      const to = new Date(from);
      to.setDate(to.getDate() + 1);
      range = { dateFrom: from.toISOString(), dateTo: to.toISOString(), dateBy: f.dateBy };
    }
    return taskService.getTasks({
      status: TAB_STATUS[tab] || f.status, urgency: f.urgency, type: f.type, search: f.search, clientId: f.clientId,
      ...range, limit: pageSize, offset
    });
  }, [filterKey, tab, pageSize]);

  const loadTasks = useCallback(async () => {
    asked.current += 1;
    const mine = asked.current;
    try {
      const res = await queryFor(0);
      if (mine !== asked.current) return; // a newer filter already answered
      setTasks(res.tasks || []);
      setTotal(res.total ?? (res.tasks || []).length);
      setCounts(res.counts || {});
      setError('');
    } catch (err) {
      if (mine === asked.current) setError(err.message || 'The tasks did not load.');
    } finally {
      if (mine === asked.current) setIsLoading(false);
    }
  }, [queryFor]);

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
    taskService.getTaskById(taskId).then((r) => { if (alive && r.task) setSelected(r.task); }).catch(() => { if (alive) close(); });
    return () => { alive = false; };
  }, [taskId]); // eslint-disable-line react-hooks/exhaustive-deps

  const updated = (task, { quiet } = {}) => {
    setSelected(task);
    setTasks((cur) => cur.map((t) => (t.id === task.id ? { ...t, ...task } : t)));
    if (!quiet) loadTasks();
  };

  // Up and down arrows walk the list.
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...listRef.current.querySelectorAll('[data-task]')];
    const at = rows.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    rows[at + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
  };

  const filtering = ['search', 'status', 'urgency', 'type', 'clientId', 'date'].some((k) => filters[k]);
  const plain = tab === 'all' && !filtering;
  const groups = useMemo(() => groupTasks(tasks), [tasks]);
  const columns = useMemo(() => (byPerson ? groupByPerson(tasks, people) : BOARD.map(([label, keys]) => ({
    id: label, label, mark: keys[keys.length - 1], tasks: tasks.filter((t) => keys.includes(t.status))
  }))), [byPerson, tasks, people]);
  const more = tasks.length < total;
  const next = !lead && plain ? nextTask(tasks) : null;

  return (
    <div className="lg:h-full flex">
      <section className="@container flex-1 min-w-0 flex flex-col lg:h-full" aria-label="Tasks">
        <div className="px-4 sm:px-6 lg:px-8 pt-5 lg:pt-6 shrink-0">
          <div className="flex items-center justify-between gap-3 min-h-10">
            <h1 className="page-title">{lead ? 'Tasks' : 'My tasks'}</h1>
            {lead && <NewTaskMenu onSingle={() => setCreating(true)} clientId={filters.clientId} />}
          </div>
          <div className="mt-3 flex items-end gap-3 border-b border-line">
            <SlideTabs className="flex-1 min-w-0 !border-0" label="Show" value={tab} onChange={setTab} tabs={[
              { id: 'all', label: 'All' },
              { id: 'approval', label: 'Needs approval', count: counts.shared_for_approval },
              { id: 'changes', label: 'Changes asked', count: counts.changes_requested },
              { id: 'completed', label: 'Approved' }
            ]} />
            <div className="hidden sm:flex items-center gap-2 pb-1.5">
              <FilterButton filters={filters} setFilter={setFilter} clients={clients} showClients={lead} />
              <SlideTabs look="pill" label="View" value={view} onChange={setView} tabs={[{ id: 'list', name: 'List', icon: List }, { id: 'board', name: 'Board', icon: Columns3 }]} />
            </div>
          </div>
          <div className="sm:hidden mt-3 flex items-center justify-between">
            <FilterButton filters={filters} setFilter={setFilter} clients={clients} showClients={lead} />
            <SlideTabs look="pill" label="View" value={view} onChange={setView} tabs={[{ id: 'list', label: 'List' }, { id: 'board', label: 'Board' }]} />
          </div>
          <div className="mt-3 empty:hidden"><FilterChips filters={filters} setFilter={setFilter} clients={clients} onClear={clearFilters} /></div>
        </div>

        <div ref={listRef} onKeyDown={onKeyDown} className="flex-1 lg:min-h-0 lg:overflow-y-auto px-1 sm:px-3 lg:px-5 pb-8">
          {error && (
            <div className="m-3 p-4 rounded-xl border border-bad/30 flex flex-wrap items-center justify-between gap-3" role="alert">
              <p className="text-body text-ink">{error}</p><button type="button" onClick={loadTasks} className="btn-line btn-sm">Try again</button>
            </div>
          )}
          {isLoading ? (
            <div className="px-3 pt-4 space-y-2 animate-pulse" aria-label="Loading tasks">{[...Array(7)].map((_, i) => <div key={i} className="h-[52px] rounded-lg bg-mist" />)}</div>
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
          {!isLoading && more && (
            <div className="flex justify-center pt-6">
              <button type="button" onClick={loadMore} disabled={loadingMore} className="btn-line">{loadingMore ? 'Loading…' : `Show ${Math.min(pageSize, total - tasks.length)} more`}</button>
            </div>
          )}
        </div>
      </section>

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

      <TaskCreateModal isOpen={creating} onClose={() => setCreating(false)} onTaskCreated={loadTasks} />
    </div>
  );
};

export default TasksPage;
