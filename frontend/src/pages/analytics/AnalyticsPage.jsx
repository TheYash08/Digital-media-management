import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid,
  Tooltip as RechartsTooltip 
} from 'recharts';

export const AnalyticsPage = () => {
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadAnalytics = async () => {
      try {
        const res = await api.get('/analytics');
        if (res.success) setAnalytics(res);
      } catch (err) {
        console.error('Failed to load analytics:', err);
      } finally {
        setIsLoading(false);
      }
    };
    loadAnalytics();
  }, []);

  if (isLoading || !analytics) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-md p-6 space-y-3">
        <div className="h-6 bg-[#F7F7F8] rounded animate-pulse w-48" />
        <div className="h-20 bg-[#F7F7F8] rounded animate-pulse" />
        <div className="h-48 bg-[#F7F7F8] rounded animate-pulse" />
      </div>
    );
  }

  const { summary, charts } = analytics;

  return (
    <div className="space-y-4">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
        <div>
          <h1 className="text-xl font-bold text-[#111111] tracking-tight">Analytics & Operational Metrics</h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Key agency performance indicators, volume distributions, and urgency ratios
          </p>
        </div>
      </div>

      {/* Summary KPI Highlights */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-md border border-[#E5E7EB] space-y-1">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">Completion Rate</div>
          <div className="text-2xl font-bold text-emerald-700">
            {summary.total > 0 ? Math.round((summary.finished / summary.total) * 100) : 0}%
          </div>
          <div className="text-[11px] text-[#6B7280]">{summary.finished} of {summary.total} completed</div>
        </div>

        <div className="bg-white p-3.5 rounded-md border border-[#E5E7EB] space-y-1">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">Review Queue</div>
          <div className="text-2xl font-bold text-[#111111]">{summary.sharedForApproval}</div>
          <div className="text-[11px] text-[#6B7280]">Waiting manager sign-off</div>
        </div>

        <div className="bg-white p-3.5 rounded-md border border-[#E5E7EB] space-y-1">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">High Priority</div>
          <div className="text-2xl font-bold text-red-600">{summary.urgent}</div>
          <div className="text-[11px] text-[#6B7280]">Urgent tasks active</div>
        </div>

        <div className="bg-white p-3.5 rounded-md border border-[#E5E7EB] space-y-1">
          <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">Active Talent</div>
          <div className="text-2xl font-bold text-brand-dark">{summary.activeEmployees}</div>
          <div className="text-[11px] text-[#6B7280]">Active creative artists</div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        
        {/* Department Volume Breakdown */}
        <div className="bg-white p-4 rounded-md border border-[#E5E7EB] space-y-3">
          <div>
            <h3 className="text-xs font-bold text-[#111111] uppercase tracking-wider">Department Task Distribution</h3>
            <p className="text-[11px] text-[#6B7280]">Total assignments allocated by creative unit</p>
          </div>

          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.departmentDistribution} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                <CartesianGrid strokeDasharray="2 2" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={{ stroke: '#E5E7EB' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={{ stroke: '#E5E7EB' }} />
                <RechartsTooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E5E7EB', fontSize: '11px' }} />
                <Bar dataKey="count" name="Total Tasks" fill="#4C1D95" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Urgency Ratio */}
        <div className="bg-white p-4 rounded-md border border-[#E5E7EB] space-y-3">
          <div>
            <h3 className="text-xs font-bold text-[#111111] uppercase tracking-wider">Priority Distribution</h3>
            <p className="text-[11px] text-[#6B7280]">Workload segmentation by urgency category</p>
          </div>

          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.urgencyDistribution} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                <CartesianGrid strokeDasharray="2 2" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={{ stroke: '#E5E7EB' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={{ stroke: '#E5E7EB' }} />
                <RechartsTooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E5E7EB', fontSize: '11px' }} />
                <Bar dataKey="count" name="Tasks" fill="#A78BFA" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>

    </div>
  );
};

export default AnalyticsPage;
