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
      <div className="pb-3 border-b border-[#E3DCCD]">
        <h1 className="page-title">Account Profile</h1>
        <p className="text-xs text-[#6F6758] mt-0.5">User credentials, organizational role, and workspace settings</p>
      </div>

      {/* Main Profile Panel */}
      <div className="bg-card rounded-xl border border-line p-5 space-y-5">
        
        {/* User Summary Header */}
        <div className="flex items-center gap-4">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user?.name}
              className="w-14 h-14 rounded-full object-cover border border-[#E3DCCD]"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-brand-light/30 text-brand-dark font-bold text-xl flex items-center justify-center">
              {user?.name?.charAt(0) || 'U'}
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#17140F]">{user?.name}</h2>
              <span className="text-[11px] font-semibold px-2 py-0.2 rounded uppercase bg-[#F0EADF] text-brand-dark border border-brand-light">
                {user?.role}
              </span>
            </div>
            <p className="text-xs text-[#6F6758]">{user?.title || 'Creative Professional'}</p>
            <p className="text-xs text-[#6F6758]">{user?.email || `${user?.username}@obsidian.media`}</p>
          </div>
        </div>

        {/* Structured Information Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#E3DCCD] text-xs">
          <div className="p-3 bg-[#F7F6F3] rounded border border-[#E3DCCD]">
            <span className="text-[#6F6758] text-[11px] block mb-0.5">Department</span>
            <div className="font-semibold text-[#17140F] capitalize">
              {user?.department?.replace('_', ' ') || 'Executive Management'}
            </div>
          </div>

          <div className="p-3 bg-[#F7F6F3] rounded border border-[#E3DCCD]">
            <span className="text-[#6F6758] text-[11px] block mb-0.5">Lead Manager</span>
            <div className="font-semibold text-[#17140F]">
              {user?.role === 'owner' ? 'None (Agency Owner)' : user?.role === 'manager' ? 'Yash Patel (Executive Owner)' : 'Amit (Lead Manager)'}
            </div>
          </div>

          <div className="p-3 bg-[#F7F6F3] rounded border border-[#E3DCCD]">
            <span className="text-[#6F6758] text-[11px] block mb-0.5">Account Status</span>
            <div className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
              <span>Active</span>
            </div>
          </div>

          <div className="p-3 bg-[#F7F6F3] rounded border border-[#E3DCCD]">
            <span className="text-[#6F6758] text-[11px] block mb-0.5">Permissions</span>
            <div className="font-semibold text-[#17140F] capitalize">
              {user?.role === 'owner' ? 'Full Operational Access' : user?.role === 'manager' ? 'Task & Approval Management' : 'Artist Execution Workspace'}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E3DCCD]">
          <button
            onClick={() => setShowDemoModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#F0EADF] hover:bg-brand-light/30 text-brand-dark text-xs font-semibold rounded-lg transition shadow-xs"
          >
            <Sparkles className="w-4 h-4" />
            <span>Switch Role Account</span>
          </button>

          <div className="flex items-center gap-2">
            {user?.role === 'owner' && (
              <button
                onClick={handleResetData}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-card border border-[#E3DCCD] hover:bg-gray-50 text-[#6F6758] hover:text-[#17140F] text-xs font-medium rounded transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset Data</span>
              </button>
            )}

            <button
              onClick={logout}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-card border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium rounded transition"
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
