import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, CalendarClock } from 'lucide-react';
import { format } from 'date-fns';
import clientService from '../../services/clientService';
import EmptyState from '../../components/common/EmptyState';
import ClientFormModal from '../../components/clients/ClientFormModal';
import { ClientStatusBadge, SocialIcons, TeamAvatars, RetainerStrip, retainerState } from '../../components/clients/clientUtils';
import PageHeader from '../../components/common/PageHeader';

export const ClientsPage = () => {
  const navigate = useNavigate();
  const [clients, setClients] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('current'); // current = active + paused
  const [showAdd, setShowAdd] = useState(false);

  const loadClients = async () => {
    try {
      const res = await clientService.getClients();
      setClients(res.clients || []);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message || 'Could not load clients.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { loadClients(); }, []);

  const visible = clients.filter((c) => {
    if (statusFilter === 'current' && c.status === 'archived') return false;
    if (statusFilter !== 'current' && statusFilter !== 'all' && c.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    return !q || c.name.toLowerCase().includes(q) || (c.industry || '').toLowerCase().includes(q);
  });

  const current = clients.filter((c) => c.status !== 'archived');
  const totals = current.reduce(
    (acc, c) => ({ active: acc.active + c.stats.active, review: acc.review + c.stats.inReview, overdue: acc.overdue + c.stats.overdue }),
    { active: 0, review: 0, overdue: 0 }
  );

  const behind = current.filter((c) => retainerState(c.month)?.tone === 'behind').length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Clients"
        title="Who you make work for"
        note="Each brand, what you owe them this month, and who is on it."
        actions={
          <button onClick={() => setShowAdd(true)} className="btn-ink">
            <Plus className="w-3.5 h-3.5" /> Add client
          </button>
        }
      />

      <div className="panel overflow-hidden grid grid-cols-2 sm:flex">
        {[
          ['Current clients', current.length, 'text-ink'],
          ['Open tasks', totals.active, 'text-ink'],
          ['Awaiting review', totals.review, 'text-[#8A5A08]'],
          ['Overdue', totals.overdue, totals.overdue ? 'text-signal-600' : 'text-mute'],
          ['Behind on retainer', behind, behind ? 'text-signal-600' : 'text-mute']
        ].map(([label, value, tone]) => (
          <div key={label} className="sm:flex-1 px-4 py-3 border-line border-b sm:border-b-0 even:border-l sm:even:border-l-0 sm:border-r sm:last:border-r-0 last:odd:col-span-2 last:border-b-0">
            <div className="eyebrow">{label}</div>
            <div className={`font-display text-[28px] leading-none mt-2 font-semibold num ${tone}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or industry…"
            aria-label="Search clients"
            className="w-full text-[12.5px] pl-8 pr-3 py-[7px] bg-card border border-line rounded-lg focus:outline-none focus:border-ink/50 text-ink placeholder:text-faint"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter clients by status"
          className="text-[12.5px] py-[7px] px-2.5 bg-card border border-line rounded-lg focus:outline-none focus:border-ink/50 text-ink"
        >
          <option value="current">Active &amp; paused</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="archived">Archived</option>
          <option value="all">All clients</option>
        </select>
      </div>

      {isLoading ? (
        <div className="eyebrow p-6 text-center">Loading clients</div>
      ) : loadError ? (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded">{loadError}</div>
      ) : visible.length === 0 ? (
        <div className="panel p-8 text-center">
          <EmptyState
            title={clients.length ? 'No clients match' : 'No clients yet'}
            description={clients.length ? 'Try another search or status.' : 'Add the brands you work for to track their work in one place.'}
            actionLabel={clients.length ? undefined : 'Add Client'}
            onAction={clients.length ? undefined : () => setShowAdd(true)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map((c) => (
            <div
              key={c.id}
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/clients/${c.id}`)}
              onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/clients/${c.id}`); }}
              className="group panel p-5 hover:border-ink/40 transition cursor-pointer flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display text-[19px] font-semibold text-ink truncate leading-tight group-hover:underline underline-offset-4 decoration-line-strong">{c.name}</div>
                  <div className="text-[12px] text-mute truncate mt-0.5">{c.industry || 'No industry set'}</div>
                </div>
                <ClientStatusBadge status={c.status} />
              </div>

              {c.month?.target > 0 ? (
                <RetainerStrip month={c.month} />
              ) : (
                <div className="text-[12px] text-mute border border-dashed border-line-strong rounded-lg px-3 py-2">
                  No monthly retainer set. <span className="text-ink underline underline-offset-2">Add one</span> to track what you owe.
                </div>
              )}

              <dl className="grid grid-cols-4 gap-2 text-[11px]">
                {[
                  ['Open', c.stats.active, 'text-ink'],
                  ['Review', c.stats.inReview, 'text-[#8A5A08]'],
                  ['Done', c.stats.finished, 'text-[#22663E]'],
                  ['Late', c.stats.overdue, c.stats.overdue ? 'text-signal-600' : 'text-faint']
                ].map(([label, v, tone]) => (
                  <div key={label}>
                    <dt className="eyebrow !text-[9.5px]">{label}</dt>
                    <dd className={`num text-[16px] font-semibold mt-0.5 ${tone}`}>{v}</dd>
                  </div>
                ))}
              </dl>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-line mt-auto">
                <TeamAvatars team={c.team} />
                <div className="flex items-center gap-2">
                  {c.stats.nextDeadline && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-mute" title="Next deadline">
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span className="num">{format(new Date(c.stats.nextDeadline), 'd MMM')}</span>
                    </span>
                  )}
                  <SocialIcons socials={c.socials} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAdd && <ClientFormModal onClose={() => setShowAdd(false)} onSaved={loadClients} />}
    </div>
  );
};

export default ClientsPage;
