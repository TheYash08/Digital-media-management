import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import TaskCard from '../../components/tasks/TaskCard';
import TaskFilters from '../../components/tasks/TaskFilters';
import clientService from '../../services/clientService';
import { Building2, Layers } from 'lucide-react';
import { filterTasksByDate, isValidDay, isValidDateField, formatDay } from '../../utils/taskDateFilter';
import TaskDetailModal from '../../components/tasks/TaskDetailModal';
import TaskCreateModal from '../../components/tasks/TaskCreateModal';
import EmptyState from '../../components/common/EmptyState';
import { TaskCardSkeleton } from '../../components/common/Skeleton';
import { 
  formatStatusBadge, 
  formatUrgencyDot, 
  DEPARTMENTS 
} from '../../utils/formatters';
import { 
  Plus, 
  CheckSquare, 
  ArrowUpRight,
  SlidersHorizontal,
  Download
} from 'lucide-react';
import { format, isPast, isToday } from 'date-fns';

export const TasksPage = () => {
  const { user, isOwner, isManager } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedTask, setSelectedTask] = useState(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState('table'); // 'table' default for enterprise density
  const [quickTab, setQuickTab] = useState('all'); // 'all' | 'my' | 'approval' | 'completed'
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);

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
    if (quickTab === 'my') {
      return tasks.filter(t => t.assignedTo === user?.id);
    }
    if (quickTab === 'approval') {
      return tasks.filter(t => t.status === 'shared_for_approval');
    }
    if (quickTab === 'completed') {
      return tasks.filter(t => t.status === 'finished');
    }
    return tasks;
  };

  const filteredTasks = filterTasksByDate(getTabFilteredTasks(), dateDay, dateField);
  const dateLabel = dateDay ? `${dateField === 'added' ? 'added on' : 'due on'} ${formatDay(dateDay)}` : '';

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedTaskIds(filteredTasks.map(t => t.id));
    } else {
      setSelectedTaskIds([]);
    }
  };

  const handleToggleSelect = (id) => {
    setSelectedTaskIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-4">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
        <div>
          <h1 className="text-xl font-bold text-[#111111] tracking-tight">
            {isOwner ? 'Agency Tasks' : isManager ? 'Team Tasks' : 'My Tasks'}
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {isOwner 
              ? 'Complete operational oversight of all client briefs and creative deliverables.' 
              : isManager 
              ? 'Manage briefs, assignees, deadlines, and approval cycles.' 
              : 'Tasks and creative assignments allocated to your workspace.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(isOwner || isManager) && (
            <Link
              to={clientFilter && clientFilter !== 'none' ? `/tasks/bulk?clientId=${clientFilter}` : '/tasks/bulk'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E5E7EB] hover:border-brand-dark text-[#111111] text-xs font-medium rounded shadow-xs transition"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Bulk Create</span>
            </Link>
          )}
          {(isOwner || isManager) && (
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded shadow-xs transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Task</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Navigation Tabs */}
      <div className="flex items-center justify-between border-b border-[#E5E7EB] text-xs">
        <div className="flex items-center gap-1 -mb-px">
          {[
            { id: 'all', label: 'All Tasks', count: tasks.length },
            { id: 'my', label: 'My Tasks', count: tasks.filter(t => t.assignedTo === user?.id).length },
            { id: 'approval', label: 'For Approval', count: tasks.filter(t => t.status === 'shared_for_approval').length },
            { id: 'completed', label: 'Finished', count: tasks.filter(t => t.status === 'finished').length }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setQuickTab(tab.id)}
              className={`px-3 py-2 border-b-2 font-medium transition flex items-center gap-1.5 ${
                quickTab === tab.id
                  ? 'border-brand-dark text-brand-dark font-semibold'
                  : 'border-transparent text-[#6B7280] hover:text-[#111111]'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded ${quickTab === tab.id ? 'bg-[#F3E8FF] text-brand-dark font-bold' : 'bg-gray-100 text-gray-600'}`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="text-[11px] text-[#6B7280] hidden sm:block">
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
        <div className="bg-white border border-[#E5E7EB] rounded-md p-4 space-y-2">
          <div className="h-8 bg-[#F7F7F8] rounded animate-pulse" />
          <div className="h-8 bg-[#F7F7F8] rounded animate-pulse" />
          <div className="h-8 bg-[#F7F7F8] rounded animate-pulse" />
          <div className="h-8 bg-[#F7F7F8] rounded animate-pulse" />
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-md p-8 text-center">
          <EmptyState
            title={dateLabel ? `No tasks ${dateLabel}` : 'No tasks found'}
            description={dateLabel ? 'Pick another date or clear the date filter.' : 'Try adjusting your search criteria or create a new task assignment.'}
            actionLabel={(isOwner || isManager) ? "Create Task" : undefined}
            onAction={(isOwner || isManager) ? () => setIsCreateModalOpen(true) : undefined}
          />
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW (PRIMARY ENTERPRISE BROWSING) */
        <div className="bg-white rounded-md border border-[#E5E7EB] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#111111]">
              <thead className="bg-[#F7F7F8] border-b border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider select-none">
                <tr>
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={selectedTaskIds.length > 0 && selectedTaskIds.length === filteredTasks.length}
                      onChange={handleSelectAll}
                      className="rounded border-[#E5E7EB] text-brand-dark focus:ring-brand-dark w-3.5 h-3.5"
                    />
                  </th>
                  <th className="py-2.5 px-4 font-semibold">Task</th>
                  <th className="py-2.5 px-3 font-semibold">Department</th>
                  <th className="py-2.5 px-3 font-semibold">Assignee</th>
                  <th className="py-2.5 px-3 font-semibold">Priority</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Due Date</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {filteredTasks.map((task) => {
                  const assignee = users.find(u => u.id === task.assignedTo);
                  const isOverdue = task.deadline && isPast(new Date(task.deadline)) && !isToday(new Date(task.deadline)) && task.status !== 'finished';
                  const isDueToday = task.deadline && isToday(new Date(task.deadline)) && task.status !== 'finished';
                  const isSelected = selectedTaskIds.includes(task.id);
                  const dept = DEPARTMENTS[task.type] || { label: 'General' };

                  return (
                    <tr
                      key={task.id}
                      onClick={() => setSelectedTask(task)}
                      className={`hover:bg-[#F7F7F8] cursor-pointer transition ${isSelected ? 'bg-purple-50/50' : ''}`}
                    >
                      <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(task.id)}
                          className="rounded border-[#E5E7EB] text-brand-dark focus:ring-brand-dark w-3.5 h-3.5"
                        />
                      </td>
                      <td className="py-3 px-4 max-w-sm">
                        <div className="font-semibold text-xs text-[#111111] hover:text-brand-dark">
                          {task.title}
                        </div>
                        <div className="text-[11px] text-[#6B7280] line-clamp-1 mt-0.5">
                          {task.description || 'No additional details'}
                        </div>
                        {task.clientName && (
                          <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-[#EEF2FF] text-[#3730A3] text-[10px] font-medium">
                            <Building2 className="w-3 h-3" />
                            {task.clientName}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-[#6B7280]">
                        <span className="bg-[#F7F7F8] border border-[#E5E7EB] px-2 py-0.5 rounded text-[11px] font-medium text-[#111111]">
                          {dept.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-xs text-[#111111]">
                          {assignee?.avatarUrl ? (
                            <img src={assignee.avatarUrl} alt="" className="w-4 h-4 rounded-full object-cover" />
                          ) : (
                            <div className="w-4 h-4 rounded-full bg-brand-light/30 text-brand-dark font-bold text-[9px] flex items-center justify-center">
                              {assignee?.name?.charAt(0) || 'U'}
                            </div>
                          )}
                          <span>{assignee?.name || 'Unassigned'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {formatUrgencyDot(task.urgency)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {formatStatusBadge(task.status)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`text-xs ${isOverdue ? 'text-red-600 font-semibold' : isDueToday ? 'text-amber-700 font-semibold' : 'text-[#6B7280]'}`}>
                          {task.deadline ? format(new Date(task.deadline), 'dd MMM yyyy') : 'No deadline'}
                        </span>
                        {task.createdAt && (
                          <span className="block text-[10px] text-[#9CA3AF] mt-0.5">
                            Added {format(new Date(task.createdAt), 'dd MMM yyyy')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => setSelectedTask(task)}
                          className="px-2 py-1 text-xs font-medium text-brand-dark bg-[#F3E8FF] hover:bg-brand-light/30 rounded transition inline-flex items-center gap-1"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Table Footer Bar */}
          <div className="px-4 py-2.5 bg-[#F7F7F8] border-t border-[#E5E7EB] flex items-center justify-between text-xs text-[#6B7280]">
            <div>
              {selectedTaskIds.length > 0 ? (
                <span className="font-semibold text-brand-dark">{selectedTaskIds.length} tasks selected</span>
              ) : (
                <span>Total: <strong>{filteredTasks.length}</strong> {filteredTasks.length === 1 ? 'task' : 'tasks'}</span>
              )}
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
