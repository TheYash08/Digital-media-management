import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { 
  Plus
} from 'lucide-react';
import { formatRelativeTime } from '../../utils/formatters';
import { DashboardStatsSkeleton } from '../../components/common/Skeleton';

export const OwnerDashboard = ({ onOpenCreateTask }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [analyticsData, setAnalyticsData] = useState(null);
  const [teamData, setTeamData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadDashboardData = async () => {
      try {
        const [analyticsRes, teamRes] = await Promise.all([
          api.get('/analytics'),
          api.get('/users/team')
        ]);
        if (analyticsRes.success) setAnalyticsData(analyticsRes);
        if (teamRes.success) setTeamData(teamRes);
      } catch (err) {
        console.error('Failed to load owner dashboard:', err);
      } finally {
        setIsLoading(false);
      }
    };
    loadDashboardData();
    window.addEventListener('task-created', loadDashboardData);
    return () => window.removeEventListener('task-created', loadDashboardData);
  }, []);

  if (isLoading || !analyticsData) {
    return (
      <div className="space-y-4">
        <DashboardStatsSkeleton />
      </div>
    );
  }

  const { summary, recentActivity } = analyticsData;
  const employees = teamData?.employees || [];

  return (
    <div className="space-y-4">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
        <div>
          <h1 className="text-xl font-bold text-[#111111] tracking-tight">Agency Operations</h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Good morning, <span className="font-semibold text-[#111111]">{user?.name}</span>. Here's what's happening across Obsidian Media today.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/tasks')}
            className="px-3 py-1.5 bg-white hover:bg-gray-50 text-[#111111] text-xs font-medium rounded border border-[#E5E7EB] transition"
          >
            All Tasks
          </button>
          <button
            onClick={onOpenCreateTask}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Task</span>
          </button>
        </div>
      </div>

      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        
        <div className="bg-white p-3 rounded-md border border-[#E5E7EB]">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-0.5">Total Tasks</div>
          <div className="text-2xl font-bold text-[#111111]">{summary.total}</div>
          <div className="text-[11px] text-[#6B7280]">All briefs</div>
        </div>

        <div className="bg-white p-3 rounded-md border border-[#E5E7EB]">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-0.5">Not Started</div>
          <div className="text-2xl font-bold text-[#6B7280]">{summary.notStarted}</div>
          <div className="text-[11px] text-[#6B7280]">Pending start</div>
        </div>

        <div className="bg-white p-3 rounded-md border border-[#E5E7EB]">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-0.5">In Progress</div>
          <div className="text-2xl font-bold text-brand-dark">{summary.inProgress}</div>
          <div className="text-[11px] text-[#6B7280]">Active work</div>
        </div>

        <div className="bg-white p-3 rounded-md border border-[#E5E7EB]">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-0.5">For Approval</div>
          <div className="text-2xl font-bold text-amber-700">{summary.sharedForApproval}</div>
          <div className="text-[11px] text-[#6B7280]">Review queue</div>
        </div>

        <div className="bg-white p-3 rounded-md border border-[#E5E7EB]">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-0.5">Finished</div>
          <div className="text-2xl font-bold text-emerald-700">{summary.finished}</div>
          <div className="text-[11px] text-[#6B7280]">Delivered</div>
        </div>

        <div className="bg-white p-3 rounded-md border border-[#E5E7EB]">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-0.5">Overdue</div>
          <div className={`text-2xl font-bold ${summary.overdue > 0 ? 'text-red-600' : 'text-[#6B7280]'}`}>
            {summary.overdue}
          </div>
          <div className="text-[11px] text-[#6B7280]">Late delivery</div>
        </div>

      </div>

      {/* Task Pipeline Progress Bar */}
      <div className="bg-white p-3.5 rounded-md border border-[#E5E7EB] space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#111111]">Task Pipeline Status</span>
          <span className="text-[#6B7280]">
            {summary.total > 0 ? Math.round((summary.finished / summary.total) * 100) : 0}% Completed
          </span>
        </div>

        {/* Segmented bar */}
        <div className="h-2 w-full bg-[#F7F7F8] rounded-xs overflow-hidden flex border border-[#E5E7EB]">
          <div 
            style={{ width: `${summary.total > 0 ? (summary.finished / summary.total) * 100 : 0}%` }} 
            className="bg-emerald-600 h-full" 
            title={`Finished: ${summary.finished}`} 
          />
          <div 
            style={{ width: `${summary.total > 0 ? (summary.sharedForApproval / summary.total) * 100 : 0}%` }} 
            className="bg-amber-500 h-full" 
            title={`For Approval: ${summary.sharedForApproval}`} 
          />
          <div 
            style={{ width: `${summary.total > 0 ? (summary.inProgress / summary.total) * 100 : 0}%` }} 
            className="bg-brand-dark h-full" 
            title={`In Progress: ${summary.inProgress}`} 
          />
          <div 
            style={{ width: `${summary.total > 0 ? (summary.notStarted / summary.total) * 100 : 0}%` }} 
            className="bg-gray-300 h-full" 
            title={`Not Started: ${summary.notStarted}`} 
          />
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#6B7280]">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-emerald-600" />
            <span>Finished ({summary.finished})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-amber-500" />
            <span>For Approval ({summary.sharedForApproval})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-brand-dark" />
            <span>In Progress ({summary.inProgress})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-gray-300" />
            <span>Not Started ({summary.notStarted})</span>
          </div>
        </div>
      </div>

      {/* Main Grid: Team Workload & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        
        {/* Left Column: Team Workload Table */}
        <div className="lg:col-span-7 bg-white rounded-md border border-[#E5E7EB] overflow-hidden">
          <div className="p-3 bg-[#F7F7F8] border-b border-[#E5E7EB] flex items-center justify-between">
            <div>
              <h2 className="text-xs font-bold text-[#111111] uppercase tracking-wider">Team Workload</h2>
              <p className="text-[11px] text-[#6B7280]">Active assignments by artist</p>
            </div>
            <button
              onClick={() => navigate('/team')}
              className="text-xs font-medium text-brand-dark hover:underline"
            >
              View All
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#111111]">
              <thead className="bg-[#F7F7F8] border-b border-[#E5E7EB] text-[#6B7280] font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-2 px-3">Artist</th>
                  <th className="py-2 px-3">Department</th>
                  <th className="py-2 px-3 text-center">Active</th>
                  <th className="py-2 px-3 text-center">Review</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#F7F7F8] transition">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        {emp.avatarUrl ? (
                          <img src={emp.avatarUrl} alt="" className="w-5 h-5 rounded-full object-cover border border-[#E5E7EB]" />
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-brand-light/30 text-brand-dark font-bold text-[9px] flex items-center justify-center">
                            {emp.name.charAt(0)}
                          </div>
                        )}
                        <span className="font-medium text-[#111111]">{emp.name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[#6B7280] capitalize">
                      {emp.department?.replace('_', ' ') || 'Production'}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-[#111111]">
                      {emp.taskStats?.active || 0}
                    </td>
                    <td className="py-2.5 px-3 text-center text-amber-700 font-semibold">
                      {emp.taskStats?.review || 0}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                        Active
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Recent Activity Timeline */}
        <div className="lg:col-span-5 bg-white rounded-md border border-[#E5E7EB] p-3.5 space-y-3">
          <div className="border-b border-[#E5E7EB] pb-2 flex items-center justify-between">
            <h2 className="text-xs font-bold text-[#111111] uppercase tracking-wider">Recent Activity</h2>
            <button
              onClick={() => navigate('/tasks')}
              className="text-xs text-brand-dark hover:underline font-medium"
            >
              All Tasks
            </button>
          </div>

          <div className="space-y-2.5">
            {recentActivity && recentActivity.length > 0 ? (
              recentActivity.slice(0, 6).map((act, index) => (
                <div 
                  key={act.id || index} 
                  onClick={() => act.taskId && navigate(`/tasks?taskId=${act.taskId}`)}
                  className="flex items-start gap-2 text-xs cursor-pointer hover:bg-[#F7F7F8] p-1.5 rounded transition"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-dark mt-1.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[#111111] font-medium leading-tight">
                      {act.message}
                    </p>
                    {act.taskTitle && (
                      <p className="text-[11px] text-[#6B7280] truncate mt-0.5">
                        Task: {act.taskTitle}
                      </p>
                    )}
                    <span className="text-[10px] text-[#6B7280] block mt-0.5">
                      {formatRelativeTime(act.timestamp)}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-6 text-center text-[#6B7280] text-xs">
                No recent activity recorded
              </div>
            )}
          </div>
        </div>

      </div>

    </div>
  );
};

export default OwnerDashboard;
