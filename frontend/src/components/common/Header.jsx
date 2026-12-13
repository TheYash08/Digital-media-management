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
import BrandMark from './BrandMark';
import Avatar from './Avatar';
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
    if (path.includes('/files')) return { section: 'Workspace', page: 'Files' };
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
      <header className="sticky top-0 z-30 h-14 bg-paper/90 backdrop-blur-md border-b border-line px-4 lg:px-10 flex items-center justify-between select-none">
        
        {/* Left: Brand + Breadcrumbs */}
        <div className="flex items-center gap-4 min-w-0">
          <button type="button" className="lg:hidden flex items-center gap-2 flex-shrink-0" onClick={() => navigate('/dashboard')}>
            <BrandMark size={26} />
            <span className="font-display font-semibold text-[15px] text-ink tracking-tight">Obsidian</span>
          </button>

          {/* Breadcrumbs */}
          <div className="hidden md:flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-eyebrow">
            <span className="text-faint">{breadcrumbs.section}</span>
            <span className="text-line-strong">/</span>
            <span className="text-ink">{breadcrumbs.page}</span>
          </div>
        </div>

        {/* Center: Search */}
        <div className="hidden md:block flex-1 max-w-xs mx-4">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-3.5 h-3.5 text-[#A29A89] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks…"
              className="w-full bg-card/70 hover:bg-card focus:bg-card text-[12.5px] pl-8 pr-14 py-[7px] rounded-lg border border-line focus:outline-none focus:border-ink/50 transition-colors placeholder:text-faint"
            />
            <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[9.5px] text-mute bg-paper px-1.5 py-0.5 rounded border border-line font-mono">
              Ctrl K
            </kbd>
          </form>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          
          {/* Switch Role Button */}
          <button
            onClick={() => setShowDemoModal(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 hover:bg-card text-mute hover:text-ink rounded-lg text-[12px] font-medium border border-dashed border-line-strong transition-colors"
            title="Switch demo role"
          >
            <Users className="w-3.5 h-3.5 text-[#6F6758]" />
            <span className="hidden sm:inline"><span className="font-mono text-[9.5px] tracking-eyebrow text-faint mr-1">DEMO</span>Switch role</span>
          </button>

          {/* Notifications Bell */}
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setShowNotifMenu(!showNotifMenu)}
              className="relative p-1.5 rounded text-[#575043] hover:text-[#17140F] hover:bg-[#EEE9DE] transition-colors"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 flex h-3.5 min-w-[0.875rem] px-0.5 items-center justify-center rounded-full bg-signal-500 text-[9px] font-bold text-white leading-none">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Notification Dropdown */}
            {showNotifMenu && (
              <div className="absolute right-0 mt-1.5 w-80 bg-card rounded-xl border border-line shadow-dropdown z-50 overflow-hidden text-[12px]">
                <div className="flex items-center justify-between px-3 py-2 bg-[#F8F5EE] border-b border-[#E3DCCD]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#17140F]">Notifications</span>
                    {unreadCount > 0 && (
                      <span className="bg-[#F0EADF] text-[#17140F] text-[10px] font-bold px-1.5 py-0.2 rounded">
                        {unreadCount} new
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-[11px] font-medium text-[#17140F] hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-[#E3DCCD]">
                  {notifications.length === 0 ? (
                    <div className="py-6 text-center text-[#A29A89] text-[12px]">
                      No notifications
                    </div>
                  ) : (
                    notifications.slice(0, 6).map((n) => (
                      <div
                        key={n.id}
                        onClick={() => handleNotificationClick(n)}
                        className={`p-2.5 hover:bg-[#F8F5EE] transition cursor-pointer flex items-start gap-2.5 ${
                          !n.read ? 'bg-[#F8F4EC]' : ''
                        }`}
                      >
                        <div className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 mt-0.5 ${
                          n.type === 'CHANGES_REQUESTED' ? 'bg-rose-100 text-rose-700' :
                          n.type === 'TASK_APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                          'bg-[#F0EADF] text-[#17140F]'
                        }`}>
                          {n.type === 'CHANGES_REQUESTED' ? <AlertCircle className="w-3 h-3" /> :
                           n.type === 'TASK_APPROVED' ? <CheckCircle2 className="w-3 h-3" /> :
                           <Bell className="w-3 h-3" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-[12px] leading-tight ${!n.read ? 'font-semibold text-[#17140F]' : 'text-[#3D372D]'}`}>
                            {n.title}
                          </p>
                          <p className="text-[11px] text-[#6F6758] line-clamp-1 mt-0.5">{n.message}</p>
                          <span className="text-[10px] text-[#A29A89] mt-0.5 block">
                            {formatRelativeTime(n.createdAt)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-2 bg-[#F8F5EE] border-t border-[#E3DCCD] text-center">
                  <button
                    onClick={() => { setShowNotifMenu(false); navigate('/notifications'); }}
                    className="text-[11px] font-semibold text-[#17140F] hover:underline"
                  >
                    View All Notifications
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-[#E3DCCD]" />

          {/* User Profile Dropdown */}
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-2 p-1 rounded hover:bg-[#EEE9DE] transition-colors"
            >
              <Avatar name={user?.name} src={user?.avatarUrl} size={26} />
              <div className="hidden sm:block lg:hidden text-left">
                <span className="text-[12px] font-semibold text-[#17140F] leading-none block">{user?.name}</span>
                <span className="text-[10px] text-[#6F6758] uppercase tracking-wide font-medium">{user?.role}</span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-[#6F6758]" />
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 mt-1.5 w-48 bg-card rounded-xl border border-line shadow-dropdown z-50 py-1 text-[12px]">
                <div className="px-3 py-2 border-b border-[#E3DCCD]">
                  <p className="font-semibold text-[#17140F] truncate">{user?.name}</p>
                  <p className="text-[11px] text-[#6F6758] truncate">{user?.email}</p>
                </div>
                <button
                  onClick={() => { setShowProfileMenu(false); navigate('/profile'); }}
                  className="w-full text-left px-3 py-1.5 text-[#3D372D] hover:bg-[#EEE9DE] flex items-center gap-2"
                >
                  <User className="w-3.5 h-3.5 text-[#6F6758]" />
                  <span>My Profile</span>
                </button>
                <button
                  onClick={() => { setShowProfileMenu(false); setShowDemoModal(true); }}
                  className="w-full text-left px-3 py-1.5 text-[#3D372D] hover:bg-[#EEE9DE] flex items-center gap-2"
                >
                  <Users className="w-3.5 h-3.5 text-[#6F6758]" />
                  <span>Switch Role</span>
                </button>
                <div className="border-t border-[#E3DCCD] my-1" />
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

