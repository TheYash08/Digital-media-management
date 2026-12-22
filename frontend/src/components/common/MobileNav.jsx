import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { 
  LayoutDashboard, 
  CheckSquare, 
  FileCheck, 
  Users, 
  Bell, 
  Plus,
  Building2,
  FolderOpen,
  CalendarCheck
} from 'lucide-react';

export const MobileNav = ({ onOpenCreateTask }) => {
  const { isOwner, isManager } = useAuth();

  return (
    <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-card border-t border-[#E3DCCD] px-2 py-1.5 flex items-center justify-around">
      {(isOwner || isManager) && (
        <NavLink
          to="/dashboard"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 text-[10px] font-medium transition ${
              isActive ? 'text-brand-dark font-semibold' : 'text-[#6F6758]'
            }`
          }
        >
          <LayoutDashboard className="w-4 h-4" />
          <span>Home</span>
        </NavLink>
      )}

      <NavLink
        to="/tasks"
        className={({ isActive }) =>
          `flex flex-col items-center gap-0.5 text-[10px] font-medium transition ${
            isActive ? 'text-brand-dark font-semibold' : 'text-[#6F6758]'
          }`
        }
      >
        <CheckSquare className="w-4 h-4" />
        <span>{isOwner || isManager ? 'Tasks' : 'My tasks'}</span>
      </NavLink>

      {(isOwner || isManager) && (
        <button
          onClick={onOpenCreateTask}
          className="flex flex-col items-center justify-center -mt-4 w-9 h-9 bg-brand-dark text-white rounded-full shadow-sm hover:bg-brand-darker transition"
        >
          <Plus className="w-4 h-4" />
        </button>
      )}

      {isOwner ? (
        <NavLink
          to="/clients"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 text-[10px] font-medium transition ${
              isActive ? 'text-brand-dark font-semibold' : 'text-[#6F6758]'
            }`
          }
        >
          <Building2 className="w-4 h-4" />
          <span>Clients</span>
        </NavLink>
      ) : (
        <NavLink
          to="/tasks?status=shared_for_approval"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 text-[10px] font-medium transition ${
              isActive ? 'text-brand-dark font-semibold' : 'text-[#6F6758]'
            }`
          }
        >
          <FileCheck className="w-4 h-4" />
          <span>Review</span>
        </NavLink>
      )}

      <NavLink
        to="/files"
        className={({ isActive }) =>
          `flex flex-col items-center gap-0.5 text-[10px] font-medium transition ${
            isActive ? 'text-brand-dark font-semibold' : 'text-[#6F6758]'
          }`
        }
      >
        <FolderOpen className="w-4 h-4" />
        <span>Files</span>
      </NavLink>

      <NavLink
        to="/attendance"
        className={({ isActive }) =>
          `flex flex-col items-center gap-0.5 text-[10px] font-medium transition ${
            isActive ? 'text-brand-dark font-semibold' : 'text-[#6F6758]'
          }`
        }
      >
        <CalendarCheck className="w-4 h-4" />
        <span>Attendance</span>
      </NavLink>

      <NavLink
        to="/notifications"
        className={({ isActive }) =>
          `flex flex-col items-center gap-0.5 text-[10px] font-medium transition ${
            isActive ? 'text-brand-dark font-semibold' : 'text-[#6F6758]'
          }`
        }
      >
        <Bell className="w-4 h-4" />
        <span>Alerts</span>
      </NavLink>
    </div>
  );
};

export default MobileNav;
