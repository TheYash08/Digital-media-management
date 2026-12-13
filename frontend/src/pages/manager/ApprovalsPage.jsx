import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import { 
  FileCheck, 
  Check, 
  AlertCircle, 
  Paperclip, 
  MessageSquare, 
  ArrowUpRight 
} from 'lucide-react';
import { formatUrgencyDot, DEPARTMENTS } from '../../utils/formatters';
import TaskDetailModal from '../../components/tasks/TaskDetailModal';
import RequestChangesModal from '../../components/tasks/RequestChangesModal';
import EmptyState from '../../components/common/EmptyState';
import { format, formatDistanceToNow } from 'date-fns';

export const ApprovalsPage = () => {
  const { user } = useAuth();
  const { showToast } = useNotifications();
  const [tasks, setTasks] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [selectedTask, setSelectedTask] = useState(null);
  const [changeRequestTask, setChangeRequestTask] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const loadApprovals = async () => {
    try {
      const [tasksRes, usersRes] = await Promise.all([
        taskService.getTasks({ status: 'shared_for_approval' }),
        userService.getUsers()
      ]);
      if (tasksRes.success) setTasks(tasksRes.tasks || []);
      if (usersRes.success) setEmployees(usersRes.users || []);
    } catch (err) {
      console.error('Failed to load approvals:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadApprovals();
  }, []);

  const handleQuickApprove = async (task) => {
    if (!window.confirm(`Approve "${task.title}" and mark as finished?`)) return;
    setIsActionLoading(true);
    try {
      const res = await taskService.approveTask(task.id, 'Verified and approved.');
      if (res.success) {
        showToast(`Approved "${task.title}"`, 'success');
        loadApprovals();
      }
    } catch (err) {
      showToast(err.message || 'Failed to approve', 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRequestChangesSubmit = async (reason) => {
    if (!changeRequestTask) return;
    setIsActionLoading(true);
    try {
      const res = await taskService.requestChanges(changeRequestTask.id, reason);
      if (res.success) {
        showToast(`Change request sent for "${changeRequestTask.title}"`, 'warning');
        setChangeRequestTask(null);
        loadApprovals();
      }
    } catch (err) {
      showToast(err.message || 'Failed to request changes', 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-card border border-[#E3DCCD] rounded-md p-6 space-y-3">
        <div className="h-6 bg-[#F7F6F3] rounded animate-pulse w-48" />
        <div className="h-10 bg-[#F7F6F3] rounded animate-pulse" />
        <div className="h-10 bg-[#F7F6F3] rounded animate-pulse" />
        <div className="h-10 bg-[#F7F6F3] rounded animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5">
        <div>
          <h1 className="page-title">Approvals</h1>
          <p className="text-xs text-[#6F6758] mt-0.5">
            {tasks.length} {tasks.length === 1 ? 'task waiting' : 'tasks waiting'} for your review
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 bg-[#F0EADF] border border-brand-light text-brand-dark text-xs font-semibold rounded">
            {tasks.length} Pending
          </span>
        </div>
      </div>

      {/* Main Review Table */}
      {tasks.length === 0 ? (
        <div className="bg-card border border-[#E3DCCD] rounded-md p-8 text-center">
          <EmptyState
            title="All caught up"
            description="No tasks are currently waiting for your review. When an employee submits work for approval, it will appear here."
          />
        </div>
      ) : (
        <div className="bg-card rounded-xl border border-line overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#17140F]">
              <thead className="bg-[#F7F6F3] border-b border-[#E3DCCD] eyebrow">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Task</th>
                  <th className="py-2.5 px-3 font-semibold">Department</th>
                  <th className="py-2.5 px-3 font-semibold">Employee</th>
                  <th className="py-2.5 px-3 font-semibold">Priority</th>
                  <th className="py-2.5 px-3 font-semibold">Submitted</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3DCCD]">
                {tasks.map((task) => {
                  const assignee = employees.find(e => e.id === task.assignedTo);
                  const dept = DEPARTMENTS[task.type] || { label: 'General' };

                  return (
                    <tr
                      key={task.id}
                      onClick={() => setSelectedTask(task)}
                      className="hover:bg-[#F7F6F3] cursor-pointer transition"
                    >
                      <td className="py-3 px-4 max-w-sm">
                        <div className="font-semibold text-xs text-[#17140F] hover:text-brand-dark">
                          {task.title}
                        </div>
                        <div className="text-[11px] text-[#6F6758] line-clamp-1 mt-0.5">
                          {task.description || 'No description provided'}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-[#6F6758]">
                        <span className="bg-[#F7F6F3] border border-[#E3DCCD] px-2 py-0.5 rounded text-[11px] font-medium text-[#17140F]">
                          {dept.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-xs text-[#17140F]">
                          {assignee?.avatarUrl ? (
                            <img src={assignee.avatarUrl} alt="" className="w-4 h-4 rounded-full object-cover" />
                          ) : (
                            <div className="w-4 h-4 rounded-full bg-brand-light/30 text-brand-dark font-bold text-[9px] flex items-center justify-center">
                              {assignee?.name?.charAt(0) || 'U'}
                            </div>
                          )}
                          <span>{assignee?.name || 'Employee'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {formatUrgencyDot(task.urgency)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-[#6F6758] text-xs">
                        {task.submittedAt ? formatDistanceToNow(new Date(task.submittedAt), { addSuffix: true }) : 'Recently'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setSelectedTask(task)}
                            className="px-2.5 py-1 text-xs font-medium text-[#6F6758] hover:text-[#17140F] bg-card border border-[#E3DCCD] hover:bg-gray-50 rounded transition"
                          >
                            Review
                          </button>
                          <button
                            onClick={() => setChangeRequestTask(task)}
                            disabled={isActionLoading}
                            className="px-2.5 py-1 bg-card border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium rounded transition"
                          >
                            Request Changes
                          </button>
                          <button
                            onClick={() => handleQuickApprove(task)}
                            disabled={isActionLoading}
                            className="px-2.5 py-1 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded transition inline-flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>Approve</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Task Detail Modal */}
      {selectedTask && (
        <TaskDetailModal
          isOpen={!!selectedTask}
          onClose={() => setSelectedTask(null)}
          task={selectedTask}
          assignee={employees.find(e => e.id === selectedTask.assignedTo)}
          manager={user}
          onTaskUpdated={(updated) => {
            setSelectedTask(updated);
            loadApprovals();
          }}
          onTaskDeleted={() => {
            setSelectedTask(null);
            loadApprovals();
          }}
        />
      )}

      {/* Request Changes Modal */}
      {changeRequestTask && (
        <RequestChangesModal
          isOpen={!!changeRequestTask}
          onClose={() => setChangeRequestTask(null)}
          onSubmit={handleRequestChangesSubmit}
          taskTitle={changeRequestTask.title}
          isLoading={isActionLoading}
        />
      )}

    </div>
  );
};

export default ApprovalsPage;
