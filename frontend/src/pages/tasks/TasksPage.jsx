import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import TaskCard from '../../components/tasks/TaskCard';
import TaskFilters from '../../components/tasks/TaskFilters';
import clientService from '../../services/clientService';
import { Building2 } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import NewTaskMenu from '../../components/tasks/NewTaskMenu';
import Avatar from '../../components/common/Avatar';
import { filterTasksByDate, isValidDay, isValidDateField, formatDay } from '../../utils/taskDateFilter';
import TaskDetailModal from '../../components/tasks/TaskDetailModal';
import TaskCreateModal from '../../components/tasks/TaskCreateModal';
import EmptyState from '../../components/common/EmptyState';
import { TaskCardSkeleton } from '../../components/common/Skeleton';
import { formatStatusBadge } from '../../utils/formatters';
import { 
  Plus, 
  CheckSquare, 
  SlidersHorizontal,
  Download
} from 'lucide-react';
import { format, isPast, isToday } from 'date-fns';

export const TasksPage = () => {
  const { user, isOwner, isManager } = useAuth();
  // Employees only ever see their own tasks, so an Assignee column would just repeat their name.
  const showAssignee = isOwner || isManager;
  const [searchParams, setSearchParams] = useSearchParams();

  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedTask, setSelectedTask] = useState(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState('table'); // 'table' default for enterprise density
  const [quickTab, setQuickTab] = useState('all'); // 'all' | 'changes' | 'approval' | 'completed'

  // Filter state initialized from URL search params if present
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [urgencyFilter, setUrgencyFilter] = useState(searchParams.get('urgency') || '');
  const [typeFilter, setTypeFilter] = useState(searchParams.get('type') || '');
  // Client filter (owner/manager): ?clientId=<id>, or "none" for internal work
  const [clientFilter, setClientFilter] = useState(searchParams.get('clientId') || '');
  const [clients, setClients] = useState([]);
  // Calendar filter: ?date=2026-12-13&dateBy=due|added
  const [dateDay, setDateDay] = useState(isValidDay(searchParams.get('date')) ? searchParams.get('date') : '');
  const [dateField, setDateField] = useState(isValidDateField(searchParams.get('dateBy')) ? searchParams.get('dateBy') : 'due');

  const loadTasksAndUsers = async () => {
    try {
      const [tasksRes, usersRes] = await Promise.all([
        taskService.getTasks({
          status: statusFilter,
          urgency: urgencyFilter,
          type: typeFilter,
          search,
          clientId: clientFilter
        }),
        userService.getUsers()
      ]);

      if (tasksRes.success) setTasks(tasksRes.tasks || []);
      if (usersRes.success) setUsers(usersRes.users || []);

      // Check if taskId is provided in URL to open detail modal directly
      const urlTaskId = searchParams.get('taskId');
      if (urlTaskId && tasksRes.tasks) {
        const matchingTask = tasksRes.tasks.find(t => t.id === urlTaskId);
        if (matchingTask) setSelectedTask(matchingTask);
      }
    } catch (err) {
      console.error('Failed to load tasks:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTasksAndUsers();
    window.addEventListener('task-created', loadTasksAndUsers);
    return () => window.removeEventListener('task-created', loadTasksAndUsers);
  }, [statusFilter, urgencyFilter, typeFilter, search, clientFilter]);

  useEffect(() => {
    if (!isOwner && !isManager) return;
    clientService.getClients().then((res) => setClients(res.clients || [])).catch(() => setClients([]));
  }, [isOwner, isManager]);

  const handleResetFilters = () => {
    setSearch('');
    setStatusFilter('');
    setUrgencyFilter('');
    setTypeFilter('');
    setDateDay('');
    setClientFilter('');
    setQuickTab('all');
    setSearchParams({});
  };

  // Quick tab filtering
  const getTabFilteredTasks = () => {
    if (quickTab === 'changes') {
      return tasks.filter(t => t.status === 'changes_requested');
    }
    if (quickTab === 'approval') {
      return tasks.filter(t => t.status === 'shared_for_approval');
    }
    if (quickTab === 'completed') {
      return tasks.filter(t => t.status === 'finished');
    }
    return tasks;
  };

  const changesCount = tasks.filter(t => t.status === 'changes_requested').length;
  const filteredTasks = filterTasksByDate(getTabFilteredTasks(), dateDay, dateField);
  const dateLabel = dateDay ? `${dateField === 'added' ? 'added on' : 'due on'} ${formatDay(dateDay)}` : '';

  return (
    <div className="space-y-4">
      
      <PageHeader
        eyebrow={isOwner ? 'Agency' : isManager ? 'Your team' : 'Your work'}
        title={isOwner ? 'All tasks' : isManager ? 'Team tasks' : 'My tasks'}
        note={isOwner
          ? 'Every brief across every client. Click a row to open it.'
          : isManager
          ? 'Briefs, deadlines and reviews for the people you lead.'
          : 'Everything assigned to you, soonest deadline first.'}
        actions={(isOwner || isManager) ? (
          <NewTaskMenu onSingle={() => setIsCreateModalOpen(true)} clientId={clientFilter} />
        ) : null}
      />

      {/* Quick Navigation Tabs */}
      <div className="flex items-center justify-between border-b border-line text-[12.5px] overflow-x-auto">
        <div className="flex items-center gap-4 -mb-px">
          {[
            { id: 'all', label: 'All', count: tasks.length },
            { id: 'changes', label: 'Changes requested', count: changesCount, alert: changesCount > 0 },
            { id: 'approval', label: 'For Approval', count: tasks.filter(t => t.status === 'shared_for_approval').length },
            { id: 'completed', label: 'Finished', count: tasks.filter(t => t.status === 'finished').length }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setQuickTab(tab.id)}
              className={`py-2.5 border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                quickTab === tab.id
                  ? 'border-signal-500 text-ink font-medium'
                  : 'border-transparent text-mute hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`num text-[10px] px-1.5 rounded ${quickTab === tab.id ? 'bg-ink text-card' : tab.alert ? 'bg-signal-500 text-white' : 'bg-paper-2 text-mute'}`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="text-[11px] text-[#6F6758] hidden sm:block">
          Showing <strong>{filteredTasks.length}</strong> {filteredTasks.length === 1 ? 'task' : 'tasks'}{dateLabel && <> {dateLabel}</>}
        </div>
      </div>

      {/* Filters Bar */}
      <TaskFilters
        search={search}
        setSearch={setSearch}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        urgencyFilter={urgencyFilter}
        setUrgencyFilter={setUrgencyFilter}
        typeFilter={typeFilter}
        setTypeFilter={setTypeFilter}
        viewMode={viewMode}
        setViewMode={setViewMode}
        clients={clients}
        clientFilter={clientFilter}
        setClientFilter={(isOwner || isManager) ? setClientFilter : null}
        dateDay={dateDay}
        setDateDay={setDateDay}
        dateField={dateField}
        setDateField={setDateField}
        onReset={handleResetFilters}
      />

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="panel p-4 space-y-2">
          <div className="h-8 bg-[#F7F6F3] rounded animate-pulse" />
          <div className="h-8 bg-[#F7F6F3] rounded animate-pulse" />
          <div className="h-8 bg-[#F7F6F3] rounded animate-pulse" />
          <div className="h-8 bg-[#F7F6F3] rounded animate-pulse" />
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="panel p-8 text-center">
          <EmptyState
            title={dateLabel ? `No tasks ${dateLabel}` : 'No tasks found'}
            description={dateLabel ? 'Pick another date or clear the date filter.' : 'Try adjusting your search criteria or create a new task assignment.'}
            actionLabel={(isOwner || isManager) ? "Create Task" : undefined}
            onAction={(isOwner || isManager) ? () => setIsCreateModalOpen(true) : undefined}
          />
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW (PRIMARY ENTERPRISE BROWSING) */
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[12.5px] text-ink">
              <thead className="border-b border-line font-mono text-[10px] font-medium text-mute uppercase tracking-[0.1em] select-none">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Task</th>
                  <th className="py-2.5 px-3 font-semibold">Client</th>
                  {showAssignee && <th className="py-2.5 px-3 font-semibold">Assignee</th>}
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3DCCD]">
                {filteredTasks.map((task) => {
                  const assignee = users.find(u => u.id === task.assignedTo);
                  const isOverdue = task.deadline && isPast(new Date(task.deadline)) && !isToday(new Date(task.deadline)) && task.status !== 'finished';
                  const isDueToday = task.deadline && isToday(new Date(task.deadline)) && task.status !== 'finished';

                  return (
                    <tr
                      key={task.id}
                      onClick={() => setSelectedTask(task)}
                      className={`group hover:bg-paper-2/70 cursor-pointer transition `}
                    >
                      <td className="py-3 px-4 max-w-sm">
                        <div className="font-medium text-[13px] text-ink group-hover:underline underline-offset-2 decoration-line-strong">
                          {task.title}
                          {task.urgency === 'high' && <span className="ml-2 align-middle inline-flex items-center px-1.5 py-px rounded font-mono text-[9.5px] font-medium uppercase tracking-[0.08em] bg-signal-50 text-signal-700">Urgent</span>}
                        </div>
                        <div className="text-[11px] text-[#6F6758] line-clamp-1 mt-0.5">
                          {task.description || 'No additional details'}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {task.clientName ? (
                          <span className="inline-flex items-center gap-1.5 text-[12px] text-ink">
                            <Building2 className="w-3.5 h-3.5 text-faint" />
                            {task.clientName}
                          </span>
                        ) : (
                          <span className="text-[12px] text-faint">—</span>
                        )}
                      </td>
                      {showAssignee && (
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 text-xs text-[#17140F]">
                            <Avatar name={assignee?.name || '?'} src={assignee?.avatarUrl} size={20} />
                            <span>{assignee?.name || 'Unassigned'}</span>
                          </div>
                        </td>
                      )}
                      <td className="py-3 px-3 whitespace-nowrap">
                        {formatStatusBadge(task.status)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`num text-[12px] ${isOverdue ? 'text-signal-600 font-medium' : isDueToday ? 'text-[#8A5A08] font-medium' : 'text-ink-3'}`}>
                          {task.deadline ? format(new Date(task.deadline), 'dd MMM yy') : 'No deadline'}
                        </span>
                        {isOverdue && <span className="ml-1.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-signal-600">Late</span>}
                        {isDueToday && <span className="ml-1.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#8A5A08]">Today</span>}
                        {task.createdAt && (
                          <span className="block num text-[10px] text-faint mt-0.5">
                            Added {format(new Date(task.createdAt), 'dd MMM yyyy')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Table Footer Bar */}
          <div className="px-4 py-2.5 border-t border-line flex items-center justify-between text-[12px] text-mute">
            <div>
              <span>Total: <strong>{filteredTasks.length}</strong> {filteredTasks.length === 1 ? 'task' : 'tasks'}</span>
            </div>
            <div className="text-[11px]">
              Click any row to open full task details
            </div>
          </div>
        </div>
      ) : (
        /* GRID VIEW */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredTasks.map((task) => {
            const assignee = users.find(u => u.id === task.assignedTo);
            const manager = users.find(u => u.id === task.managerId);
            return (
              <TaskCard
                key={task.id}
                task={task}
                assignee={assignee}
                manager={manager}
                onClick={(t) => setSelectedTask(t)}
              />
            );
          })}
        </div>
      )}

      {/* Task Detail Modal */}
      {selectedTask && (
        <TaskDetailModal
          isOpen={!!selectedTask}
          onClose={() => setSelectedTask(null)}
          task={selectedTask}
          assignee={users.find(u => u.id === selectedTask.assignedTo)}
          manager={users.find(u => u.id === selectedTask.managerId)}
          onTaskUpdated={(updated) => {
            setSelectedTask(updated);
            loadTasksAndUsers();
          }}
          onTaskDeleted={() => {
            setSelectedTask(null);
            loadTasksAndUsers();
          }}
        />
      )}

      {/* Create Task Modal */}
      <TaskCreateModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onTaskCreated={() => loadTasksAndUsers()}
      />

    </div>
  );
};

export default TasksPage;
