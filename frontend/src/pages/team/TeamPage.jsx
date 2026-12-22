import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import userService, { inviteService, inviteLink } from '../../services/userService';
import { 
  Users, 
  ArrowRight,
  ShieldCheck,
  Search,
  UserPlus,
  Trash2,
  Link2,
  X
} from 'lucide-react';
import { AddMemberModal, RemoveMemberModal, InviteLinkBox } from '../../components/team/AddMemberModal';
import { useNotifications } from '../../context/NotificationContext';

const inviteRoleLabel = (i) => (i.role === 'manager' ? 'Manager' : (i.title || 'Editor / designer'));
const daysLeft = (iso) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000));

export const TeamPage = () => {
  const { user, isOwner } = useAuth();
  const navigate = useNavigate();
  const [teamData, setTeamData] = useState(null);
  const [selectedDept, setSelectedDept] = useState('all');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [invites, setInvites] = useState([]);
  const [renewed, setRenewed] = useState(null); // { name, link } after "New link"
  const { showToast } = useNotifications();

  const loadInvites = async () => {
    if (!isOwner) return;
    try {
      const res = await inviteService.list();
      if (res.success) setInvites(res.invites);
    } catch (err) {
      console.error('Failed to load invites:', err);
    }
  };

  const renewInvite = async (invite) => {
    try {
      const res = await inviteService.renew(invite.id);
      setRenewed({ name: res.invite.name, link: inviteLink(res.token) });
      loadInvites();
    } catch (err) {
      showToast(err.message || 'Could not make a new link', 'error');
    }
  };

  const cancelInvite = async (invite) => {
    try {
      const res = await inviteService.cancel(invite.id);
      showToast(res.message || 'Invite cancelled', 'success');
      loadInvites();
    } catch (err) {
      showToast(err.message || 'Could not cancel the invite', 'error');
    }
  };

  const loadTeam = async () => {
    loadInvites();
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
      <div className="bg-card border border-[#E3DCCD] rounded-md p-6 space-y-3">
        <div className="h-6 bg-[#F7F6F3] rounded animate-pulse w-48" />
        <div className="h-10 bg-[#F7F6F3] rounded animate-pulse" />
        <div className="h-10 bg-[#F7F6F3] rounded animate-pulse" />
      </div>
    );
  }

  const { owners, managers, employees } = teamData;
  const allMembers = [
    ...(owners || []).map(o => ({ ...o, category: 'Leadership', roleLabel: 'Agency Owner' })),
    ...(managers || []).map(m => ({ ...m, category: 'Management', roleLabel: 'Project Leader' })),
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5">
        <div>
          <h1 className="page-title">Team Directory</h1>
          <p className="text-xs text-[#6F6758] mt-0.5">
            Overview of team members, departments, and active workloads
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-xs font-medium text-[#6F6758]">
            Total Team: <strong className="text-[#17140F]">{allMembers.length} members</strong>
          </div>
          {isOwner && (
            <button
              onClick={() => setShowAddModal(true)}
              className="px-3 py-1.5 text-xs font-medium text-white bg-brand-dark hover:bg-[#000000] rounded inline-flex items-center gap-1.5 transition"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Member</span>
            </button>
          )}
        </div>
      </div>

      {/* Invites waiting to be accepted */}
      {isOwner && invites.length > 0 && (
        <div className="bg-card rounded-xl border border-line overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#E3DCCD] bg-[#F7F6F3] flex items-center gap-2">
            <Link2 className="w-3.5 h-3.5 text-[#6F6758]" />
            <span className="text-xs font-semibold text-[#17140F]">Invited, not joined yet</span>
            <span className="text-[11px] text-[#6F6758]">({invites.length})</span>
          </div>
          <ul className="divide-y divide-[#E3DCCD]">
            {invites.map((inv) => (
              <li key={inv.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[#17140F] truncate">{inv.name}</div>
                  <div className="text-[11px] text-[#6F6758] truncate">
                    {inv.email} · {inviteRoleLabel(inv)} ·{' '}
                    {inv.expired
                      ? <span className="text-amber-800">link expired</span>
                      : `link works ${daysLeft(inv.expiresAt)} more day${daysLeft(inv.expiresAt) === 1 ? '' : 's'}`}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    onClick={() => renewInvite(inv)}
                    className="px-2.5 py-1 text-xs font-medium text-brand-dark bg-[#F0EADF] hover:bg-brand-light/30 rounded transition inline-flex items-center gap-1"
                  >
                    <Link2 className="w-3 h-3" />
                    <span>New link</span>
                  </button>
                  <button
                    onClick={() => cancelInvite(inv)}
                    aria-label={`Cancel invite for ${inv.name}`}
                    className="px-2 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded transition inline-flex items-center gap-1"
                  >
                    <X className="w-3 h-3" />
                    <span>Cancel</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-card p-3 rounded-xl border border-line flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#6F6758] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search team member by name or role..."
            className="w-full text-xs pl-8 pr-3 py-1.5 bg-[#F7F6F3] border border-[#E3DCCD] rounded focus:outline-none focus:border-brand-dark focus:bg-card text-[#17140F]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {[
            { id: 'all', label: 'All' },
            { id: 'leadership', label: 'Leadership' },
            // A small agency run by the owner has no managers, so the filter would always be empty.
            ...((managers || []).length ? [{ id: 'management', label: 'Project Leaders' }] : []),
            { id: 'video_editing', label: 'Video Editors' },
            { id: 'graphic_design', label: 'Designers' },
            { id: 'motion_graphics', label: 'Motion Artists' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedDept(tab.id)}
              className={`px-2.5 py-1 rounded font-medium text-xs transition whitespace-nowrap ${
                selectedDept === tab.id
                  ? 'bg-[#F0EADF] text-brand-dark font-semibold'
                  : 'text-[#6F6758] hover:bg-gray-50 hover:text-[#17140F]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Team Table */}
      <div className="bg-card rounded-xl border border-line overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#17140F]">
            <thead className="bg-[#F7F6F3] border-b border-[#E3DCCD] eyebrow">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Name</th>
                <th className="py-2.5 px-3 font-semibold">Role</th>
                <th className="py-2.5 px-4 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3DCCD]">
              {filteredMembers.map((member) => {
                return (
                  <tr
                    key={member.id}
                    className="hover:bg-[#F7F6F3] transition"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        {member.avatarUrl ? (
                          <img
                            src={member.avatarUrl}
                            alt={member.name}
                            className="w-7 h-7 rounded-full object-cover border border-[#E3DCCD]"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-brand-light/30 text-brand-dark font-bold text-xs flex items-center justify-center">
                            {member.name.charAt(0)}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-xs text-[#17140F]">{member.name}</div>
                          {member.email && <div className="text-[11px] text-[#6F6758]">{member.email}</div>}
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap text-[#6F6758]">
                      <span className="font-medium text-[#17140F]">{member.title || member.roleLabel}</span>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {member.role === 'employee' ? (
                          <button
                            onClick={() => navigate(`/tasks?search=${encodeURIComponent(member.name)}`)}
                            className="px-2.5 py-1 text-xs font-medium text-brand-dark bg-[#F0EADF] hover:bg-brand-light/30 rounded transition inline-flex items-center gap-1"
                          >
                            <span>View Tasks</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        ) : (
                          !(isOwner && member.role === 'manager') && (
                            <span className="text-[11px] text-[#6F6758] italic">Leadership</span>
                          )
                        )}
                        {isOwner && member.role !== 'owner' && (
                          <button
                            onClick={() => setMemberToRemove(member)}
                            title={`Remove ${member.name}`}
                            aria-label={`Remove ${member.name}`}
                            className="p-1.5 text-red-600 hover:text-red-700 hover:bg-red-50 rounded transition inline-flex items-center"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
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
          allowManagers={user?.accountType !== 'freelancer'}
          onClose={() => setShowAddModal(false)}
          onAdded={loadInvites}
        />
      )}

      {renewed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-ink/40 backdrop-blur-[2px]">
          <div className="bg-card rounded-2xl max-w-lg w-full p-5 border border-[#E3DCCD] shadow-lg space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3DCCD]">
              <h3 className="text-sm font-bold text-[#17140F]">New invite link</h3>
              <button onClick={() => setRenewed(null)} aria-label="Close" className="p-1 rounded text-[#6F6758] hover:text-[#17140F] hover:bg-gray-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <InviteLinkBox name={renewed.name} link={renewed.link} />
            <p className="text-[11px] text-[#6F6758]">The previous link for {renewed.name} no longer works.</p>
          </div>
        </div>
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
