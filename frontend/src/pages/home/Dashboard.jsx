import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNowStrict } from 'date-fns';
import { CheckCheck, ChevronRight, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import taskService from '../../services/taskService';
import clientService from '../../services/clientService';
import reviewService from '../../services/reviewService';
import { StatusMark, formatUrgencyDot, getStatusConfig } from '../../utils/formatters';
import { dueOf } from '../../components/tasks/taskGroups';
import { ClientMark, MonthStrip, retainerState } from '../../components/clients/clientUtils';
import { VideoThumb } from '../../components/review/workspaceUi';
import { Card, Problem, Waiting } from '../../components/common/kit';
import { useClientCovers } from '../../components/clients/clientCovers';
import CoverArt from '../../components/media/CoverArt';
import Avatar from '../../components/common/Avatar';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};
const ago = (d) => (d ? formatDistanceToNowStrict(new Date(d), { addSuffix: true }) : '');
const MORE = 'inline-flex items-center gap-1 h-8 -mr-1 px-2 rounded-lg text-body font-semibold text-purple-deep hover:bg-mist whitespace-nowrap';

// Work someone sent you. The cut itself is the card, so you know it on sight.
const DecisionCard = ({ task, person, cut }) => (
  <li className="group rounded-2xl bg-ink-3 p-1.5 hover:bg-ink-4 transition-colors">
    <Link to={`/tasks?taskId=${task.id}`} className="block rounded-xl">
      <span className="relative block aspect-video rounded-[14px] overflow-hidden bg-black">
        {cut ? <VideoThumb asset={cut} bare className="!absolute inset-0" /> : <CoverArt name={task.clientName || task.title} />}
        <span className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent to-50%" aria-hidden="true" />
        {cut && <span className="absolute left-3 bottom-2.5 text-small font-semibold text-white">Version {cut.version}</span>}
      </span>
      <span className="block px-2.5 pt-3 pb-2.5">
        <span className="block text-read font-semibold text-ink line-clamp-2 break-words min-h-[46px]">{task.title}</span>
        <span className="mt-2 flex items-center gap-2 text-small text-mute">
          <Avatar name={person?.name || '?'} src={person?.avatarUrl} size={24} />
          <span className="truncate flex-1">{person?.name || 'Someone'}{task.clientName ? `, ${task.clientName}` : ''}</span>
          <span className="shrink-0 h-8 px-3 rounded-full bg-ink-4 group-hover:bg-purple text-ink group-hover:text-white font-semibold inline-flex items-center transition-colors">Review</span>
        </span>
      </span>
    </Link>
  </li>
);

// Every stop between a brief and an approved cut, with what's there now.
const STOPS = [
  ['not_started', 'notStarted'], ['in_progress', 'inProgress'], ['changes_requested', 'changesRequested'],
  ['shared_for_approval', 'sharedForApproval'], ['finished', 'finished']
];
const Journey = ({ summary }) => (
  <nav aria-label="Where all work is" className="rounded-2xl bg-ink-2 border border-line p-1.5 grid grid-cols-2 sm:grid-cols-5 gap-1">
    {STOPS.map(([status, key]) => (
      <Link key={status} to={`/tasks?status=${status}`} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-mist transition-colors last:max-sm:col-span-2">
        <StatusMark status={status} size={20} />
        <span className="min-w-0">
          <span className="block num text-[20px] leading-6 font-semibold text-ink">{summary[key] || 0}</span>
          <span className="block text-small text-mute truncate">{getStatusConfig(status).label}</span>
        </span>
      </Link>
    ))}
  </nav>
);

const LateRow = ({ task, person }) => (
  <li>
    <Link to={`/tasks?taskId=${task.id}`} className="flex items-center gap-3 min-h-14 -mx-2 px-2 rounded-lg hover:bg-mist transition-colors">
      <StatusMark status={task.status} size={18} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2"><span className="truncate text-body font-semibold text-ink">{task.title}</span>{formatUrgencyDot(task.urgency)}</span>
        <span className="block truncate text-small text-mute">{person?.name || 'Nobody yet'}{task.clientName ? `, ${task.clientName}` : ''}</span>
      </span>
      <span className="num shrink-0 text-small font-semibold text-bad">Due {dueOf(task).text}</span>
    </Link>
  </li>
);

// Home for owners and Project Leaders: what needs me now, then the numbers.
// Clients' monthly progress is the owner's only, as on the Clients page.
const Dashboard = ({ onOpenCreateTask }) => {
  const { user, isOwner } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cuts, setCuts] = useState({}); // task id -> its newest cut
  const coverOf = useClientCovers();
  const [allLate, setAllLate] = useState(false);

  const load = useCallback(async () => {
    try {
      const [stats, team, tasks, clients] = await Promise.all([
        api.get('/analytics'), api.get('/users/team'), taskService.getTasks({}),
        isOwner ? clientService.getClients().catch(() => ({ clients: [] })) : { clients: [] }
      ]);
      setData({ summary: stats.summary, activity: stats.recentActivity || [], people: team.all || [], team: team.employees || [], tasks: tasks.tasks || [], clients: clients.clients || [] });
      setError('');
    } catch (err) { setError(err.message || 'Home did not load.'); }
  }, [isOwner]);
  useEffect(() => {
    load();
    window.addEventListener('task-created', load);
    return () => window.removeEventListener('task-created', load);
  }, [load]);

  const waiting = useMemo(() => (data?.tasks || []).filter((t) => t.status === 'shared_for_approval')
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)), [data]);
  const late = useMemo(() => (data?.tasks || []).filter((t) => t.status !== 'shared_for_approval' && dueOf(t).late)
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline)), [data]);

  // Pictures for the cards on screen; the cards don't wait for them.
  // The server shows a Project Leader the cuts of their own team only.
  const mine = (t) => isOwner || t.managerId === user.id || t.createdBy === user.id || data.people.find((p) => p.id === t.assignedTo)?.managerId === user.id;
  const shownIds = waiting.slice(0, 3).filter(mine).map((t) => t.id).join();
  useEffect(() => {
    let alive = true;
    shownIds.split(',').filter(Boolean).forEach((id) => reviewService.taskItems(id)
      .then((res) => { const cut = res.items?.find((i) => i.latest)?.latest; if (alive && cut) setCuts((c) => ({ ...c, [id]: cut })); })
      .catch(() => { /* the card keeps its cover */ }));
    return () => { alive = false; };
  }, [shownIds]);

  if (!data) return error ? <Problem message={error} onRetry={load} /> : <Waiting rows={3} />;

  const person = Object.fromEntries(data.people.map((p) => [p.id, p]));
  const months = data.clients.filter((c) => c.status === 'active' && c.month?.target > 0)
    .map((c) => ({ ...c, r: retainerState(c.month) }))
    .sort((a, b) => (b.r.tone === 'behind') - (a.r.tone === 'behind') || (b.r.expected - b.r.delivered) - (a.r.expected - a.r.delivered));
  const team = [...data.team].sort((a, b) => (a.taskStats?.active || 0) - (b.taskStats?.active || 0));
  const most = Math.max(5, ...team.map((p) => p.taskStats?.active || 0));
  const line = [waiting.length ? `${waiting.length} waiting for your approval` : 'Nothing is waiting for your approval', late.length ? `${late.length} running late` : 'nothing is late'];

  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="page-title">{greeting()}, {user?.name?.split(' ')[0] || 'there'}</h1>
          <p className="mt-0.5 text-read text-mute">{line.join(', ')}.</p>
        </div>
        <button type="button" onClick={onOpenCreateTask} className="btn-ink shrink-0"><Plus className="w-4 h-4" /> New task</button>
      </header>

      <section aria-labelledby="home-decide">
        <div className="flex items-center justify-between gap-3 h-9 mb-2">
          <h2 id="home-decide" className="text-section font-semibold">Ready for you to review</h2>
          {waiting.length > 3 && <Link to="/tasks?status=shared_for_approval" className={MORE}>All {waiting.length} <ChevronRight className="w-4 h-4" /></Link>}
        </div>
        {waiting.length ? (
          <ul className="max-sm:flex max-sm:-mx-4 max-sm:px-4 max-sm:overflow-x-auto max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 max-sm:[&>li]:w-[82%] max-sm:[&>li]:shrink-0 max-sm:[&>li]:snap-start max-sm:[scrollbar-width:none] sm:grid gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {waiting.slice(0, 3).map((t) => <DecisionCard key={t.id} task={t} person={person[t.assignedTo]} cut={cuts[t.id]} />)}
          </ul>
        ) : (
          <div className="rounded-2xl bg-ink-2 border border-line px-5 py-7 flex items-center gap-4">
            <CheckCheck className="w-6 h-6 text-purple-deep shrink-0" aria-hidden="true" />
            <p className="text-body text-mute"><span className="block text-read font-semibold text-ink">You’re all caught up</span>Work your team sends for approval shows up here.</p>
          </div>
        )}
      </section>

      <Journey summary={data.summary} />

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <div className="space-y-4 min-w-0">
          <Card title="Running late">
            {late.length ? (
              <>
                <ul className="-my-1">{late.slice(0, allLate ? 50 : 5).map((t) => <LateRow key={t.id} task={t} person={person[t.assignedTo]} />)}</ul>
                {late.length > 5 && !allLate && <button type="button" onClick={() => setAllLate(true)} className={cn(MORE, 'mt-2 !-ml-2')}>Show {late.length - 5} more</button>}
              </>
            ) : <p className="text-body text-mute">Nothing is past its date.</p>}
          </Card>
          <Card title="Latest">
            {data.activity.length ? (
              <ol className="-my-1">
                {data.activity.slice(0, 6).map((a, i) => {
                  const body = <><span className="block text-body text-ink">{a.message}</span><span className="block text-small text-mute truncate">{a.taskTitle ? `${a.taskTitle}, ` : ''}{ago(a.timestamp)}</span></>;
                  return <li key={a.id || i}>{a.taskId ? <Link to={`/tasks?taskId=${a.taskId}`} className="block py-2.5 -mx-2 px-2 rounded-lg hover:bg-mist transition-colors">{body}</Link> : <div className="py-2.5">{body}</div>}</li>;
                })}
              </ol>
            ) : <p className="text-body text-mute">Nothing yet. Comments, approvals and uploads show up here.</p>}
          </Card>
        </div>

        <div className="space-y-4 min-w-0">
          {isOwner && (
            <Card title="Clients this month" action={months.length > 0 && <Link to="/clients" className={MORE}>Clients <ChevronRight className="w-4 h-4" /></Link>}>
              {months.length ? (
                <ul className="-my-2">
                  {months.slice(0, 6).map((c) => (
                    <li key={c.id}>
                      <Link to={`/clients/${c.id}`} className="flex items-center gap-3 py-3 -mx-2 px-2 rounded-lg hover:bg-mist transition-colors">
                        <ClientMark client={c} size={40} image={coverOf(c.id)} />
                        <span className="min-w-0 flex-1"><MonthStrip month={c.month} name={c.name} /></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div>
                  <p className="text-body text-mute">Tell each client’s page how many pieces you owe them a month, and you’ll see here who is falling behind.</p>
                  <Link to="/clients" className="btn-line mt-4">Open Clients</Link>
                </div>
              )}
            </Card>
          )}
          <Card title="Who has room" action={<Link to="/team" className={MORE}>Team <ChevronRight className="w-4 h-4" /></Link>}>
            {team.length ? (
              <ul className="-my-1.5">
                {team.map((p) => {
                  const { active = 0, overdue = 0 } = p.taskStats || {};
                  return (
                    <li key={p.id}>
                      <Link to={`/tasks?search=${encodeURIComponent(p.name)}`} className="flex items-center gap-3 py-2 -mx-2 px-2 rounded-lg hover:bg-mist transition-colors">
                        <Avatar name={p.name} src={p.avatarUrl} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="flex justify-between gap-2 text-body"><span className="truncate font-semibold text-ink">{p.name}</span><span className="num shrink-0 text-small text-mute">{active ? `${active} open` : 'Free'}{overdue > 0 && <span className="text-bad font-semibold">, {overdue} late</span>}</span></span>
                          <span className="mt-1.5 block h-1.5 rounded-full bg-ink/10 overflow-hidden" aria-hidden="true"><span className="block h-full rounded-full bg-purple" style={{ width: `${(active / most) * 100}%` }} /></span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-body text-mute">Nobody on the team yet.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
