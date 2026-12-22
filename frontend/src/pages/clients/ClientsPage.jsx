import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Archive, Building2, FolderClosed, LayoutGrid, List, Pencil, Plus, Search, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import clientService from '../../services/clientService';
import { useNotifications } from '../../context/NotificationContext';
import ClientFormModal from '../../components/clients/ClientFormModal';
import { ClientMark, MonthStrip, TeamAvatars, retainerState } from '../../components/clients/clientUtils';
import { COVER_GRID, CoverCard, CoverSkeleton, MediaPage, NewCard, ToolMenu } from '../../components/media/cards';
import { useClientCovers } from '../../components/clients/clientCovers';
import { Problem, Tag } from '../../components/common/kit';
import SlideTabs from '../../components/ui/tabs';
import { DropMenu } from '../../components/ui/menu';

const SHOW = { current: 'Current', active: 'Active', paused: 'Paused', archived: 'Archived', all: 'Everyone' };
const SORTS = { behind: 'Most behind', name: 'Name', due: 'Next due' };
const VIEW_KEY = 'velnox_clients_view';
const openWork = (s) => (s.active ? `${s.active} open${s.overdue ? `, ${s.overdue} late` : ''}` : 'No open work');
const gap = (c) => { const r = retainerState(c.month); return r?.tone === 'behind' ? r.expected - r.delivered : 0; };

// How a client's month is going, in the space under their cover.
const MonthNote = ({ client }) => {
  const r = retainerState(client.month);
  if (client.status === 'paused') return 'Paused';
  if (client.status === 'archived') return 'Archived';
  if (!r) return client.industry || 'No monthly target';
  return (
    <span className="flex items-center gap-2">
      <span className="max-sm:hidden w-10 h-1.5 rounded-full bg-ink/15 overflow-hidden shrink-0" aria-hidden="true"><span className="block h-full rounded-full bg-purple-bright" style={{ width: `${Math.min(100, (r.delivered / r.target) * 100)}%` }} /></span>
      <span className="truncate"><span className="num">{r.delivered} of {r.target}</span><span className="sr-only"> delivered</span>{r.tone === 'behind' && <span className="text-bad font-semibold">, {r.expected - r.delivered} behind</span>}</span>
    </span>
  );
};

export const ClientsPage = () => {
  const navigate = useNavigate();
  const { showToast } = useNotifications();
  const [clients, setClients] = useState(null);
  const [error, setError] = useState('');
  const coverOf = useClientCovers();
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('current');
  const [sort, setSort] = useState('behind');
  const [form, setForm] = useState(null); // 'new' | a client
  const [view, setViewState] = useState(() => { try { return localStorage.getItem(VIEW_KEY) || 'grid'; } catch { return 'grid'; } });
  const setView = (v) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private window */ } };

  const load = async () => {
    try { setClients((await clientService.getClients()).clients || []); setError(''); } catch (err) { setError(err.message || 'Clients did not load.'); }
  };
  useEffect(() => { load(); }, []);

  const setStatus = async (c, status, undo = true) => {
    try {
      await clientService.updateClient(c.id, { status });
      showToast(status === 'archived' ? `${c.name} archived` : `${c.name} is back`, 'success', undo ? { label: 'Undo', onClick: () => setStatus(c, c.status, false) } : null);
      load();
    } catch (err) { showToast(err.message, 'error'); }
  };
  const menuFor = (c) => [
    { label: 'Open files', icon: FolderClosed, onClick: () => navigate(`/files?client=${c.id}`) },
    { label: 'Edit', icon: Pencil, onClick: () => setForm(c) },
    'line',
    c.status === 'archived' ? { label: 'Bring back', icon: Undo2, onClick: () => setStatus(c, 'active') } : { label: 'Archive', icon: Archive, onClick: () => setStatus(c, 'archived') }
  ];

  const q = search.trim().toLowerCase();
  const shown = (clients || [])
    .filter((c) => (show === 'all' || (show === 'current' ? c.status !== 'archived' : c.status === show)) && (!q || `${c.name} ${c.industry || ''}`.toLowerCase().includes(q)))
    .sort((a, b) => (sort === 'behind' && gap(b) - gap(a)) || (sort === 'due' && new Date(a.stats.nextDeadline || 8.64e15) - new Date(b.stats.nextDeadline || 8.64e15)) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const any = clients?.length > 0;

  return (
    <MediaPage
      title="Clients"
      actions={any && <button type="button" onClick={() => setForm('new')} className="btn-ink"><Plus className="w-4 h-4" /> Add client</button>}
      tools={any && (
        <>
          <SlideTabs look="pill" label="View" value={view} onChange={setView} className="shrink-0" tabs={[{ id: 'grid', name: 'Covers', icon: LayoutGrid }, { id: 'list', name: 'List', icon: List }]} />
          <ToolMenu icon={Building2} lead="Showing" options={SHOW} value={show} onChange={setShow} />
          <ToolMenu lead="Sorted by" options={SORTS} value={sort} onChange={setSort} />
          <label className="ml-auto relative w-full max-w-60">
            <span className="sr-only">Search clients</span>
            <Search className="w-4 h-4 text-mute absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search clients" className="field !pl-9 !h-9 !rounded-full" />
          </label>
        </>
      )}
    >
      {error && !clients && <Problem message={error} onRetry={load} />}
      {!clients && !error && <ul className={COVER_GRID} aria-label="Loading"><CoverSkeleton /></ul>}
      {clients && !any && (
        <div className="py-20 text-center max-w-md mx-auto">
          <Building2 className="w-9 h-9 mx-auto text-purple-deep" strokeWidth={1.5} aria-hidden="true" />
          <p className="mt-4 text-section font-semibold">No clients yet</p>
          <p className="mt-1 text-body text-mute">Add a brand you work for. Its tasks, files, monthly target and billing stay together on one page.</p>
          <button type="button" onClick={() => setForm('new')} className="btn-ink mt-5"><Plus className="w-4 h-4" /> Add client</button>
        </div>
      )}
      {any && !shown.length && <p className="py-20 text-center text-body text-mute">No client matches. <button type="button" onClick={() => { setSearch(''); setShow('all'); }} className="font-semibold text-purple-deep hover:underline">Show all</button></p>}
      {shown.length > 0 && view === 'grid' && (
        <ul className={COVER_GRID} aria-label="Clients">
          {shown.map((c) => <CoverCard key={c.id} to={`/clients/${c.id}`} name={c.name} sub={openWork(c.stats)} foot={<MonthNote client={c} />} image={coverOf(c.id)} menu={menuFor(c)} />)}
          {!q && show === 'current' && <NewCard label="Add client" onClick={() => setForm('new')} />}
        </ul>
      )}
      {shown.length > 0 && view === 'list' && (
        <ul aria-label="Clients" className="-mx-3">
          {shown.map((c) => (
            <li key={c.id} className={cn('relative flex items-center gap-1 pr-2 rounded-xl hover:bg-mist transition-colors', c.status === 'archived' && 'opacity-70')}>
              <Link to={`/clients/${c.id}`} className="flex-1 min-w-0 flex items-center gap-4 px-3 py-3 rounded-xl">
                <ClientMark client={c} size={44} image={coverOf(c.id)} />
                <span className="min-w-0 flex-1 @3xl:flex-none @3xl:w-56">
                  <span className="block truncate text-read font-semibold text-ink">{c.name}</span>
                  <span className="block truncate text-small text-mute">{openWork(c.stats)}{c.stats.inReview > 0 && `, ${c.stats.inReview} to approve`}</span>
                </span>
                <span className="hidden @3xl:block flex-1 min-w-0">{c.status !== 'active' ? <Tag>{c.status === 'paused' ? 'Paused' : 'Archived'}</Tag> : c.month?.target > 0 ? <MonthStrip month={c.month} /> : <span className="text-body text-mute">No monthly target</span>}</span>
                <span className="hidden @4xl:flex w-36 justify-end"><TeamAvatars team={c.team} max={4} size={28} /></span>
                <span className="hidden sm:block num w-24 text-right text-body text-mute">{c.stats.nextDeadline ? `Due ${format(new Date(c.stats.nextDeadline), 'd MMM')}` : ''}</span>
              </Link>
              <DropMenu label={`More for ${c.name}`} items={menuFor(c)} width="w-44" />
            </li>
          ))}
        </ul>
      )}
      {form && <ClientFormModal client={form === 'new' ? null : form} onClose={() => setForm(null)} onSaved={load} />}
    </MediaPage>
  );
};

export default ClientsPage;
