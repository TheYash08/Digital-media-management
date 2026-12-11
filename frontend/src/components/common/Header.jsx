import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
  Bell, 
  Users, 
  LogOut, 
  Check, 
  Clock, 
  AlertCircle, 
  CheckCircle2, 
  ChevronDown, 
  Search,
  User,
  ExternalLink
} from 'lucide-react';
import DemoSwitcherModal from './DemoSwitcherModal';
import { formatRelativeTime } from '../../utils/formatters';

export const Header = () => {
  const { user, logout, isOwner, isManager, isEmployee } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showDemoModal, setShowDemoModal] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const notifRef = useRef(null);
  const profileRef = useRef(null);
  const searchInputRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifMenu(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keyboard shortcut Ctrl+K to focus search
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/tasks?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleNotificationClick = (notif) => {
    markAsRead(notif.id);
    setShowNotifMenu(false);
    if (notif.taskId) {
      navigate(`/tasks?taskId=${notif.taskId}`);
    }
  };

  // Breadcrumbs generator
  const getBreadcrumbs = () => {
    const path = location.pathname;
    if (path.includes('/dashboard')) return { section: 'Workspace', page: isOwner ? 'Agency Overview' : isManager ? 'Team Dashboard' : 'My Tasks' };
    if (path.includes('/tasks')) return { section: 'Workspace', page: 'Tasks Pipeline' };
    if (path.includes('/clients')) return { section: 'Management', page: 'Clients' };
    if (path.includes('/approvals')) return { section: 'Management', page: 'Approvals Queue' };
    if (path.includes('/team')) return { section: 'Management', page: 'Team Directory' };
    if (path.includes('/analytics')) return { section: 'Management', page: 'Performance Analytics' };
    if (path.includes('/notifications')) return { section: 'System', page: 'Notifications' };
    if (path.includes('/profile')) return { section: 'System', page: 'User Profile' };
    return { section: 'Workspace', page: 'Dashboard' };
  };

  const breadcrumbs = getBreadcrumbs();

  return (
    <>
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E5E7EB] px-4 lg:px-6 flex items-center justify-between select-none">
        
        {/* Left: Brand + Breadcrumbs */}
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2 cursor-pointer flex-shrink-0" onClick={() => navigate('/dashboard')}>
            <div className="w-7 h-7 rounded bg-[#4C1D95] text-white flex items-center justify-center font-bold text-xs tracking-tight">
              OM
            </div>
            <span className="font-bold text-[14px] text-[#111111] hidden sm:inline tracking-tight">
              Obsidian Media
            </span>
          </div>

          <div className="h-4 w-px bg-[#E5E7EB] hidden md:block" />

          {/* Breadcrumbs */}
          <div className="hidden md:flex items-center gap-1.5 text-[12px]">
            <span className="text-[#6B7280]">{breadcrumbs.section}</span>
            <span className="text-[#9CA3AF]">/</span>
            <span className="font-semibold text-[#111111]">{breadcrumbs.page}</span>
          </div>
        </div>

        {/* Center: Search */}
        <div className="hidden md:block flex-1 max-w-xs mx-4">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks, people..."
              className="w-full bg-[#F7F7F8] hover:bg-[#F3F4F6] focus:bg-white text-[12px] pl-8 pr-12 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-[#4C1D95] transition-colors"
            />
            <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#9CA3AF] bg-white px-1.5 py-0.5 rounded border border-[#E5E7EB] font-sans">
              Ctrl K
            </kbd>
          </form>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          
          {/* Switch Role Button */}
          <button
            onClick={() => setShowDemoModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#F7F7F8] hover:bg-[#F3F4F6] text-[#374151] rounded-lg text-[12px] font-semibold border border-[#E5E7EB] transition-colors"
            title="Switch demo role"
          >
            <Users className="w-3.5 h-3.5 text-[#6B7280]" />
            <span className="hidden sm:inline">Switch Role</span>
          </button>

          {/* Notifications Bell */}
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setShowNotifMenu(!showNotifMenu)}
              className="relative p-1.5 rounded text-[#4B5563] hover:text-[#111111] hover:bg-[#F3F4F6] transition-colors"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 flex h-3.5 min-w-[0.875rem] px-0.5 items-center justify-center rounded-full bg-[#DC2626] text-[9px] font-bold text-white leading-none">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Notification Dropdown */}
            {showNotifMenu && (
              <div className="absolute right-0 mt-1.5 w-80 bg-white rounded border border-[#E5E7EB] shadow-dropdown z-50 overflow-hidden text-[12px]">
                <div className="flex items-center justify-between px-3 py-2 bg-[#F9FAFB] border-b border-[#E5E7EB]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#111111]">Notifications</span>
                    {unreadCount > 0 && (
                      <span className="bg-[#F3E8FF] text-[#4C1D95] text-[10px] font-bold px-1.5 py-0.2 rounded">
                        {unreadCount} new
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-[11px] font-medium text-[#4C1D95] hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-[#E5E7EB]">
                  {notifications.length === 0 ? (
                    <div className="py-6 text-center text-[#9CA3AF] text-[12px]">
                      No notifications
                    </div>
                  ) : (
                    notifications.slice(0, 6).map((n) => (
                      <div
                        key={n.id}
                        onClick={() => handleNotificationClick(n)}
                        className={`p-2.5 hover:bg-[#F9FAFB] transition cursor-pointer flex items-start gap-2.5 ${
                          !n.read ? 'bg-[#FAF5FF]' : ''
                        }`}
                      >
                        <div className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 mt-0.5 ${
                          n.type === 'CHANGES_REQUESTED' ? 'bg-rose-100 text-rose-700' :
                          n.type === 'TASK_APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                          'bg-[#F3E8FF] text-[#4C1D95]'
                        }`}>
                          {n.type === 'CHANGES_REQUESTED' ? <AlertCircle className="w-3 h-3" /> :
                           n.type === 'TASK_APPROVED' ? <CheckCircle2 className="w-3 h-3" /> :
                           <Bell className="w-3 h-3" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-[12px] leading-tight ${!n.read ? 'font-semibold text-[#111111]' : 'text-[#374151]'}`}>
                            {n.title}
                          </p>
                          <p className="text-[11px] text-[#6B7280] line-clamp-1 mt-0.5">{n.message}</p>
                          <span className="text-[10px] text-[#9CA3AF] mt-0.5 block">
                            {formatRelativeTime(n.createdAt)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-2 bg-[#F9FAFB] border-t border-[#E5E7EB] text-center">
                  <button
                    onClick={() => { setShowNotifMenu(false); navigate('/notifications'); }}
                    className="text-[11px] font-semibold text-[#4C1D95] hover:underline"
                  >
                    View All Notifications
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-[#E5E7EB]" />

          {/* User Profile Dropdown */}
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-2 p-1 rounded hover:bg-[#F3F4F6] transition-colors"
            >
              <img
                src={user?.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'}
                alt={user?.name || 'User'}
                className="w-6 h-6 rounded-full object-cover border border-[#E5E7EB]"
              />
              <div className="hidden lg:block text-left">
                <span className="text-[12px] font-semibold text-[#111111] leading-none block">{user?.name}</span>
                <span className="text-[10px] text-[#6B7280] uppercase tracking-wide font-medium">{user?.role}</span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-[#6B7280]" />
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 mt-1.5 w-48 bg-white rounded border border-[#E5E7EB] shadow-dropdown z-50 py-1 text-[12px]">
                <div className="px-3 py-2 border-b border-[#E5E7EB]">
                  <p className="font-semibold text-[#111111] truncate">{user?.name}</p>
                  <p className="text-[11px] text-[#6B7280] truncate">{user?.email}</p>
                </div>
                <button
                  onClick={() => { setShowProfileMenu(false); navigate('/profile'); }}
                  className="w-full text-left px-3 py-1.5 text-[#374151] hover:bg-[#F3F4F6] flex items-center gap-2"
                >
                  <User className="w-3.5 h-3.5 text-[#6B7280]" />
                  <span>My Profile</span>
                </button>
                <button
                  onClick={() => { setShowProfileMenu(false); setShowDemoModal(true); }}
                  className="w-full text-left px-3 py-1.5 text-[#374151] hover:bg-[#F3F4F6] flex items-center gap-2"
                >
                  <Users className="w-3.5 h-3.5 text-[#6B7280]" />
                  <span>Switch Role</span>
                </button>
                <div className="border-t border-[#E5E7EB] my-1" />
                <button
                  onClick={() => { setShowProfileMenu(false); logout(); }}
                  className="w-full text-left px-3 py-1.5 text-[#DC2626] hover:bg-[#FEE2E2]/50 flex items-center gap-2 font-medium"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>

        </div>

      </header>

      {/* Demo Switcher Modal */}
      <DemoSwitcherModal isOpen={showDemoModal} onClose={() => setShowDemoModal(false)} />
    </>
  );
};

export default Header;

