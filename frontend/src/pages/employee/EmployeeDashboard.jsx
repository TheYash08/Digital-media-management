import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import { 
  CheckSquare, 
  Clock, 
  AlertCircle, 
  Calendar,
  AlertTriangle,
  Play,
  Send,
  CheckCircle2,
  Filter,
  ArrowUpRight
} from 'lucide-react';
import TaskCard from '../../components/tasks/TaskCard';
import TaskDateFilter from '../../components/tasks/TaskDateFilter';
import { filterTasksByDate, formatDay } from '../../utils/taskDateFilter';
import TaskDetailModal from '../../components/tasks/TaskDetailModal';
import EmptyState from '../../components/common/EmptyState';
import { TaskCardSkeleton } from '../../components/common/Skeleton';
import { isToday, format } from 'date-fns';
import { formatUrgencyDot, formatStatusBadge } from '../../utils/formatters';

export const EmployeeDashboard = () => {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [managers, setManagers] = useState([]);
  const [selectedTask, setSelectedTask] = useState(null);
  const [activeCategory, setActiveCategory] = useState('all'); // 'all' | 'today' | 'in_progress' | 'shared_for_approval' | 'changes_requested' | 'finished'
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'
  const [dateDay, setDateDay] = useState('');
  const [dateField, setDateField] = useState('due');
  const [isLoading, setIsLoading] = useState(true);

  const loadEmployeeData = async () => {
    try {
      const [tasksRes, usersRes] = await Promise.all([
        taskService.getTasks(),
        userService.getUsers({ role: 'manager' })
      ]);
      if (tasksRes.success) setTasks(tasksRes.tasks || []);
      if (usersRes.success) setManagers(usersRes.users || []);
    } catch (err) {
      console.error('Failed to load employee dashboard:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadEmployeeData();
  }, []);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="h-20 bg-card border border-[#E3DCCD] rounded animate-pulse" />
          <div className="h-20 bg-card border border-[#E3DCCD] rounded animate-pulse" />
          <div className="h-20 bg-card border border-[#E3DCCD] rounded animate-pulse" />
          <div className="h-20 bg-card border border-[#E3DCCD] rounded animate-pulse" />
        </div>
        <TaskCardSkeleton />
      </div>
    );
  }

  // Categorize employee tasks
  const dueTodayTasks = tasks.filter(t => t.status !== 'finished' && t.deadline && isToday(new Date(t.deadline)));
  const inProgressTasks = tasks.filter(t => t.status === 'in_progress');
  const forApprovalTasks = tasks.filter(t => t.status === 'shared_for_approval');
  const changesRequestedTasks = tasks.filter(t => t.status === 'changes_requested');
  const finishedTasks = tasks.filter(t => t.status === 'finished');
  const activeTasks = tasks.filter(t => t.status !== 'finished');

  const getFilteredTasks = () => {
    switch (activeCategory) {
      case 'today': return dueTodayTasks;
      case 'in_progress': return inProgressTasks;
      case 'shared_for_approval': return forApprovalTasks;
      case 'changes_requested': return changesRequestedTasks;
      case 'finished': return finishedTasks;
      default: return tasks;
    }
  };

  // The calendar narrows the list only; the summary cards above still count all work.
  const displayedTasks = filterTasksByDate(getFilteredTasks(), dateDay, dateField);
  const dateLabel = dateDay ? `${dateField === 'added' ? 'added on' : 'due on'} ${formatDay(dateDay)}` : '';

  return (
    <div className="space-y-5">
      
      {/* Header Info Banner */}
      <div className="panel p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">
            My Workspace
          </h1>
          <p className="text-xs sm:text-sm text-[#6F6758] mt-0.5">
            Signed in as <span className="font-semibold text-[#17140F]">{user?.name}</span> ({user?.title || user?.department || 'Production Artist'}). Focus on your active assignments and review feedback.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3 py-1.5 bg-[#F7F6F3] border border-[#E3DCCD] rounded text-xs text-[#17140F] font-medium">
            <span className="text-[#6F6758]">Active Queue:</span> <strong className="font-bold text-brand-dark">{activeTasks.length} Tasks</strong>
          </div>
        </div>
      </div>

      {/* Changes Requested Banner Alert */}
      {changesRequestedTasks.length > 0 && (
        <div className="bg-red-50/70 border border-red-200 rounded-md p-3.5 flex items-center justify-between gap-3 text-xs text-red-900">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <div>
              <p className="font-bold text-red-900">
                Action required: Revisions requested on {changesRequestedTasks.length} task{changesRequestedTasks.length > 1 ? 's' : ''}
              </p>
              <p className="text-red-700 text-[11px]">
                Review manager comments, apply requested modifications, and resubmit for approval.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveCategory('changes_requested')}
            className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white font-medium text-xs rounded transition flex-shrink-0"
          >
            View Revisions
          </button>
        </div>
      )}

      {/* KPI Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div 
          onClick={() => setActiveCategory('today')}
          className={`bg-card border rounded-md p-3.5 cursor-pointer transition ${activeCategory === 'today' ? 'border-brand-dark ring-1 ring-brand-dark' : 'border-[#E3DCCD] hover:border-gray-300'}`}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6F6758]">Due Today</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-[#17140F] mt-1">{dueTodayTasks.length}</div>
          <div className="text-[11px] text-[#6F6758] mt-0.5">High priority action</div>
        </div>

        <div 
          onClick={() => setActiveCategory('in_progress')}
          className={`bg-card border rounded-md p-3.5 cursor-pointer transition ${activeCategory === 'in_progress' ? 'border-brand-dark ring-1 ring-brand-dark' : 'border-[#E3DCCD] hover:border-gray-300'}`}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6F6758]">In Progress</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-[#17140F] mt-1">{inProgressTasks.length}</div>
          <div className="text-[11px] text-[#6F6758] mt-0.5">Currently working on</div>
        </div>

        <div 
          onClick={() => setActiveCategory('shared_for_approval')}
          className={`bg-card border rounded-md p-3.5 cursor-pointer transition ${activeCategory === 'shared_for_approval' ? 'border-brand-dark ring-1 ring-brand-dark' : 'border-[#E3DCCD] hover:border-gray-300'}`}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6F6758]">Under Review</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-[#17140F] mt-1">{forApprovalTasks.length}</div>
          <div className="text-[11px] text-[#6F6758] mt-0.5">Awaiting manager sign-off</div>
        </div>

        <div 
          onClick={() => setActiveCategory('finished')}
          className={`bg-card border rounded-md p-3.5 cursor-pointer transition ${activeCategory === 'finished' ? 'border-brand-dark ring-1 ring-brand-dark' : 'border-[#E3DCCD] hover:border-gray-300'}`}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6F6758]">Completed</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-emerald-700 mt-1">{finishedTasks.length}</div>
          <div className="text-[11px] text-[#6F6758] mt-0.5">Successfully delivered</div>
        </div>
      </div>

      {/* Task Filters and View Toggle */}
      <div className="bg-card border border-[#E3DCCD] rounded-md p-3">
        <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3">
          
          {/* Horizontal category tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full xl:w-auto min-w-0 scrollbar-none text-xs">
            {[
              { id: 'all', label: 'All Tasks', count: tasks.length },
              { id: 'today', label: 'Due Today', count: dueTodayTasks.length },
              { id: 'in_progress', label: 'In Progress', count: inProgressTasks.length },
              { id: 'shared_for_approval', label: 'In Review', count: forApprovalTasks.length },
              { id: 'changes_requested', label: 'Changes Requested', count: changesRequestedTasks.length, alert: changesRequestedTasks.length > 0 },
              { id: 'finished', label: 'Completed', count: finishedTasks.length }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveCategory(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium text-xs transition flex-shrink-0 border ${
                  activeCategory === tab.id
                    ? 'bg-[#F0EADF] text-brand-dark border-brand-light font-semibold'
                    : 'bg-card text-[#6F6758] border-transparent hover:bg-gray-50 hover:text-[#17140F]'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`px-1.5 py-0.2 rounded text-[11px] ${
                  activeCategory === tab.id
                    ? 'bg-brand-dark text-white font-bold'
                    : tab.alert
                    ? 'bg-red-100 text-red-700 font-bold'
                    : 'bg-gray-100 text-gray-600'
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
          <TaskDateFilter day={dateDay} onDayChange={setDateDay} field={dateField} onFieldChange={setDateField} />

          {/* View mode toggle */}
          <div className="flex items-center gap-1 border border-[#E3DCCD] rounded p-0.5 bg-[#F7F6F3] self-end sm:self-auto text-xs">
            <button
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 rounded font-medium ${viewMode === 'table' ? 'bg-card text-[#17140F] shadow-xs' : 'text-[#6F6758] hover:text-[#17140F]'}`}
            >
              Table View
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`px-2.5 py-1 rounded font-medium ${viewMode === 'grid' ? 'bg-card text-[#17140F] shadow-xs' : 'text-[#6F6758] hover:text-[#17140F]'}`}
            >
              Card View
            </button>
          </div>
          </div>
        </div>
      </div>

      {/* Task Content */}
      {displayedTasks.length === 0 ? (
        <div className="bg-card border border-[#E3DCCD] rounded-md p-8 text-center">
          <EmptyState
            title={dateLabel ? `No tasks ${dateLabel}` : 'No tasks in this category'}
            description={dateLabel ? 'Pick another date or clear the date filter.' : 'All clear here. Switch categories to view other assigned work.'}
          />
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-card border border-[#E3DCCD] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#17140F]">
              <thead className="bg-[#F7F6F3] border-b border-[#E3DCCD] eyebrow">
                <tr>
                  <th className="px-4 py-3">Task Details</th>
                  <th className="px-4 py-3">Manager</th>
                  <th className="px-4 py-3">Urgency</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Deadline</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3DCCD]">
                {displayedTasks.map((task) => {
                  const manager = managers.find(m => m.id === task.managerId);
                  const isOverdue = task.deadline && new Date(task.deadline) < new Date() && task.status !== 'finished';
                  const isDueToday = task.deadline && isToday(new Date(task.deadline)) && task.status !== 'finished';
                  
                  return (
                    <tr 
                      key={task.id} 
                      onClick={() => setSelectedTask(task)}
                      className="hover:bg-gray-50/80 cursor-pointer transition"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-xs text-[#17140F] hover:text-brand-dark">
                          {task.title}
                        </div>
                        <div className="text-[11px] text-[#6F6758] mt-0.5 line-clamp-1">
                          {task.description || 'No description provided'}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[#6F6758]">
                        {manager?.name || 'Assigned Manager'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {formatUrgencyDot(task.urgency)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {formatStatusBadge(task.status)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`text-xs ${isOverdue ? 'text-red-600 font-semibold' : isDueToday ? 'text-amber-700 font-medium' : 'text-[#6F6758]'}`}>
                          {task.deadline ? format(new Date(task.deadline), 'dd MMM yyyy') : 'No date'}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => setSelectedTask(task)}
                          className="px-2.5 py-1 text-xs font-medium text-brand-dark bg-[#F0EADF] hover:bg-brand-light/30 rounded transition inline-flex items-center gap-1"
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
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {displayedTasks.map((task) => {
            const manager = managers.find(m => m.id === task.managerId);
            return (
              <TaskCard
                key={task.id}
                task={task}
                assignee={user}
                manager={manager}
                onClick={(t) => setSelectedTask(t)}
              />
            );
          })}
        </div>
      )}

      {/* Task Modal */}
      {selectedTask && (
        <TaskDetailModal
          isOpen={!!selectedTask}
          onClose={() => setSelectedTask(null)}
          task={selectedTask}
          assignee={user}
          manager={managers.find(m => m.id === selectedTask.managerId)}
          onTaskUpdated={(updated) => {
            setSelectedTask(updated);
            loadEmployeeData();
          }}
        />
      )}

    </div>
  );
};

export default EmployeeDashboard;
