import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircleCheckBig, Clock, Link2, Search, UserMinus, UserPlus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import userService, { inviteService, inviteLink } from '../../services/userService';
import { AddMemberModal, InviteLinkBox, RemoveMemberModal } from '../../components/team/AddMemberModal';
import { Card, Problem, Waiting } from '../../components/common/kit';
import { Dialog, confirmDialog } from '../../components/ui/dialog';
import { DropMenu } from '../../components/ui/menu';
import SlideTabs from '../../components/ui/tabs';
import Avatar from '../../components/common/Avatar';
import { DEPARTMENTS } from '../../utils/formatters';
import { roleLabel } from '../../utils/roles';

const daysLeft = (iso) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000));
const jobOf = (m) => m.title || (m.role === 'employee' ? DEPARTMENTS[m.department]?.label || 'Team member' : roleLabel(m.role));

// One person: who they are, how full their week is, and the way to their work.
const PersonCard = ({ person, most, menu }) => {
  const { active = 0, overdue = 0, review = 0 } = person.taskStats || {};
  const member = person.role === 'employee';
  return (
    <li className="relative rounded-2xl bg-ink-3 p-5 flex flex-col">
      <div className="flex items-start gap-3.5 pr-8">
        <Avatar name={person.name} src={person.avatarUrl} size={52} />
        <div className="min-w-0 pt-0.5">
          <p className="text-read font-semibold text-ink break-words">{person.name}</p>
          <p className="text-body text-mute truncate">{jobOf(person)}</p>
        </div>
      </div>
      {member ? (
        <Link to={`/tasks?search=${encodeURIComponent(person.name)}`} className="group/work mt-5 block rounded-lg">
          <span className="flex items-baseline justify-between gap-2 text-body"><span className="text-ink group-hover/work:underline underline-offset-2">{active ? `${active} open task${active === 1 ? '' : 's'}` : 'Free for new work'}</span>{overdue > 0 ? <span className="text-small font-semibold text-bad">{overdue} late</span> : review > 0 && <span className="text-small text-mute">{review} to approve</span>}</span>
          <span className="mt-2 block h-1.5 rounded-full bg-ink/10 overflow-hidden" aria-hidden="true"><span className="block h-full rounded-full bg-purple-bright" style={{ width: `${(active / most) * 100}%` }} /></span>
        </Link>
      ) : <p className="mt-5 text-body text-mute">{person.role === 'owner' ? 'Runs the agency' : 'Assigns and approves work'}</p>}
      {person.email && <a href={`mailto:${person.email}`} className="mt-4 block truncate text-small text-mute hover:text-ink">{person.email}</a>}
      {menu && <DropMenu label={`More for ${person.name}`} items={menu} width="w-52" className="!absolute right-2.5 top-3" />}
    </li>
  );
};

export const TeamPage = () => {
  const { user, isOwner } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useNotifications();
  const [team, setTeam] = useState(null);
  const [error, setError] = useState('');
  const [group, setGroup] = useState('all');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [invites, setInvites] = useState([]);
  const [renewed, setRenewed] = useState(null); // { name, link } after "New link"

  const loadInvites = async () => {
    if (!isOwner) return;
    try { const res = await inviteService.list(); if (res.success) setInvites(res.invites); } catch { /* the team still shows */ }
  };
  const load = async () => {
    loadInvites();
    try { setTeam(await userService.getTeam()); setError(''); } catch (err) { setError(err.message || 'The team did not load.'); }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const renew = async (inv) => {
    try {
      const res = await inviteService.renew(inv.id);
      setRenewed({ name: res.invite.name, link: inviteLink(res.token) });
      loadInvites();
    } catch (err) { showToast(err.message || 'The new link was not made', 'error'); }
  };
  const cancel = async (inv) => {
    if (!(await confirmDialog({ title: `Cancel ${inv.name}’s invite?`, body: 'Their link stops working. You can invite them again later.', action: 'Cancel invite', cancel: 'Keep it', danger: true }))) return;
    try { const res = await inviteService.cancel(inv.id); showToast(res.message || 'Invite cancelled', 'success'); loadInvites(); } catch (err) { showToast(err.message || 'The invite was not cancelled', 'error'); }
  };

  if (!team) return error ? <Problem message={error} onRetry={load} /> : <Waiting rows={3} />;

  const owners = team.owners || [];
  const managers = team.managers || [];
  const all = [...owners, ...managers, ...(team.employees || [])];
  const most = Math.max(5, ...all.map((m) => m.taskStats?.active || 0));
  const groups = [
    { id: 'all', label: 'Everyone' },
    { id: 'lead', label: 'Leads', match: (m) => m.role !== 'employee' },
    ...['video_editing', 'graphic_design', 'motion_graphics'].map((d) => ({ id: d, label: { video_editing: 'Editors', graphic_design: 'Designers', motion_graphics: 'Motion' }[d], match: (m) => m.role === 'employee' && m.department === d }))
  ].filter((g) => !g.match || all.some(g.match));
  const q = search.trim().toLowerCase();
  const match = groups.find((g) => g.id === group)?.match;
  const shown = all.filter((m) => (!match || match(m)) && (!q || `${m.name} ${m.email || ''} ${jobOf(m)}`.toLowerCase().includes(q)));

  return (
    <div>
      <header className="flex items-center justify-between gap-3">
        <h1 className="page-title">Team</h1>
        {isOwner && <button type="button" onClick={() => setAdding(true)} className="btn-ink"><UserPlus className="w-4 h-4" /> Add member</button>}
      </header>

      {isOwner && invites.length > 0 && (
        <Card title="Waiting to join" className="mt-5">
          <ul className="divide-y divide-line -my-3">
            {invites.map((inv) => {
              const left = daysLeft(inv.expiresAt);
              return (
                <li key={inv.id} className="py-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Avatar name={inv.name} size={36} />
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block truncate text-body font-semibold">{inv.name}</span>
                    <span className="block truncate text-small text-mute">{inv.role === 'manager' ? 'Project Leader' : inv.title || 'Editor or designer'}, {inv.email}</span>
                  </span>
                  <span className={`inline-flex items-center gap-1.5 text-small ${inv.expired ? 'text-warn font-semibold' : 'text-mute'}`}><Clock className="w-3.5 h-3.5" aria-hidden="true" />{inv.expired ? 'Link expired' : `${left} day${left === 1 ? '' : 's'} left`}</span>
                  <button type="button" onClick={() => renew(inv)} className="btn-line btn-sm"><Link2 className="w-4 h-4" /> New link</button>
                  <button type="button" onClick={() => cancel(inv)} aria-label={`Cancel ${inv.name}’s invite`} className="btn-icon"><X className="w-4 h-4" /></button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <div className="mt-4 mb-4 flex flex-wrap items-center gap-3 border-b border-line pb-3">
        <SlideTabs look="pill" label="Show" tabs={groups} value={group} onChange={setGroup} className="max-w-full" />
        <label className="sm:ml-auto relative w-full sm:w-60">
          <span className="sr-only">Search the team</span>
          <Search className="w-4 h-4 text-mute absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search the team" className="field !pl-9 !h-9 !rounded-full" />
        </label>
      </div>

      {shown.length ? (
        <ul className="grid gap-3 sm:gap-4 sm:grid-cols-[repeat(auto-fill,minmax(256px,1fr))]" aria-label="Team">
          {shown.map((m) => (
            <PersonCard key={m.id} person={m} most={most} menu={[
              m.role === 'employee' && { label: 'See their tasks', icon: CircleCheckBig, onClick: () => navigate(`/tasks?search=${encodeURIComponent(m.name)}`) },
              isOwner && m.role !== 'owner' && { label: 'Remove from team', icon: UserMinus, danger: true, onClick: () => setRemoving(m) }
            ]} />
          ))}
        </ul>
      ) : <p className="py-16 text-center text-body text-mute">Nobody matches. <button type="button" onClick={() => { setSearch(''); setGroup('all'); }} className="font-semibold text-purple-deep hover:underline">Show everyone</button></p>}

      {adding && <AddMemberModal managers={managers} owners={owners} allowManagers={user?.accountType !== 'freelancer'} onClose={() => setAdding(false)} onAdded={loadInvites} />}
      {renewed && <Dialog title="New invite link" onClose={() => setRenewed(null)} footer={<button type="button" onClick={() => setRenewed(null)} className="btn-line">Done</button>}><InviteLinkBox name={renewed.name} link={renewed.link} note={`The old link for ${renewed.name} no longer works.`} /></Dialog>}
      {removing && <RemoveMemberModal member={removing} onClose={() => setRemoving(null)} onRemoved={load} />}
    </div>
  );
};

export default TeamPage;
