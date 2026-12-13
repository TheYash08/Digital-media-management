import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import api from '../../services/api';
import taskService from '../../services/taskService';
import clientService from '../../services/clientService';
import { Plus, ArrowRight, AlertTriangle, Eye, Building2 } from 'lucide-react';
import { format, isPast, isToday } from 'date-fns';
import { formatRelativeTime, formatStatusBadge } from '../../utils/formatters';
import { DashboardStatsSkeleton } from '../../components/common/Skeleton';
import PageHeader from '../../components/common/PageHeader';
import Avatar from '../../components/common/Avatar';
import { RetainerStrip, retainerState } from '../../components/clients/clientUtils';

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

const isOverdue = (t) => t.status !== 'finished' && t.deadline && isPast(new Date(t.deadline)) && !isToday(new Date(t.deadline));

// One stat in the pipeline strip.
const Stat = ({ label, value, tone = 'text-ink', to }) => (
  <Link to={to} className="group sm:flex-1 px-4 py-3.5 hover:bg-paper-2/60 transition-colors border-line border-b sm:border-b-0 even:border-l sm:even:border-l-0 sm:border-r sm:last:border-r-0 last:odd:col-span-2 last:border-b-0">
    <div className="eyebrow group-hover:text-ink transition-colors">{label}</div>
    <div className={`font-display text-[34px] leading-none mt-2 font-semibold num ${tone}`}>{value}</div>
  </Link>
);

export const OwnerDashboard = ({ onOpenCreateTask }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [analyticsData, setAnalyticsData] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [clients, setClients] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [analyticsRes, teamRes, tasksRes, clientsRes] = await Promise.all([
        api.get('/analytics'),
        api.get('/users/team'),
        taskService.getTasks({}),
        clientService.getClients().catch(() => ({ clients: [] }))
      ]);
      if (analyticsRes.success) setAnalyticsData(analyticsRes);
      if (teamRes.success) setEmployees(teamRes.employees || []);
      if (tasksRes.success) setTasks(tasksRes.tasks || []);
      setClients(clientsRes.clients || []);
    } catch (err) {
      console.error('Failed to load owner dashboard:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    window.addEventListener('task-created', load);
    return () => window.removeEventListener('task-created', load);
  }, [load]);

  if (isLoading || !analyticsData) {
    return <DashboardStatsSkeleton />;
  }

  const { summary, recentActivity } = analyticsData;
  const waiting = tasks.filter((t) => t.status === 'shared_for_approval');
  const late = tasks.filter((t) => isOverdue(t) && t.status !== 'shared_for_approval').sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
  const retainers = clients
    .filter((c) => c.status === 'active' && c.month?.target > 0)
    .map((c) => ({ ...c, r: retainerState(c.month) }))
    .sort((a, b) => (a.r.tone === 'behind' ? -1 : 0) - (b.r.tone === 'behind' ? -1 : 0));
  const unbriefedTotal = retainers.reduce((n, c) => n + c.r.unbriefed, 0);
  const nameOf = Object.fromEntries(employees.map((e) => [e.id, e.name]));
  const maxLoad = Math.max(6, ...employees.map((e) => e.taskStats?.active || 0));

  const summaryLine = [
    waiting.length ? `${waiting.length} waiting on your approval` : 'Nothing waiting on approval',
    summary.overdue ? `${summary.overdue} past deadline` : 'nothing late',
    unbriefedTotal ? `${unbriefedTotal} retainer ${unbriefedTotal === 1 ? 'piece' : 'pieces'} not briefed yet` : null
  ].filter(Boolean).join(' · ');

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agency overview"
        title={`${greeting()}, ${user?.name?.split(' ')[0] || 'there'}.`}
        note={summaryLine + '.'}
        actions={
          <>
            <Link to="/tasks" className="btn-line">All tasks</Link>
            <button onClick={onOpenCreateTask} className="btn-ink">
              <Plus className="w-3.5 h-3.5" /> New task
            </button>
          </>
        }
      />

      {/* Pipeline strip */}
      <section className="panel overflow-hidden">
        <div className="grid grid-cols-2 sm:flex">
          <Stat label="Not started" value={summary.notStarted} tone="text-mute" to="/tasks?status=not_started" />
          <Stat label="In progress" value={summary.inProgress} tone="text-[#1F4AA8]" to="/tasks?status=in_progress" />
          <Stat label="For approval" value={summary.sharedForApproval} tone="text-[#8A5A08]" to="/tasks?status=shared_for_approval" />
          <Stat label="Finished" value={summary.finished} tone="text-[#22663E]" to="/tasks?status=finished" />
          <Stat label="Overdue" value={summary.overdue} tone={summary.overdue ? 'text-signal-600' : 'text-mute'} to="/tasks" />
        </div>
        <div className="h-1.5 flex bg-paper-2">
          {[
            [summary.finished, 'bg-[#2F8A55]'],
            [summary.sharedForApproval, 'bg-[#D99A16]'],
            [summary.inProgress, 'bg-[#2C5FD3]'],
            [summary.notStarted, 'bg-line-strong']
          ].map(([n, c], i) => (
            <div key={i} className={c} style={{ width: `${summary.total ? (n / summary.total) * 100 : 0}%` }} />
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Needs you */}
        <section className="lg:col-span-7 panel">
          <header className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-line">
            <div>
              <h2 className="font-display text-[17px] font-semibold">Needs you</h2>
              <p className="text-[12px] text-mute">Work waiting on a decision, then anything running late.</p>
            </div>
            <Link to="/tasks?status=shared_for_approval" className="text-[12px] text-mute hover:text-ink inline-flex items-center gap-1">
              Review queue <ArrowRight className="w-3 h-3" />
            </Link>
          </header>
          <ul className="divide-y divide-line">
            {waiting.slice(0, 5).map((t) => (
              <li key={t.id}>
                <button
                  onClick={() => navigate(`/tasks?taskId=${t.id}`)}
                  className="w-full text-left px-5 py-3 flex items-center gap-3 hover:bg-paper-2/60 transition-colors"
                >
                  <span className="w-7 h-7 rounded-lg bg-[#FBEFD5] text-[#8A5A08] flex items-center justify-center shrink-0"><Eye className="w-3.5 h-3.5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium truncate">{t.title}</span>
                    <span className="block text-[11.5px] text-mute truncate">
                      {nameOf[t.assignedTo] || 'Someone'} sent this for approval{t.clientName ? ` · ${t.clientName}` : ''}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink border border-line rounded-md px-2 py-1 shrink-0">Review</span>
                </button>
              </li>
            ))}
            {late.slice(0, 5).map((t) => (
              <li key={t.id}>
                <button
                  onClick={() => navigate(`/tasks?taskId=${t.id}`)}
                  className="w-full text-left px-5 py-3 flex items-center gap-3 hover:bg-paper-2/60 transition-colors"
                >
                  <span className="w-7 h-7 rounded-lg bg-signal-100 text-signal-700 flex items-center justify-center shrink-0"><AlertTriangle className="w-3.5 h-3.5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium truncate">{t.title}</span>
                    <span className="block text-[11.5px] text-mute truncate">
                      {nameOf[t.assignedTo] || 'Unassigned'} · was due {format(new Date(t.deadline), 'd MMM')}{t.clientName ? ` · ${t.clientName}` : ''}
                    </span>
                  </span>
                  {formatStatusBadge(t.status)}
                </button>
              </li>
            ))}
            {!waiting.length && !late.length && (
              <li className="px-5 py-10 text-center">
                <div className="font-display text-[18px] font-semibold">All clear.</div>
                <p className="text-[12px] text-mute mt-1">Nothing is waiting on you and nothing is late.</p>
              </li>
            )}
          </ul>
          {(waiting.length > 5 || late.length > 5) && (
            <div className="px-5 py-2.5 border-t border-line text-[12px] text-mute">
              Showing 5 of each · <Link to="/tasks" className="text-ink underline underline-offset-2">see everything</Link>
            </div>
          )}
        </section>

        {/* Retainers */}
        <section className="lg:col-span-5 panel">
          <header className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-line">
            <div>
              <h2 className="font-display text-[17px] font-semibold">Retainers · {format(new Date(), 'MMMM')}</h2>
              <p className="text-[12px] text-mute">What each client is owed this month. The red line is where you should be today.</p>
            </div>
          </header>
          <div className="divide-y divide-line">
            {retainers.length ? retainers.map((c) => (
              <Link key={c.id} to={`/clients/${c.id}`} className="block px-5 py-3.5 hover:bg-paper-2/60 transition-colors">
                <div className="text-[13px] font-medium mb-2 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-mute" /> {c.name}
                </div>
                <RetainerStrip month={c.month} />
              </Link>
            )) : (
              <div className="px-5 py-8 text-center">
                <p className="text-[13px] text-ink">No monthly retainers set.</p>
                <p className="text-[12px] text-mute mt-1 max-w-xs mx-auto">
                  Open a client and set how many pieces you deliver each month. You'll see here who is falling behind.
                </p>
                <Link to="/clients" className="btn-line mt-3">Go to clients</Link>
              </div>
            )}
          </div>
        </section>

        {/* Team load */}
        <section className="lg:col-span-7 panel">
          <header className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-line">
            <div>
              <h2 className="font-display text-[17px] font-semibold">Who's busy</h2>
              <p className="text-[12px] text-mute">Open tasks per person. Give new work to the shortest bar.</p>
            </div>
            <Link to="/team" className="text-[12px] text-mute hover:text-ink inline-flex items-center gap-1">
              Team <ArrowRight className="w-3 h-3" />
            </Link>
          </header>
          <ul className="px-5 py-3 space-y-2.5">
            {[...employees].sort((a, b) => (b.taskStats?.active || 0) - (a.taskStats?.active || 0)).map((emp) => {
              const active = emp.taskStats?.active || 0;
              const overdue = emp.taskStats?.overdue || 0;
              return (
                <li key={emp.id} className="flex items-center gap-3">
                  <Avatar name={emp.name} src={emp.avatarUrl} size={26} />
                  <div className="w-32 min-w-0">
                    <div className="text-[12.5px] font-medium truncate">{emp.name}</div>
                    <div className="text-[11px] text-mute truncate capitalize">{emp.department?.replace('_', ' ') || 'Production'}</div>
                  </div>
                  <div className="flex-1 h-2.5 rounded-full bg-paper-2 overflow-hidden flex">
                    <div className="bg-ink h-full" style={{ width: `${((active - overdue) / maxLoad) * 100}%` }} />
                    <div className="bg-signal-500 h-full" style={{ width: `${(overdue / maxLoad) * 100}%` }} />
                  </div>
                  <div className="w-20 text-right text-[11.5px]">
                    <span className="num font-semibold">{active}</span> <span className="text-mute">open</span>
                    {overdue > 0 && <div className="text-signal-700 text-[10.5px] num">{overdue} late</div>}
                  </div>
                </li>
              );
            })}
            {!employees.length && <li className="text-[12px] text-mute py-4 text-center">No team members yet.</li>}
          </ul>
        </section>

        {/* Activity */}
        <section className="lg:col-span-5 panel">
          <header className="px-5 pt-4 pb-3 border-b border-line">
            <h2 className="font-display text-[17px] font-semibold">Latest</h2>
          </header>
          <ol className="px-5 py-3 space-y-3">
            {recentActivity?.length ? recentActivity.slice(0, 6).map((act, i) => (
              <li
                key={act.id || i}
                onClick={() => act.taskId && navigate(`/tasks?taskId=${act.taskId}`)}
                className="grid grid-cols-[52px_1fr] gap-3 cursor-pointer group"
              >
                <span className="font-mono text-[10px] text-faint pt-0.5">{formatRelativeTime(act.timestamp).replace('about ', '')}</span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] leading-snug group-hover:underline underline-offset-2">{act.message}</span>
                  {act.taskTitle && <span className="block text-[11.5px] text-mute truncate">{act.taskTitle}</span>}
                </span>
              </li>
            )) : <li className="text-[12px] text-mute py-4 text-center">No activity yet.</li>}
          </ol>
        </section>
      </div>
    </div>
  );
};

export default OwnerDashboard;
