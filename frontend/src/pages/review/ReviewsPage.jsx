import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatDistanceToNowStrict } from 'date-fns';
import { Plus, Search, Building2, X, FolderKanban } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/common/PageHeader';
import EmptyState from '../../components/common/EmptyState';
import reviewService from '../../services/reviewService';
import clientService from '../../services/clientService';
import { VideoThumb } from '../../components/review/workspaceUi';

const inputClass =
  'w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

// Create or edit a project: a name and, optionally, the client it's for
// (which brings that client's free-revision terms with it).
export const ProjectFormModal = ({ project, clients, onClose, onSaved }) => {
  const [name, setName] = useState(project?.name || '');
  const [clientId, setClientId] = useState(project?.clientId || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError('Give the project a name.'); return; }
    setBusy(true);
    setError('');
    try {
      const data = { name: name.trim(), clientId: clientId || null };
      const res = project ? await reviewService.updateProject(project.id, data) : await reviewService.createProject(data);
      onSaved(res.project);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <form onSubmit={save} className="bg-card rounded-2xl w-full max-w-md shadow-modal" role="dialog" aria-modal="true" aria-labelledby="pf-title">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 id="pf-title" className="font-display text-[19px] font-semibold text-ink">{project ? 'Project settings' : 'New project'}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <label htmlFor="pf-name" className="block eyebrow mb-1.5">Project name</label>
            <input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoFocus maxLength={120} placeholder="e.g. Nike – Autumn 2026" />
          </div>
          <div>
            <label htmlFor="pf-client" className="block eyebrow mb-1.5">Client</label>
            <select id="pf-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className={inputClass}>
              <option value="">No client (internal)</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-mute">The client’s free revisions (set on the Clients page) apply to every video in this project.</p>
          </div>
          {error && <p className="text-[12px] text-signal-600">{error}</p>}
        </div>
        <div className="px-5 py-3 border-t border-line flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-line">Cancel</button>
          <button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : project ? 'Save' : 'Create project'}</button>
        </div>
      </form>
    </div>
  );
};

// Reviews home: every project, newest activity first, like Frame.io's
// project list. Open one to see its folders and videos.
export const ReviewsPage = () => {
  const navigate = useNavigate();
  const { isOwner, isManager } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [clients, setClients] = useState([]);
  const [clientFilter, setClientFilter] = useState('');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const load = () => reviewService.projects()
      .then((res) => { if (alive.current) { setData(res); setError(''); } })
      .catch((err) => { if (alive.current) setError(err.message || 'Could not load reviews.'); });
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 20000);
    return () => { alive.current = false; clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!isOwner && !isManager) return;
    clientService.getClients().then((res) => setClients(res.clients || [])).catch(() => setClients([]));
  }, [isOwner, isManager]);

  const projects = useMemo(() => (data?.projects || []).filter((p) => {
    if (clientFilter === 'none' ? p.clientId : clientFilter && p.clientId !== clientFilter) return false;
    const q = search.trim().toLowerCase();
    return !q || `${p.name} ${p.clientName || ''}`.toLowerCase().includes(q);
  }), [data, clientFilter, search]);

  const usedClients = useMemo(() => {
    const seen = new Map();
    (data?.projects || []).forEach((p) => { if (p.clientId) seen.set(p.clientId, p.clientName); });
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data]);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Client review"
        title="Reviews"
        note="Projects hold folders and videos. Upload cuts, share a video, a folder or a whole project with the client, and collect frame-accurate feedback."
        actions={data?.can?.create ? (
          <button onClick={() => setCreating(true)} className="btn-ink">
            <Plus className="w-4 h-4" /> New project
          </button>
        ) : null}
      />

      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <div className="relative sm:w-72">
          <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search projects…" className={`${inputClass} !pl-8 !py-1.5`} />
        </div>
        {usedClients.length > 0 && (
          <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} className={`${inputClass} sm:w-56 !py-1.5`} aria-label="Filter by client">
            <option value="">Every client</option>
            {usedClients.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            <option value="none">No client</option>
          </select>
        )}
        {data?.uploads === false && (
          <span className="sm:ml-auto text-[11.5px] text-[#8A5A08]">Uploads are off: video storage isn’t set up on this server.</span>
        )}
      </div>

      {error && !data ? (
        <div className="panel p-6 text-center text-[13px] text-signal-700">{error}</div>
      ) : !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => <div key={i} className="panel h-60 animate-pulse" />)}
        </div>
      ) : projects.length === 0 ? (
        <div className="panel p-8">
          <EmptyState
            icon={FolderKanban}
            title={data.projects.length ? 'No project matches' : 'No projects yet'}
            description={data.projects.length
              ? 'Try another search or client.'
              : data.can.create
                ? 'Create a project for a client or a campaign, then add folders and upload videos for review.'
                : 'Your owner or Project Leader hasn’t created a review project yet.'}
            actionLabel={!data.projects.length && data.can.create ? 'New project' : undefined}
            onAction={!data.projects.length && data.can.create ? () => setCreating(true) : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((p) => (
            <Link key={p.id} to={`/reviews/${p.id}`} className="group panel overflow-hidden hover:border-line-strong hover:shadow-sm transition">
              {p.cover ? <VideoThumb asset={p.cover} /> : (
                <div className="aspect-video bg-paper-2 flex items-center justify-center text-faint"><FolderKanban className="w-9 h-9" /></div>
              )}
              <div className="p-3.5">
                <div className="text-[14px] font-medium text-ink truncate group-hover:underline underline-offset-2 decoration-line-strong">{p.name}</div>
                <div className="mt-1 flex items-center gap-3 text-[11.5px] text-mute">
                  <span className="inline-flex items-center gap-1 truncate"><Building2 className="w-3 h-3 shrink-0" />{p.clientName || 'No client'}</span>
                  <span className="ml-auto shrink-0 text-faint">
                    {p.itemCount} video{p.itemCount === 1 ? '' : 's'}
                    {p.lastActivity ? ` · ${formatDistanceToNowStrict(new Date(p.lastActivity), { addSuffix: true })}` : ''}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {creating && (
        <ProjectFormModal
          clients={clients}
          onClose={() => setCreating(false)}
          onSaved={(project) => navigate(`/reviews/${project.id}`)}
        />
      )}
    </div>
  );
};

export default ReviewsPage;
