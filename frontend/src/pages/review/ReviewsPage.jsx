import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNowStrict } from 'date-fns';
import { Building2, Clapperboard, Plus, Search, Settings, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { Dialog, confirmDialog } from '../../components/ui/dialog';
import { Field, Problem } from '../../components/common/kit';
import { COVER_GRID, CoverCard, CoverSkeleton, MediaPage, NewCard, ToolMenu } from '../../components/media/cards';
import { VideoThumb } from '../../components/review/workspaceUi';
import reviewService from '../../services/reviewService';
import clientService from '../../services/clientService';

// Create or edit a project: a name and, optionally, the client it's for
// (which brings that client's free-revision terms with it).
export const ProjectFormModal = ({ project, clients, onClose, onSaved }) => {
  const [name, setName] = useState(project?.name || '');
  const [clientId, setClientId] = useState(project?.clientId || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
    <Dialog title={project ? 'Project settings' : 'New project'} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Field id="pf-name" label="Name"><input id="pf-name" data-autofocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Diwali campaign" className="field" /></Field>
        <Field id="pf-client" label="Client" optional hint="The client’s free revisions apply to every video in the project.">
          <select id="pf-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className="field">
            <option value="">No client</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {error && <p role="alert" className="text-body text-bad">{error}</p>}
        <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : project ? 'Save' : 'Create project'}</button></div>
      </form>
    </Dialog>
  );
};

const SORTS = { recent: 'Last change', name: 'Name' };

// Reviews home: every project, newest activity first.
export const ReviewsPage = () => {
  const navigate = useNavigate();
  const { isOwner, isManager } = useAuth();
  const { showToast } = useNotifications();
  const lead = isOwner || isManager;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [clients, setClients] = useState([]);
  const [client, setClient] = useState('');
  const [sort, setSort] = useState('recent');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(null); // 'new' | a project
  const alive = useRef(true);

  const load = () => reviewService.projects()
    .then((res) => { if (alive.current) { setData(res); setError(''); } })
    .catch((err) => { if (alive.current) setError(err.message || 'Reviews did not load.'); });
  useEffect(() => {
    alive.current = true;
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 20000);
    return () => { alive.current = false; clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (lead) clientService.getClients().then((res) => setClients(res.clients || [])).catch(() => setClients([]));
  }, [lead]);

  const projects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.projects || [])
      .filter((p) => (client === 'none' ? !p.clientId : !client || p.clientId === client) && (!q || `${p.name} ${p.clientName || ''}`.toLowerCase().includes(q)))
      .sort(sort === 'name' ? (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) : (a, b) => new Date(b.lastActivity || 0) - new Date(a.lastActivity || 0));
  }, [data, client, search, sort]);

  const filter = useMemo(() => {
    const seen = Object.fromEntries((data?.projects || []).filter((p) => p.clientId).map((p) => [p.clientId, p.clientName]).sort((a, b) => a[1].localeCompare(b[1])));
    return { '': 'All clients', ...seen, none: 'No client' };
  }, [data]);

  const remove = async (p) => {
    if (!(await confirmDialog({ title: `Delete ${p.name}?`, body: `Every folder and all ${p.itemCount} video${p.itemCount === 1 ? '' : 's'} in it go, with their comments. You can bring it back for 7 days.`, action: 'Delete project', danger: true }))) return;
    try { await reviewService.deleteProject(p.id); showToast(`${p.name} deleted`, 'success'); load(); } catch (err) { showToast(err.message, 'error'); }
  };

  const canCreate = data?.can?.create;
  const any = data?.projects.length > 0;
  return (
    <MediaPage
      title="Reviews"
      actions={canCreate && any && <button type="button" onClick={() => setForm('new')} className="btn-ink"><Plus className="w-4 h-4" /> New project</button>}
      tools={any && (
        <>
          {Object.keys(filter).length > 2 && <ToolMenu icon={Building2} lead="Client" options={filter} value={client} onChange={setClient} />}
          <ToolMenu lead="Sorted by" options={SORTS} value={sort} onChange={setSort} />
          <label className="ml-auto relative w-full max-w-60">
            <span className="sr-only">Search projects</span>
            <Search className="w-4 h-4 text-mute absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search projects" className="field !pl-9 !h-9 !rounded-full" />
          </label>
        </>
      )}
    >
      {data?.uploads === false && <p className="mb-4 rounded-xl border border-line-strong px-4 py-3 text-body text-mute">Uploads are off, because video storage isn’t set up on this server yet.</p>}
      {error && !data && <Problem message={error} onRetry={load} />}
      {!data && !error && <ul className={COVER_GRID} aria-label="Loading"><CoverSkeleton /></ul>}
      {data && !any && (
        <div className="py-20 text-center max-w-md mx-auto">
          <Clapperboard className="w-9 h-9 mx-auto text-purple-deep" strokeWidth={1.5} aria-hidden="true" />
          <p className="mt-4 text-section font-semibold">No projects yet</p>
          <p className="mt-1 text-body text-mute">{canCreate ? 'A project holds the cuts for one client or campaign. Upload a video, share one link, and get comments on the exact frame.' : 'When your Project Leader makes a project, its videos show up here.'}</p>
          {canCreate && <button type="button" onClick={() => setForm('new')} className="btn-ink mt-5"><Plus className="w-4 h-4" /> New project</button>}
        </div>
      )}
      {any && !projects.length && <p className="py-20 text-center text-body text-mute">No project matches. <button type="button" onClick={() => { setSearch(''); setClient(''); }} className="font-semibold text-purple-deep hover:underline">Show all</button></p>}
      {projects.length > 0 && (
        <ul className={COVER_GRID} aria-label="Projects">
          {projects.map((p) => (
            <CoverCard key={p.id} to={`/reviews/${p.id}`} name={p.name} sub={p.clientName || undefined}
              foot={`${p.itemCount} video${p.itemCount === 1 ? '' : 's'}${p.lastActivity ? `, ${formatDistanceToNowStrict(new Date(p.lastActivity), { addSuffix: true })}` : ''}`}
              image={p.cover && <VideoThumb asset={p.cover} bare className="!absolute inset-0" />}
              menu={lead ? [
                { label: 'Project settings', icon: Settings, onClick: () => setForm(p) },
                isOwner && { label: 'Delete project', icon: Trash2, danger: true, onClick: () => remove(p) }
              ] : null} />
          ))}
          {canCreate && !search && !client && <NewCard label="New project" onClick={() => setForm('new')} />}
        </ul>
      )}
      {form && (
        <ProjectFormModal project={form === 'new' ? undefined : form} clients={clients} onClose={() => setForm(null)}
          onSaved={(project) => { if (form === 'new') navigate(`/reviews/${project.id}`); else { setForm(null); showToast('Project saved', 'success'); load(); } }} />
      )}
    </MediaPage>
  );
};

export default ReviewsPage;
