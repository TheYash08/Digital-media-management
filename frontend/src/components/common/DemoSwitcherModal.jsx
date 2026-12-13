import React from 'react';
import { useAuth, DEMO_ACCOUNTS } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { X, RefreshCw, Sparkles } from 'lucide-react';

export const DemoSwitcherModal = ({ isOpen, onClose }) => {
  const { user, switchDemoUser, resetDemoData, isLoading } = useAuth();
  const { showToast } = useNotifications();

  if (!isOpen) return null;

  const handleSelectUser = async (email, name, role) => {
    const res = await switchDemoUser(email);
    if (res.success) {
      showToast(`Switched active session to ${name} (${role.toUpperCase()})`, 'success');
      onClose();
    } else {
      showToast('Failed to switch user', 'error');
    }
  };

  const handleReset = async () => {
    if (window.confirm('Reset all tasks, comments, and notifications back to default seed?')) {
      await resetDemoData();
      showToast('Demo data reset', 'success');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-xl max-w-2xl w-full p-6 sm:p-7 border border-[#E3DCCD] shadow-2xl relative">
        <div className="flex items-center justify-between pb-4 border-b border-[#E3DCCD] mb-5">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#17140F]">Switch Demo Role</h3>
            <p className="text-xs text-[#6F6758] mt-1">Select an account to test different workflow permissions</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6F6758] hover:text-[#17140F] hover:bg-[#EEE9DE] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6 max-h-[65vh] overflow-y-auto pr-1">
          {DEMO_ACCOUNTS.map((acc) => {
            const isCurrent = user?.email === acc.email;
            return (
              <button
                key={acc.email}
                onClick={() => handleSelectUser(acc.email, acc.name, acc.role)}
                disabled={isLoading}
                className={`flex items-start gap-3.5 p-4 rounded-xl border text-left transition-all duration-150 ${
                  isCurrent
                    ? 'border-brand-dark bg-[#F8F4EC] ring-2 ring-brand-dark/20 shadow-xs'
                    : 'border-[#E3DCCD] hover:border-gray-300 hover:bg-[#F8F5EE] hover:shadow-sm'
                }`}
              >
                <img
                  src={acc.avatar}
                  alt={acc.name}
                  className="w-11 h-11 rounded-full object-cover border border-[#E3DCCD] flex-shrink-0 shadow-xs"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-semibold text-[#17140F] truncate">{acc.name}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider shrink-0 ${
                      acc.role === 'owner'
                        ? 'bg-brand-dark text-white'
                        : acc.role === 'manager'
                        ? 'bg-[#F0EADF] text-brand-dark font-bold'
                        : 'bg-gray-100 text-[#3D372D]'
                    }`}>
                      {acc.badge}
                    </span>
                  </div>
                  <p className="text-xs text-[#6F6758] line-clamp-1">{acc.title}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-[#E3DCCD] text-xs">
          {user?.role === 'owner' ? (
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[#6F6758] hover:text-[#17140F] hover:bg-[#EEE9DE] font-medium transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset Demo Seed</span>
            </button>
          ) : <span />}
          <button
            onClick={onClose}
            className="px-4 py-2 bg-[#EEE9DE] hover:bg-[#E3DCCD] text-[#17140F] text-xs font-semibold rounded-lg transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default DemoSwitcherModal;
