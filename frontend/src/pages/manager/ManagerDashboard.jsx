import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { 
  FileCheck2, 
  Plus, 
  Clock, 
  TrendingUp, 
  CheckCircle2, 
  Flame, 
  ArrowRight, 
  Users,
  Eye
} from 'lucide-react';
import TaskDetailModal from '../../components/tasks/TaskDetailModal';
import { DashboardStatsSkeleton } from '../../components/common/Skeleton';
import { getUrgencyConfig, formatDeadline } from '../../utils/formatters';

export const ManagerDashboard = ({ onOpenCreateTask }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [analyticsData, setAnalyticsData] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [team, setTeam] = useState([]);
  const [selectedTask, setSelectedTask] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = async () => {
    try {
      const [analyticsRes, tasksRes, teamRes] = await Promise.all([
        api.get('/analytics'),
        api.get('/tasks'),
        api.get('/users/team')
      ]);
      if (analyticsRes.success) setAnalyticsData(analyticsRes);
      if (tasksRes.success) setTasks(tasksRes.tasks || []);
      if (teamRes.success) setTeam(teamRes.employees || []);
    } catch (err) {
      console.error('Failed to load manager dashboard:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // The header's "New Task" modal lives in App.jsx and announces new tasks with this event.
    window.addEventListener('task-created', loadData);
    return () => window.removeEventListener('task-created', loadData);
  }, []);

  if (isLoading || !analyticsData) {
    return <DashboardStatsSkeleton />;
  }

  const { summary } = analyticsData;
  const pendingApprovals = tasks.filter(t => t.status === 'shared_for_approval');
  const urgentTasks = tasks.filter(t => t.urgency === 'high' && t.status !== 'finished');

  return (
    <div className="space-y-5">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5">
        <div>
          <h1 className="page-title">Manager Operations</h1>
          <p className="text-[12px] text-[#6F6758]">
            Team assignments, approval pipeline & artist capacity
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/approvals')}
            className="px-3 py-1.5 bg-card hover:bg-[#EEE9DE] text-[#3D372D] text-[12px] font-medium rounded border border-[#E3DCCD] transition-colors"
          >
            Approvals Queue ({pendingApprovals.length})
          </button>
          <button
            onClick={onOpenCreateTask}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#17140F] hover:bg-[#000000] text-white text-[12px] font-medium rounded shadow-subtle transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Task</span>
          </button>
        </div>
      </div>

      {/* Pending Approvals Notice Bar */}
      {pendingApprovals.length > 0 && (
        <div className="bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] p-3 rounded flex items-center justify-between gap-3 text-[12px]">
          <div className="flex items-center gap-2.5">
            <FileCheck2 className="w-4 h-4 text-[#D97706] flex-shrink-0" />
            <div>
              <span className="font-bold">{pendingApprovals.length} task{pendingApprovals.length > 1 ? 's' : ''} awaiting your sign-off</span>
              <span className="text-[#B45309] ml-1.5 hidden sm:inline">— Please review deliverables to approve or request changes.</span>
            </div>
          </div>
          <button
            onClick={() => navigate('/approvals')}
            className="px-2.5 py-1 bg-[#D97706] hover:bg-[#B45309] text-white font-medium text-[11px] rounded transition-colors flex-shrink-0"
          >
            Review Approvals
          </button>
        </div>
      )}

      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        
        <div className="bg-card p-3 rounded border border-[#E3DCCD] shadow-subtle">
          <div className="eyebrow mb-1">Active Tasks</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-[#17140F]">{summary.inProgress + summary.notStarted + summary.changesRequested}</div>
          <div className="text-[11px] text-[#A29A89] mt-0.5">
            {summary.inProgress} in progress, {summary.notStarted} queued{summary.changesRequested > 0 ? `, ${summary.changesRequested} in rework` : ''}
          </div>
        </div>

        <div className="bg-card p-3 rounded border border-[#E3DCCD] shadow-subtle">
          <div className="eyebrow mb-1">Pending Approval</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-[#D97706]">{summary.sharedForApproval}</div>
          <div className="text-[11px] text-[#A29A89] mt-0.5">Submitted for manager QA</div>
        </div>

        <div className="bg-card p-3 rounded border border-[#E3DCCD] shadow-subtle">
          <div className="eyebrow mb-1">Finished</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-[#059669]">{summary.finished}</div>
          <div className="text-[11px] text-[#A29A89] mt-0.5">Delivered to client</div>
        </div>

        <div className="bg-card p-3 rounded border border-[#E3DCCD] shadow-subtle">
          <div className="eyebrow mb-1">Overdue Tasks</div>
          <div className={`font-display text-[30px] leading-none font-semibold num mt-1 ${summary.overdue > 0 ? 'text-[#DC2626]' : 'text-[#6F6758]'}`}>
            {summary.overdue}
          </div>
          <div className="text-[11px] text-[#A29A89] mt-0.5">Requires immediate attention</div>
        </div>

      </div>

      {/* 2-Column Operational Grid: Pending Approvals & Team Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        
        {/* Left Column: Approvals Review Queue */}
        <div className="lg:col-span-7 bg-card rounded border border-[#E3DCCD] shadow-subtle overflow-hidden">
          <div className="p-3.5 bg-[#F8F5EE] border-b border-[#E3DCCD] flex items-center justify-between">
            <div>
              <h2 className="text-[13px] font-semibold text-[#17140F]">Pending Review Queue</h2>
              <p className="text-[11px] text-[#6F6758]">Submissions requiring approval</p>
            </div>
            <button
              onClick={() => navigate('/approvals')}
              className="text-[12px] font-medium text-[#17140F] hover:underline"
            >
              Full Queue
            </button>
          </div>

          <div className="overflow-x-auto">
            {pendingApprovals.length === 0 ? (
              <div className="p-8 text-center text-[#A29A89] text-[12px]">
                No tasks currently pending approval.
              </div>
            ) : (
              <table className="w-full text-left text-[12px]">
                <thead className="bg-[#F8F5EE] border-b border-[#E3DCCD] text-[#6F6758] font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2 px-3">Task Title</th>
                    <th className="py-2 px-3">Assignee</th>
                    <th className="py-2 px-3">Priority</th>
                    <th className="py-2 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3DCCD]">
                  {pendingApprovals.slice(0, 5).map((t) => {
                    const assignee = team.find(e => e.id === t.assignedTo);
                    const urgency = getUrgencyConfig(t.urgency);
                    return (
                      <tr key={t.id} className="hover:bg-[#F8F5EE] transition-colors">
                        <td className="py-2.5 px-3 font-medium text-[#17140F] max-w-[200px] truncate">
                          {t.title}
                        </td>
                        <td className="py-2.5 px-3 text-[#6F6758]">
                          {assignee?.name || 'Assigned Artist'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${urgency.textColor}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${urgency.dotClass}`} />
                            {urgency.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => setSelectedTask(t)}
                            className="px-2.5 py-1 bg-[#17140F] hover:bg-[#000000] text-white text-[11px] font-medium rounded transition-colors"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right Column: Team Capacity Table */}
        <div className="lg:col-span-5 bg-card rounded border border-[#E3DCCD] shadow-subtle overflow-hidden">
          <div className="p-3.5 bg-[#F8F5EE] border-b border-[#E3DCCD] flex items-center justify-between">
            <div>
              <h2 className="text-[13px] font-semibold text-[#17140F]">Team Workload</h2>
              <p className="text-[11px] text-[#6F6758]">Artist capacity status</p>
            </div>
            <button
              onClick={() => navigate('/team')}
              className="text-[12px] font-medium text-[#17140F] hover:underline"
            >
              Directory
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#F8F5EE] border-b border-[#E3DCCD] text-[#6F6758] font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-2 px-3">Artist</th>
                  <th className="py-2 px-3 text-center">Active</th>
                  <th className="py-2 px-3 text-center">Review</th>
                  <th className="py-2 px-3 text-center">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3DCCD]">
                {team.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#F8F5EE] transition-colors">
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#17140F]">{emp.name}</div>
                      <div className="text-[10px] text-[#6F6758] capitalize">{emp.department?.replace('_', ' ')}</div>
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-[#17140F]">
                      {emp.taskStats?.active || 0}
                    </td>
                    <td className="py-2.5 px-3 text-center text-[#D97706] font-semibold">
                      {emp.taskStats?.review || 0}
                    </td>
                    <td className="py-2.5 px-3 text-center text-[#DC2626] font-semibold">
                      0
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* Task Detail Modal */}
      {selectedTask && (
        <TaskDetailModal
          isOpen={!!selectedTask}
          onClose={() => setSelectedTask(null)}
          task={selectedTask}
          assignee={team.find(u => u.id === selectedTask.assignedTo)}
          manager={user}
          onTaskDeleted={() => {
            loadData();
            setSelectedTask(null);
          }}
          onTaskUpdated={() => {
            loadData();
            setSelectedTask(null);
          }}
        />
      )}

    </div>
  );
};

export default ManagerDashboard;
