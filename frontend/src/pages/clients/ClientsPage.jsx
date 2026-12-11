import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Building2, Search, CalendarClock } from 'lucide-react';
import { format } from 'date-fns';
import clientService from '../../services/clientService';
import EmptyState from '../../components/common/EmptyState';
import ClientFormModal from '../../components/clients/ClientFormModal';
import { ClientStatusBadge, SocialIcons, TeamAvatars } from '../../components/clients/clientUtils';

const Stat = ({ label, value, tone = 'text-[#111111]' }) => (
  <div>
    <div className={`text-sm font-bold ${tone}`}>{value}</div>
    <div className="text-[10px] text-[#6B7280] uppercase tracking-wide">{label}</div>
  </div>
);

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

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E5E7EB] pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#111111]">Clients</h1>
          <p className="text-xs text-[#6B7280] mt-0.5">Every brand you work for, what's in progress and who's on it.</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Client
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          ['Current Clients', current.length, 'text-brand-dark'],
          ['Active Tasks', totals.active, 'text-[#111111]'],
          ['Awaiting Review', totals.review, 'text-[#D97706]'],
          ['Overdue', totals.overdue, totals.overdue ? 'text-[#DC2626]' : 'text-[#6B7280]']
        ].map(([label, value, tone]) => (
          <div key={label} className="bg-white p-3 rounded-md border border-[#E5E7EB]">
            <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-0.5">{label}</div>
            <div className={`text-2xl font-bold ${tone}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="bg-white p-3 rounded-md border border-[#E5E7EB] flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients by name or industry..."
            className="w-full text-xs pl-8 pr-3 py-1.5 bg-[#F7F7F8] border border-[#E5E7EB] rounded focus:outline-none focus:border-brand-dark focus:bg-white text-[#111111]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter clients by status"
          className="text-xs py-1.5 px-2.5 bg-white border border-[#E5E7EB] rounded focus:outline-none focus:border-brand-dark text-[#111111]"
        >
          <option value="current">Active &amp; paused</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="archived">Archived</option>
          <option value="all">All clients</option>
        </select>
      </div>

      {isLoading ? (
        <div className="text-xs text-[#6B7280] p-6 text-center">Loading clients...</div>
      ) : loadError ? (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded">{loadError}</div>
      ) : visible.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-md p-8 text-center">
          <EmptyState
            title={clients.length ? 'No clients match' : 'No clients yet'}
            description={clients.length ? 'Try another search or status.' : 'Add the brands you work for to track their work in one place.'}
            actionLabel={clients.length ? undefined : 'Add Client'}
            onAction={clients.length ? undefined : () => setShowAdd(true)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {visible.map((c) => {
            const pct = c.stats.total ? Math.round((c.stats.finished / c.stats.total) * 100) : 0;
            return (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/clients/${c.id}`)}
                onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/clients/${c.id}`); }}
                className="bg-white rounded-md border border-[#E5E7EB] p-4 hover:border-brand-dark hover:shadow-sm transition cursor-pointer flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-md bg-[#F3E8FF] text-brand-dark flex items-center justify-center font-bold text-sm flex-shrink-0">
                      {c.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#111111] truncate">{c.name}</div>
                      <div className="text-[11px] text-[#6B7280] truncate">{c.industry || 'No industry set'}</div>
                    </div>
                  </div>
                  <ClientStatusBadge status={c.status} />
                </div>

                <div className="grid grid-cols-4 gap-2 text-center bg-[#F9FAFB] rounded p-2">
                  <Stat label="Active" value={c.stats.active} />
                  <Stat label="Review" value={c.stats.inReview} tone="text-[#D97706]" />
                  <Stat label="Done" value={c.stats.finished} tone="text-[#059669]" />
                  <Stat label="Overdue" value={c.stats.overdue} tone={c.stats.overdue ? 'text-[#DC2626]' : 'text-[#9CA3AF]'} />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] text-[#6B7280] mb-1">
                    <span>{c.stats.total} task{c.stats.total === 1 ? '' : 's'} in total</span>
                    <span>{pct}% delivered</span>
                  </div>
                  <div className="h-1.5 rounded bg-[#F3F4F6] overflow-hidden">
                    <div className="h-full bg-brand-dark" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#F3F4F6]">
                  <TeamAvatars team={c.team} />
                  <SocialIcons socials={c.socials} />
                </div>
                {c.stats.nextDeadline && (
                  <div className="flex items-center gap-1 text-[11px] text-[#6B7280] -mt-1">
                    <CalendarClock className="w-3.5 h-3.5" />
                    Next due {format(new Date(c.stats.nextDeadline), 'dd MMM yyyy')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showAdd && <ClientFormModal onClose={() => setShowAdd(false)} onSaved={loadClients} />}
    </div>
  );
};

export default ClientsPage;
