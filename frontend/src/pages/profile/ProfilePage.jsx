import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { LogOut } from 'lucide-react';

export const ProfilePage = () => {
  const { user, logout } = useAuth();
  return (
    <div className="space-y-4 max-w-2xl">
      
      {/* Header */}
      <div className="pb-3 border-b border-[#E3DCCD]">
        <h1 className="page-title">Profile</h1>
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
            <p className="text-xs text-[#6F6758]">{user?.email || user?.username}</p>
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

        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#E3DCCD]">
          <div className="flex items-center gap-2">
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

    </div>
  );
};

export default ProfilePage;
