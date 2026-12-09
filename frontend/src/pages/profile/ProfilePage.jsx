import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { 
  LogOut, 
  RefreshCw, 
  Sparkles, 
  ShieldCheck, 
  Briefcase, 
  Mail, 
  User as UserIcon 
} from 'lucide-react';
import DemoSwitcherModal from '../../components/common/DemoSwitcherModal';

export const ProfilePage = () => {
  const { user, logout, resetDemoData } = useAuth();
  const { showToast } = useNotifications();
  const [showDemoModal, setShowDemoModal] = useState(false);

  const handleResetData = async () => {
    if (window.confirm('Reset all demo tasks, comments, and activity logs to default seed state?')) {
      await resetDemoData();
      showToast('Demo data reset successfully', 'success');
    }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      
      {/* Header */}
      <div className="pb-3 border-b border-[#E5E7EB]">
        <h1 className="text-xl font-bold text-[#111111] tracking-tight">Account Profile</h1>
        <p className="text-xs text-[#6B7280] mt-0.5">User credentials, organizational role, and workspace settings</p>
      </div>

      {/* Main Profile Panel */}
      <div className="bg-white rounded-md border border-[#E5E7EB] p-5 space-y-5">
        
        {/* User Summary Header */}
        <div className="flex items-center gap-4">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user?.name}
              className="w-14 h-14 rounded-full object-cover border border-[#E5E7EB]"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-brand-light/30 text-brand-dark font-bold text-xl flex items-center justify-center">
              {user?.name?.charAt(0) || 'U'}
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#111111]">{user?.name}</h2>
              <span className="text-[11px] font-semibold px-2 py-0.2 rounded uppercase bg-[#F3E8FF] text-brand-dark border border-brand-light">
                {user?.role}
              </span>
            </div>
            <p className="text-xs text-[#6B7280]">{user?.title || 'Creative Professional'}</p>
            <p className="text-xs text-[#6B7280]">{user?.email || `${user?.username}@obsidian.media`}</p>
          </div>
        </div>

        {/* Structured Information Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#E5E7EB] text-xs">
          <div className="p-3 bg-[#F7F7F8] rounded border border-[#E5E7EB]">
            <span className="text-[#6B7280] text-[11px] block mb-0.5">Department</span>
            <div className="font-semibold text-[#111111] capitalize">
              {user?.department?.replace('_', ' ') || 'Executive Management'}
            </div>
          </div>

          <div className="p-3 bg-[#F7F7F8] rounded border border-[#E5E7EB]">
            <span className="text-[#6B7280] text-[11px] block mb-0.5">Lead Manager</span>
            <div className="font-semibold text-[#111111]">
              {user?.role === 'owner' ? 'None (Agency Owner)' : user?.role === 'manager' ? 'Yash Patel (Executive Owner)' : 'Amit (Lead Manager)'}
            </div>
          </div>

          <div className="p-3 bg-[#F7F7F8] rounded border border-[#E5E7EB]">
            <span className="text-[#6B7280] text-[11px] block mb-0.5">Account Status</span>
            <div className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
              <span>Active</span>
            </div>
          </div>

          <div className="p-3 bg-[#F7F7F8] rounded border border-[#E5E7EB]">
            <span className="text-[#6B7280] text-[11px] block mb-0.5">Permissions</span>
            <div className="font-semibold text-[#111111] capitalize">
              {user?.role === 'owner' ? 'Full Operational Access' : user?.role === 'manager' ? 'Task & Approval Management' : 'Artist Execution Workspace'}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E5E7EB]">
          <button
            onClick={() => setShowDemoModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#F3E8FF] hover:bg-brand-light/30 text-brand-dark text-xs font-semibold rounded-lg transition shadow-xs"
          >
            <Sparkles className="w-4 h-4" />
            <span>Switch Role Account</span>
          </button>

          <div className="flex items-center gap-2">
            {user?.role === 'owner' && (
              <button
                onClick={handleResetData}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#E5E7EB] hover:bg-gray-50 text-[#6B7280] hover:text-[#111111] text-xs font-medium rounded transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset Data</span>
              </button>
            )}

            <button
              onClick={logout}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium rounded transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>

      <DemoSwitcherModal isOpen={showDemoModal} onClose={() => setShowDemoModal(false)} />

    </div>
  );
};

export default ProfilePage;
