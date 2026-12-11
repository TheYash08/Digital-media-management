import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import userService from '../../services/userService';
import { 
  Users, 
  ArrowRight,
  ShieldCheck,
  Search,
  UserPlus,
  UserMinus
} from 'lucide-react';
import { DEPARTMENTS } from '../../utils/formatters';
import { AddMemberModal, RemoveMemberModal } from '../../components/team/AddMemberModal';

export const TeamPage = () => {
  const { user, isOwner } = useAuth();
  const navigate = useNavigate();
  const [teamData, setTeamData] = useState(null);
  const [selectedDept, setSelectedDept] = useState('all');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState(null);

  const loadTeam = async () => {
    try {
      const res = await userService.getTeam();
      if (res.success) setTeamData(res);
    } catch (err) {
      console.error('Failed to load team data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTeam();
  }, []);

  if (isLoading || !teamData) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-md p-6 space-y-3">
        <div className="h-6 bg-[#F7F7F8] rounded animate-pulse w-48" />
        <div className="h-10 bg-[#F7F7F8] rounded animate-pulse" />
        <div className="h-10 bg-[#F7F7F8] rounded animate-pulse" />
      </div>
    );
  }

  const { owners, managers, employees } = teamData;
  const allMembers = [
    ...(owners || []).map(o => ({ ...o, category: 'Leadership', roleLabel: 'Agency Owner' })),
    ...(managers || []).map(m => ({ ...m, category: 'Management', roleLabel: 'Lead Manager' })),
    ...(employees || []).map(e => ({ ...e, category: 'Creative Unit', roleLabel: e.title || e.department }))
  ];

  const filteredMembers = allMembers.filter(member => {
    if (selectedDept !== 'all') {
      if (selectedDept === 'leadership' && member.role !== 'owner') return false;
      if (selectedDept === 'management' && member.role !== 'manager') return false;
      if (['video_editing', 'graphic_design', 'motion_graphics'].includes(selectedDept) && member.department !== selectedDept) return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      return member.name.toLowerCase().includes(q) || (member.email && member.email.toLowerCase().includes(q)) || (member.title && member.title.toLowerCase().includes(q));
    }
    return true;
  });

  return (
    <div className="space-y-4">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
        <div>
          <h1 className="text-xl font-bold text-[#111111] tracking-tight">Team Directory</h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Overview of team members, departments, and active workloads
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-xs font-medium text-[#6B7280]">
            Total Team: <strong className="text-[#111111]">{allMembers.length} members</strong>
          </div>
          {isOwner && (
            <button
              onClick={() => setShowAddModal(true)}
              className="px-3 py-1.5 text-xs font-medium text-white bg-brand-dark hover:bg-[#3B0764] rounded inline-flex items-center gap-1.5 transition"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Member</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-3 rounded-md border border-[#E5E7EB] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search team member by name or role..."
            className="w-full text-xs pl-8 pr-3 py-1.5 bg-[#F7F7F8] border border-[#E5E7EB] rounded focus:outline-none focus:border-brand-dark focus:bg-white text-[#111111]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {[
            { id: 'all', label: 'All' },
            { id: 'leadership', label: 'Leadership' },
            // A small agency run by the owner has no managers, so the filter would always be empty.
            ...((managers || []).length ? [{ id: 'management', label: 'Managers' }] : []),
            { id: 'video_editing', label: 'Video Editors' },
            { id: 'graphic_design', label: 'Designers' },
            { id: 'motion_graphics', label: 'Motion Artists' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedDept(tab.id)}
              className={`px-2.5 py-1 rounded font-medium text-xs transition whitespace-nowrap ${
                selectedDept === tab.id
                  ? 'bg-[#F3E8FF] text-brand-dark font-semibold'
                  : 'text-[#6B7280] hover:bg-gray-50 hover:text-[#111111]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Team Table */}
      <div className="bg-white rounded-md border border-[#E5E7EB] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#111111]">
            <thead className="bg-[#F7F7F8] border-b border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Name</th>
                <th className="py-2.5 px-3 font-semibold">Role</th>
                <th className="py-2.5 px-3 font-semibold">Department / Unit</th>
                <th className="py-2.5 px-3 font-semibold text-center">Active Tasks</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-4 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {filteredMembers.map((member) => {
                const dept = DEPARTMENTS[member.department] || { label: member.department || 'Management' };
                const activeCount = member.taskStats?.active ?? (member.role === 'manager' ? 5 : 0);

                return (
                  <tr
                    key={member.id}
                    className="hover:bg-[#F7F7F8] transition"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        {member.avatarUrl ? (
                          <img
                            src={member.avatarUrl}
                            alt={member.name}
                            className="w-7 h-7 rounded-full object-cover border border-[#E5E7EB]"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-brand-light/30 text-brand-dark font-bold text-xs flex items-center justify-center">
                            {member.name.charAt(0)}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-xs text-[#111111]">{member.name}</div>
                          {member.email && <div className="text-[11px] text-[#6B7280]">{member.email}</div>}
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap text-[#6B7280]">
                      <span className="font-medium text-[#111111]">{member.title || member.roleLabel}</span>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap text-[#6B7280]">
                      <span className="bg-[#F7F7F8] border border-[#E5E7EB] px-2 py-0.5 rounded text-[11px] font-medium text-[#111111]">
                        {dept.label}
                      </span>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap text-center">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${
                        activeCount > 6 ? 'bg-amber-50 text-amber-800' : 'bg-gray-100 text-[#111111]'
                      }`}>
                        {activeCount}
                      </span>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                        <span>Active</span>
                      </span>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {member.role === 'employee' ? (
                          <button
                            onClick={() => navigate(`/tasks?search=${encodeURIComponent(member.name)}`)}
                            className="px-2.5 py-1 text-xs font-medium text-brand-dark bg-[#F3E8FF] hover:bg-brand-light/30 rounded transition inline-flex items-center gap-1"
                          >
                            <span>View Tasks</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        ) : (
                          !(isOwner && member.role === 'manager') && (
                            <span className="text-[11px] text-[#6B7280] italic">Leadership</span>
                          )
                        )}
                        {isOwner && member.role !== 'owner' && (
                          <button
                            onClick={() => setMemberToRemove(member)}
                            title={`Remove ${member.name}`}
                            aria-label={`Remove ${member.name}`}
                            className="px-2 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded transition inline-flex items-center gap-1"
                          >
                            <UserMinus className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showAddModal && (
        <AddMemberModal
          managers={managers || []}
          owners={owners || []}
          onClose={() => setShowAddModal(false)}
          onAdded={loadTeam}
        />
      )}

      {memberToRemove && (
        <RemoveMemberModal
          member={memberToRemove}
          onClose={() => setMemberToRemove(null)}
          onRemoved={loadTeam}
        />
      )}

    </div>
  );
};

export default TeamPage;
