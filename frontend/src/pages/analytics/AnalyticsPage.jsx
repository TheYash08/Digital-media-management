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
      <div className="bg-card border border-[#E3DCCD] rounded-md p-6 space-y-3">
        <div className="h-6 bg-[#F7F6F3] rounded animate-pulse w-48" />
        <div className="h-20 bg-[#F7F6F3] rounded animate-pulse" />
        <div className="h-48 bg-[#F7F6F3] rounded animate-pulse" />
      </div>
    );
  }

  const { summary, charts } = analytics;

  return (
    <div className="space-y-4">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5">
        <div>
          <h1 className="page-title">Analytics & Operational Metrics</h1>
          <p className="text-xs text-[#6F6758] mt-0.5">
            Key agency performance indicators, volume distributions, and urgency ratios
          </p>
        </div>
      </div>

      {/* Summary KPI Highlights */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-card p-3.5 rounded-xl border border-line space-y-1">
          <div className="eyebrow">Completion Rate</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-emerald-700">
            {summary.total > 0 ? Math.round((summary.finished / summary.total) * 100) : 0}%
          </div>
          <div className="text-[11px] text-[#6F6758]">{summary.finished} of {summary.total} completed</div>
        </div>

        <div className="bg-card p-3.5 rounded-xl border border-line space-y-1">
          <div className="eyebrow">Review Queue</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-[#17140F]">{summary.sharedForApproval}</div>
          <div className="text-[11px] text-[#6F6758]">Waiting manager sign-off</div>
        </div>

        <div className="bg-card p-3.5 rounded-xl border border-line space-y-1">
          <div className="eyebrow">High Priority</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-red-600">{summary.urgent}</div>
          <div className="text-[11px] text-[#6F6758]">Urgent tasks active</div>
        </div>

        <div className="bg-card p-3.5 rounded-xl border border-line space-y-1">
          <div className="eyebrow">Active Talent</div>
          <div className="font-display text-[30px] leading-none font-semibold num mt-1 text-brand-dark">{summary.activeEmployees}</div>
          <div className="text-[11px] text-[#6F6758]">Active creative artists</div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        
        {/* Department Volume Breakdown */}
        <div className="bg-card p-4 rounded-xl border border-line space-y-3">
          <div>
            <h3 className="font-display text-[16px] font-semibold text-ink">Department Task Distribution</h3>
            <p className="text-[11px] text-[#6F6758]">Total assignments allocated by creative unit</p>
          </div>

          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.departmentDistribution} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                <CartesianGrid strokeDasharray="2 2" vertical={false} stroke="#E3DCCD" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6F6758' }} axisLine={{ stroke: '#E3DCCD' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6F6758' }} axisLine={{ stroke: '#E3DCCD' }} />
                <RechartsTooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E3DCCD', fontSize: '11px' }} />
                <Bar dataKey="count" name="Total Tasks" fill="#17140F" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Urgency Ratio */}
        <div className="bg-card p-4 rounded-xl border border-line space-y-3">
          <div>
            <h3 className="font-display text-[16px] font-semibold text-ink">Priority Distribution</h3>
            <p className="text-[11px] text-[#6F6758]">Workload segmentation by urgency category</p>
          </div>

          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.urgencyDistribution} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                <CartesianGrid strokeDasharray="2 2" vertical={false} stroke="#E3DCCD" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6F6758' }} axisLine={{ stroke: '#E3DCCD' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6F6758' }} axisLine={{ stroke: '#E3DCCD' }} />
                <RechartsTooltip contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E3DCCD', fontSize: '11px' }} />
                <Bar dataKey="count" name="Tasks" fill="#E5461C" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>

    </div>
  );
};

export default AnalyticsPage;
