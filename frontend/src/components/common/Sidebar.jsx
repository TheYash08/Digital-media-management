import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import {
  LayoutDashboard,
  CheckSquare,
  Users,
  Bell,
  User,
  Plus,
  Building2,
  FolderOpen,
  Clapperboard,
  CalendarCheck,
  Wallet,
  IndianRupee,
  Plug
} from 'lucide-react';
import BrandMark from './BrandMark';
import Avatar from './Avatar';
import { roleLabel } from '../../utils/roles';

export const Sidebar = ({ onOpenCreateTask }) => {
  const { user, isOwner, isManager } = useAuth();
  const { unreadCount } = useNotifications();
  const location = useLocation();

  const workspaceNav = [
    ...(isOwner || isManager ? [{ label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard }] : []),
    { label: isOwner || isManager ? 'Tasks' : 'My tasks', to: '/tasks', icon: CheckSquare },
    ...(isOwner ? [{ label: 'Clients', to: '/clients', icon: Building2 }] : []),
    { label: 'Reviews', to: '/reviews', icon: Clapperboard },
    { label: 'Files', to: '/files', icon: FolderOpen },
    ...(isOwner || isManager ? [{ label: 'Team', to: '/team', icon: Users }] : []),
    { label: 'Attendance', to: '/attendance', icon: CalendarCheck },
    ...(isOwner ? [
      { label: 'Payroll', to: '/payroll', icon: Wallet },
      { label: 'Money', to: '/finance', icon: IndianRupee }
    ] : [])
  ];

  const systemNav = [
    { label: 'Notifications', to: '/notifications', icon: Bell, badge: unreadCount },
    ...(isOwner ? [{ label: 'Integrations', to: '/settings/integrations', icon: Plug }] : []),
    { label: 'Profile', to: '/profile', icon: User }
  ];

  const renderNavLink = (item) => {
    const Icon = item.icon;
    const isExact = item.to.includes('?')
      ? location.pathname + location.search === item.to
      : location.pathname.startsWith(item.to.split('?')[0]) && !location.search.includes('status=');

    return (
      <NavLink
        key={item.label + item.to}
        to={item.to}
        className={({ isActive }) => {
          const active = item.to.includes('?') ? isExact : isActive && isExact;
          return `group relative flex items-center gap-2.5 pl-3 pr-2 py-[7px] rounded-lg text-[13px] transition-colors ${
            active
              ? 'bg-[#FFFDF8]/[0.08] text-[#FFFDF8] font-medium'
              : 'text-[#FFFDF8]/55 hover:text-[#FFFDF8] hover:bg-[#FFFDF8]/[0.05]'
          }`;
        }}
      >
        {({ isActive }) => {
          const active = item.to.includes('?') ? isExact : isActive && isExact;
          return (
            <>
              <span className={`absolute left-0 top-1/2 -translate-y-1/2 h-4 w-[3px] rounded-r bg-signal-500 transition-opacity ${active ? 'opacity-100' : 'opacity-0'}`} />
              <Icon className="w-[15px] h-[15px] flex-shrink-0" strokeWidth={1.75} />
              <span className="truncate flex-1">{item.label}</span>
              {item.badge > 0 && (
                <span className="num text-[10px] px-1.5 py-[1px] rounded bg-signal-500 text-white">{item.badge > 9 ? '9+' : item.badge}</span>
              )}
            </>
          );
        }}
      </NavLink>
    );
  };

  return (
    <aside className="hidden lg:flex flex-col w-[232px] shrink-0 bg-ink text-[#FFFDF8] h-screen sticky top-0 select-none">
      {/* Brand */}
      <div className="h-14 px-4 flex items-center gap-2.5 border-b border-[#FFFDF8]/[0.07]">
        <BrandMark size={26} tone="light" />
        <div className="leading-none">
          <div className="font-display font-semibold text-[15px] tracking-tight">Velnox</div>
          <div className="font-mono text-[9px] tracking-eyebrow text-[#FFFDF8]/40 mt-1">STUDIO OS</div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {(isOwner || isManager) && (
          <button
            onClick={onOpenCreateTask}
            className="w-full flex items-center justify-between gap-1.5 py-2 pl-3 pr-2 bg-signal-500 hover:bg-signal-600 text-white text-[13px] font-medium rounded-lg shadow-press transition-colors"
          >
            <span className="flex items-center gap-2"><Plus className="w-4 h-4" strokeWidth={2.25} /> New task</span>
            <kbd className="font-mono text-[9.5px] px-1.5 py-0.5 rounded bg-black/15 text-white/80">N</kbd>
          </button>
        )}

        <div>
          <div className="px-3 mb-2 font-mono text-[9.5px] tracking-eyebrow text-[#FFFDF8]/35">WORKSPACE</div>
          <nav className="space-y-0.5">{workspaceNav.map(renderNavLink)}</nav>
        </div>

        <div>
          <div className="px-3 mb-2 font-mono text-[9.5px] tracking-eyebrow text-[#FFFDF8]/35">YOU</div>
          <nav className="space-y-0.5">{systemNav.map(renderNavLink)}</nav>
        </div>
      </div>

      {/* Signed-in person */}
      <div className="m-3 p-2.5 rounded-lg bg-[#FFFDF8]/[0.05] flex items-center gap-2.5">
        <Avatar name={user?.name} src={user?.avatarUrl} size={28} />
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-medium truncate">{user?.name}</div>
          <div className="font-mono text-[9.5px] tracking-eyebrow text-[#FFFDF8]/45 uppercase">{roleLabel(user?.role)}</div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
