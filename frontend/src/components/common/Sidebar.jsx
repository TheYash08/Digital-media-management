import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { 
  LayoutDashboard, 
  CheckSquare, 
  Clock, 
  Users, 
  BarChart3, 
  Bell, 
  User, 
  Plus,
  FileCheck2,
  Settings,
  FolderKanban,
  ShieldAlert,
  Building2
} from 'lucide-react';

export const Sidebar = ({ onOpenCreateTask }) => {
  const { user, isOwner, isManager, isEmployee } = useAuth();
  const location = useLocation();

  const workspaceNav = [
    { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
    { label: 'Tasks', to: '/tasks', icon: CheckSquare },
    // Approvals live in the Tasks page's "For Approval" tab, so they have no menu entry.
    ...(isOwner ? [{ label: 'Clients', to: '/clients', icon: Building2 }] : []),
    ...(isOwner || isManager ? [
      { label: 'Team', to: '/team', icon: Users },
      { label: 'Analytics', to: '/analytics', icon: BarChart3 },
    ] : [
      { label: 'For Approval', to: '/tasks?status=shared_for_approval', icon: Clock },
      { label: 'Completed', to: '/tasks?status=finished', icon: FileCheck2 },
    ])
  ];

  const systemNav = [
    { label: 'Notifications', to: '/notifications', icon: Bell },
    { label: 'Profile', to: '/profile', icon: User }
  ];

  const renderNavLink = (item) => {
    const Icon = item.icon;
    const isExact = item.to.includes('?') 
      ? location.pathname + location.search === item.to
      : location.pathname === item.to && !location.search;

    return (
      <NavLink
        key={item.label + item.to}
        to={item.to}
        className={({ isActive }) => {
          const active = item.to.includes('?') ? isExact : isActive;
          return `flex items-center justify-between px-3 py-2 rounded text-[13px] font-medium transition-colors ${
            active
              ? 'bg-[#F3E8FF] text-[#4C1D95] font-semibold'
              : 'text-[#374151] hover:text-[#111111] hover:bg-[#F3F4F6]'
          }`;
        }}
      >
        <div className="flex items-center gap-2.5">
          <Icon className="w-4 h-4 text-current flex-shrink-0" strokeWidth={1.75} />
          <span className="truncate">{item.label}</span>
        </div>
      </NavLink>
    );
  };

  return (
    <aside className="hidden lg:flex flex-col w-[230px] bg-white border-r border-[#E5E7EB] min-h-[calc(100vh-56px)] select-none">
      
      {/* Sidebar Content */}
      <div className="p-3 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-4">
          
          {/* Create Task Button */}
          {(isOwner || isManager) && (
            <button
              onClick={onOpenCreateTask}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-[#4C1D95] hover:bg-[#3B0764] text-white text-[13px] font-medium rounded shadow-subtle transition-colors"
            >
              <Plus className="w-4 h-4 text-white" />
              <span>New Task</span>
            </button>
          )}

          {/* Section: Workspace */}
          <div>
            <span className="px-3 text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider block mb-1.5">
              Workspace
            </span>
            <nav className="space-y-0.5">
              {workspaceNav.map(renderNavLink)}
            </nav>
          </div>

          {/* Section: System */}
          <div className="pt-2 border-t border-[#E5E7EB]">
            <span className="px-3 text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider block mb-1.5">
              System
            </span>
            <nav className="space-y-0.5">
              {systemNav.map(renderNavLink)}
            </nav>
          </div>

        </div>

        {/* Footer info pill */}
        <div className="pt-3 border-t border-[#E5E7EB]">
          <div className="p-2.5 bg-[#F9FAFB] rounded border border-[#E5E7EB] text-[11px] text-[#6B7280]">
            <div className="font-semibold text-[#111111] mb-0.5">Obsidian Media OS</div>
            <div className="flex items-center justify-between text-[10px]">
              <span>Internal v1.2</span>
              <span className="inline-flex items-center gap-1 text-[#059669] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
                Online
              </span>
            </div>
          </div>
        </div>

      </div>
    </aside>
  );
};

export default Sidebar;

