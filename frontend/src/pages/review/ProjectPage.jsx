import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatDistanceToNowStrict } from 'date-fns';
import {
  Check, ChevronRight, CircleDot, Copy, FolderClosed, FolderInput, FolderPlus, Link2, Lock, MessageSquare, Pencil, Plus,
  Search, Settings, Share2, Trash2, UploadCloud
} from 'lucide-react';
import { cn } from '@/lib/utils';
import clientService from '../../services/clientService';
import reviewService from '../../services/reviewService';
import { useNotifications } from '../../context/NotificationContext';
import { ProjectFormModal } from './ReviewsPage';
import ShareLinksModal, { reviewUrl } from '../../components/review/ShareLinksModal';
import UploadDraftModal from '../../components/review/UploadDraftModal';
import usePolling from '../../components/review/usePolling';
import useLive from '../../components/review/useLive';
import { LABELS, VideoThumb, revisionText } from '../../components/review/workspaceUi';
import { shortTime } from '../../components/review/reviewUtils';
import { Dialog, confirmDialog } from '../../components/ui/dialog';
import { DropMenu } from '../../components/ui/menu';
import { Problem } from '../../components/common/kit';
import FolderTree from '../../components/files/FolderTree';
import { CARD_GRID, FolderCard, GroupHead, MediaPage, ToolMenu } from '../../components/media/cards';

const ITEM_DRAG = 'application/x-velnox-item';
const types = (e) => [...(e.dataTransfer?.types || [])];
const hasFiles = (e) => types(e).includes('Files');
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Small window for a name (new folder, rename).
export const NameModal = ({ title, initial = '', action, onClose, onSave }) => {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!value.trim()) { setError('Enter a name.'); return; }
    setBusy(true);
    try { await onSave(value.trim()); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Dialog title={title} onClose={onClose} width="max-w-sm">
      <form onSubmit={submit}>
        <input data-autofocus value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} className="field" maxLength={120} aria-label="Name" />
        {error && <p role="alert" className="mt-2 text-body text-bad">{error}</p>}
        <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : action}</button></div>
      </form>
    </Dialog>
  );
};

// Folder tree as an indented list, for "Move to…".
export const folderOptions = (allFolders, exclude = null) => {
  const children = new Map();
  allFolders.forEach((f) => {
    const k = f.parentId || '';
    if (!children.has(k)) children.set(k, []);
    children.get(k).push(f);
  });
  const out = [];
  const walk = (parentId, depth) => {
    (children.get(parentId || '') || []).sort((a, b) => a.name.localeCompare(b.name)).forEach((f) => {
      if (f.id === exclude) return; // a folder can't move into itself or below
      out.push({ id: f.id, name: f.name, depth });
      walk(f.id, depth + 1);
    });
  };
  walk(null, 0);
  return out;
};

export const MoveModal = ({ title, allFolders, current, exclude, onClose, onMove }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = [{ id: '', name: 'Top of the project', depth: 0 }, ...folderOptions(allFolders, exclude).map((o) => ({ ...o, depth: o.depth + 1 }))];
  const go = async (id) => {
    setBusy(true);
    try { await onMove(id || null); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <ul className="-mx-2 max-h-[50vh] overflow-y-auto">
        {options.map((o) => {
          const here = o.id === (current || '');
          return (
            <li key={o.id || 'root'}>
              <button type="button" disabled={busy || here} onClick={() => go(o.id)} style={{ paddingLeft: 8 + o.depth * 18 }}
                className="w-full min-h-11 pr-3 flex items-center gap-2.5 rounded-lg text-left text-body hover:bg-mist disabled:hover:bg-transparent">
                <FolderClosed className="w-4 h-4 text-mute shrink-0" aria-hidden="true" /><span className={cn('min-w-0 flex-1 truncate', here && 'text-mute')}>{o.name}</span>{here && <span className="text-small text-mute">Here now</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-2 text-body text-bad">{error}</p>}
    </Dialog>
  );
};

const SORTS = { recent: 'Last change', name: 'Name' };
const sorters = {
  recent: (a, b) => new Date(b.lastActivity) - new Date(a.lastActivity),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
};
const STATUSES = { '': 'Any', ...Object.fromEntries(Object.entries(LABELS).map(([k, v]) => [k, v.label])) };

// The first videos inside each folder, for the pictures on folder cards.
// Asked for once per folder, and again only when its video count changes.
const usePreviews = (projectId, folders) => {
  const [seen, setSeen] = useState({});
  const asked = useRef(new Set());
  useEffect(() => {
    (folders || []).filter((f) => f.itemCount).slice(0, 12).forEach((f) => {
      const key = `${f.id}:${f.itemCount}`;
      if (asked.current.has(key)) return;
      asked.current.add(key);
      reviewService.browse(projectId, f.id).then((r) => setSeen((s) => ({ ...s, [f.id]: r.items.slice(0, 3).map((i) => i.latest).filter(Boolean) }))).catch(() => {});
    });
  }, [projectId, folders]);
  return seen;
};

// One project, or one folder inside it: folders, then videos.
export const ProjectPage = () => {
  const { projectId, folderId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useNotifications();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // { type, ... }
  const [uploading, setUploading] = useState(null); // { target, files, where, nextVersion }
  const [dragOver, setDragOver] = useState(null); // 'page' | 'root' | folderId | itemId
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('recent');
  const [search, setSearch] = useState('');
  const [shut, setShut] = useState({});
  const [clients, setClients] = useState([]);
  const dragDepth = useRef(0);

  const load = useCallback(async () => {
    try {
      setData(await reviewService.browse(projectId, folderId));
      setError('');
    } catch (err) {
      setError(err.message || 'This project did not open.');
    }
  }, [projectId, folderId]);
  // Moving between folders keeps the page in place; a new project starts empty.
  useEffect(() => { setData((d) => (d?.project.id === projectId ? d : null)); load(); }, [load, projectId]);
  const live = useLive(() => reviewService.live({ project: projectId }), load, !!data, projectId);
  usePolling(load, live ? 30000 : 10000, !!data && !uploading && !dialog);
  const previews = usePreviews(projectId, data?.folders);

  const items = useMemo(() => (data?.items || [])
    .filter((i) => (!status || i.label === status) && (!search.trim() || i.name.toLowerCase().includes(search.trim().toLowerCase())))
    .sort(sorters[sort]), [data, status, search, sort]);

  if (error && !data) {
    return <div className="p-6 max-w-lg mx-auto w-full"><Problem message={error} onRetry={load} /><Link to="/reviews" className="btn-line mt-4">Back to Reviews</Link></div>;
  }
  if (!data) return <MediaPage title={<span className="block w-52 h-7 rounded-lg bg-ink-3 animate-pulse" aria-label="Opening project" />}><ul className={CARD_GRID}>{[0, 1, 2, 3].map((i) => <li key={i} className="aspect-[4/5] rounded-xl bg-ink-3 animate-pulse" />)}</ul></MediaPage>;

  const { project, folder, path, can, links, revisionTerms } = data;
  const here = folder ? folder.name : project.name;
  const target = { projectId: project.id, folderId: folder?.id || null };
  const folderUrl = (id) => (id ? `/reviews/${project.id}/f/${id}` : `/reviews/${project.id}`);
  const run = async (fn, ok, action) => {
    try { await fn(); if (ok) showToast(ok, 'success', action); setDialog(null); load(); } catch (err) { showToast(err.message, 'error'); throw err; }
  };
  const quiet = (p) => p.catch(() => {});

  const openUpload = (files = []) => {
    if (!can.upload) { showToast('Uploads are off: video storage isn’t set up on this server.', 'error'); return; }
    setUploading({ target, files, where: here });
  };
  const openVersionUpload = (item, files = []) => {
    if (can.upload) setUploading({ target: { itemId: item.id }, files, where: item.name, nextVersion: item.versions + 1 });
  };

  // Files dropped anywhere on the page are new videos here.
  const pageDrag = {
    onDragEnter: (e) => { if (!hasFiles(e)) return; dragDepth.current += 1; setDragOver((d) => d || 'page'); },
    onDragLeave: (e) => { if (!hasFiles(e)) return; dragDepth.current -= 1; if (dragDepth.current <= 0) { dragDepth.current = 0; setDragOver(null); } },
    onDragOver: (e) => { if (hasFiles(e)) e.preventDefault(); },
    onDrop: (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDragOver(null);
      openUpload(e.dataTransfer.files);
    }
  };

  const moveItem = (item, to) => {
    const name = to ? data.allFolders.find((f) => f.id === to)?.name : project.name;
    const from = item.folderId || null;
    if (from === (to || null)) return Promise.resolve();
    return run(() => reviewService.updateItem(item.id, { folderId: to }), `${item.name} moved to ${name}`, {
      label: 'Undo', onClick: () => quiet(run(() => reviewService.updateItem(item.id, { folderId: from })))
    });
  };
  // A video dragged onto a folder, on its card or in the tree.
  const dropProps = (id) => ({
    onDragOver: (e) => { if (types(e).includes(ITEM_DRAG)) { e.preventDefault(); setDragOver(id || 'root'); } },
    onDragLeave: () => setDragOver((d) => (d === (id || 'root') ? null : d)),
    onDrop: (e) => {
      const item = data.items.find((i) => i.id === e.dataTransfer.getData(ITEM_DRAG));
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      setDragOver(null);
      quiet(moveItem(item, id || null));
    }
  });

  const deleteFolder = async (f) => {
    if (!(await confirmDialog({ title: `Delete ${f.name}?`, body: 'Every folder and video inside it goes, with its comments. The owner can bring it back for 7 days.', action: 'Delete folder', danger: true }))) return;
    quiet(run(() => reviewService.deleteFolder(f.id), `${f.name} deleted`).then(() => { if (folder?.id === f.id) navigate(folderUrl(path.length > 1 ? path[path.length - 2].id : null)); }));
  };
  const deleteItem = async (it) => {
    if (await confirmDialog({ title: `Delete ${it.name}?`, body: `${it.versions === 1 ? 'The video' : `All ${it.versions} versions`} and every comment on it go. The owner can bring it back for 7 days.`, action: 'Delete video', danger: true })) quiet(run(() => reviewService.deleteItem(it.id), `${it.name} deleted`));
  };
  const deleteProject = async () => {
    if (!(await confirmDialog({ title: `Delete ${project.name}?`, body: 'Every folder and video in the project goes, with its comments. You can bring it back for 7 days.', action: 'Delete project', danger: true }))) return;
    reviewService.deleteProject(project.id).then(() => { showToast(`${project.name} deleted`, 'success'); navigate('/reviews'); }).catch((err) => showToast(err.message, 'error'));
  };
  const openSettings = async () => {
    if (!clients.length) {
      try { setClients((await clientService.getClients()).clients || []); } catch { /* keep empty */ }
    }
    setDialog({ type: 'project' });
  };
  const copyLink = async (l) => {
    try { await navigator.clipboard.writeText(reviewUrl(l.token)); showToast('Link copied', 'success'); } catch { setDialog({ type: 'share' }); }
  };
  const openShare = () => setDialog({ type: 'share' });
  const crumbs = [{ id: null, name: project.name }, ...path].slice(0, -1);
  const terms = revisionTerms.free === null ? null : `${count(revisionTerms.free, 'free revision')} per video${revisionTerms.fee ? `, then ${revisionTerms.fee} each` : ''}`;
  const about = [project.clientName && project.clientName !== project.name && project.clientName, terms].filter(Boolean).join('. ');

  return (
    <>
      <MediaPage
        {...pageDrag}
        side={(
          <>
            <FolderTree spaceName={project.name} folders={data.allFolders} path={path} here={folder?.id || null} allLabel="All projects"
              dropTarget={dragOver} dropProps={dropProps} onGo={(id) => navigate(folderUrl(id))} onAll={() => navigate('/reviews')} />
            {can.share && (
              <section aria-label="Share links" className="shrink-0 max-h-[40%] overflow-y-auto border-t border-line px-3 py-3">
                <div className="flex items-center justify-between pl-2"><h2 className="text-body font-semibold">Share links</h2><button type="button" onClick={openShare} aria-label="New share link" className="btn-icon"><Plus className="w-[18px] h-[18px]" /></button></div>
                {!links.length ? <p className="px-2 pb-2 text-small text-mute">No links for this {folder ? 'folder' : 'project'} yet.</p> : (
                  <ul>{links.map((l) => (
                    <li key={l.id}><button type="button" onClick={() => copyLink(l)} title="Copy link" className="group/link w-full flex items-center gap-2.5 min-h-11 px-2 rounded-lg text-left hover:bg-mist">
                      {l.hasPassword ? <Lock className="w-4 h-4 text-mute shrink-0" aria-label="Password" /> : <Link2 className="w-4 h-4 text-mute shrink-0" aria-hidden="true" />}
                      <span className="min-w-0 flex-1"><span className="block truncate text-body">{here}</span><span className="block truncate text-small text-mute">{l.lastOpenedAt ? `Opened ${formatDistanceToNowStrict(new Date(l.lastOpenedAt), { addSuffix: true })}` : 'Not opened yet'}</span></span>
                      <Copy className="w-4 h-4 text-mute opacity-0 group-hover/link:opacity-100 group-focus-visible/link:opacity-100" aria-hidden="true" />
                    </button></li>
                  ))}</ul>
                )}
              </section>
            )}
          </>
        )}
        path={(
          <nav aria-label="Folder path" className="flex items-center flex-wrap text-body -ml-1.5">
            <Link to="/reviews" className="px-1.5 min-h-8 flex items-center rounded text-mute hover:text-ink">Reviews</Link>
            {(folder ? crumbs : []).map((c) => (
              <React.Fragment key={c.id || 'top'}>
                <ChevronRight className="w-3.5 h-3.5 text-faint" aria-hidden="true" />
                <Link to={folderUrl(c.id)} {...dropProps(c.id)} className={cn('px-1.5 min-h-8 flex items-center rounded text-mute hover:text-ink', dragOver === (c.id || 'root') && 'bg-purple text-white')}>{c.name}</Link>
              </React.Fragment>
            ))}
          </nav>
        )}
        title={here}
        actions={(
          <>
            <button type="button" onClick={() => setDialog({ type: 'newFolder' })} className="btn-icon max-sm:hidden" aria-label="New folder" title="New folder"><FolderPlus className="w-[18px] h-[18px]" /></button>
            {can.share && <button type="button" onClick={openShare} className="btn-line max-sm:!w-11 max-sm:!px-0" aria-label="Share"><Share2 className="w-4 h-4" /><span className="max-sm:hidden">Share</span></button>}
            <button type="button" onClick={() => openUpload()} disabled={!can.upload} className="btn-ink"><UploadCloud className="w-4 h-4" /> Upload</button>
            <DropMenu label="More for this project" items={[
              { label: 'New folder', icon: FolderPlus, onClick: () => setDialog({ type: 'newFolder' }) },
              ...(can.manage && folder ? [
                { label: 'Rename folder', icon: Pencil, onClick: () => setDialog({ type: 'renameFolder', folder }) },
                { label: 'Move folder', icon: FolderInput, onClick: () => setDialog({ type: 'moveFolder', folder }) },
                { label: 'Delete folder', icon: Trash2, danger: true, onClick: () => deleteFolder(folder) }
              ] : []),
              (can.manage || can.deleteProject) && 'line',
              can.manage && { label: 'Project settings', icon: Settings, onClick: openSettings },
              can.deleteProject && { label: 'Delete project', icon: Trash2, danger: true, onClick: deleteProject }
            ]} />
          </>
        )}
        tools={data.items.length > 0 && (
          <>
            <ToolMenu icon={CircleDot} lead="Status" options={STATUSES} value={status} onChange={setStatus} />
            <ToolMenu lead="Sorted by" options={SORTS} value={sort} onChange={setSort} />
            {live && <span className="max-md:hidden inline-flex items-center gap-2 px-2 text-body text-mute" title="Changes show up straight away"><span className="w-2 h-2 rounded-full bg-ok" />Live</span>}
            <label className="ml-auto relative w-full max-w-60">
              <span className="sr-only">Search videos</span>
              <Search className="w-4 h-4 text-mute absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search videos" className="field !pl-9 !h-9 !rounded-full" />
            </label>
          </>
        )}
      >
        {about && <p className="-mt-1 mb-3 text-body text-mute">{about}</p>}
        {(!can.upload || data.storage.mode === 'local') && (
          <p className="mb-4 rounded-xl border border-line-strong px-4 py-3 text-body text-mute">
            {can.upload ? 'Test storage: videos uploaded here stay on this computer, so clients can’t play them. Add the R2 keys to backend/.env to share for real.' : 'Uploads are off, because video storage isn’t set up on this server yet.'}
          </p>
        )}

        {data.folders.length > 0 && (
          <section className="mb-6">
            <GroupHead title={count(data.folders.length, 'folder')} open={!shut.folders} onToggle={() => setShut((s) => ({ ...s, folders: !s.folders }))} />
            {!shut.folders && (
              <ul className={cn(CARD_GRID, 'mt-1')} aria-label="Folders">
                {data.folders.map((f) => (
                  <FolderCard key={f.id} to={folderUrl(f.id)} name={f.name} target={dragOver === f.id} {...dropProps(f.id)}
                    count={[count(f.itemCount, 'video'), f.folderCount > 0 && count(f.folderCount, 'folder')].filter(Boolean).join(', ')}
                    previews={(previews[f.id] || []).map((a) => <VideoThumb key={a.id} asset={a} bare />)}
                    menu={can.manage ? [
                      { label: 'Rename', icon: Pencil, onClick: () => setDialog({ type: 'renameFolder', folder: f }) },
                      { label: 'Move', icon: FolderInput, onClick: () => setDialog({ type: 'moveFolder', folder: f }) },
                      { label: 'Delete', icon: Trash2, danger: true, onClick: () => deleteFolder(f) }
                    ] : null} />
                ))}
              </ul>
            )}
          </section>
        )}

        {data.items.length === 0 ? (
          <button type="button" onClick={() => openUpload()} disabled={!can.upload} className="w-full rounded-2xl border border-dashed border-line-strong enabled:hover:border-purple-bright enabled:hover:bg-purple-soft/40 transition-colors px-6 py-16 text-center">
            <UploadCloud className="w-8 h-8 mx-auto text-purple-deep" strokeWidth={1.5} aria-hidden="true" />
            <span className="block mt-3 text-section font-semibold">{data.folders.length ? 'No videos at this level' : 'Add the first cut'}</span>
            <span className="block mt-1 text-body text-mute">Drop videos anywhere on this page, or click to choose.</span>
          </button>
        ) : (
          <section>
            <GroupHead title={count(items.length, 'video')} open={!shut.videos} onToggle={() => setShut((s) => ({ ...s, videos: !s.videos }))} />
            {!shut.videos && !items.length && <p className="py-14 text-center text-body text-mute">No video matches. <button type="button" onClick={() => { setSearch(''); setStatus(''); }} className="font-semibold text-purple-deep hover:underline">Show all</button></p>}
            {!shut.videos && (
              <ul className={cn(CARD_GRID, 'mt-1')} aria-label="Videos">
                {items.map((it) => (
                  <VideoCard key={it.id} it={it} free={revisionTerms.free} over={dragOver === it.id}
                    drag={{
                      draggable: true,
                      onDragStart: (e) => { e.dataTransfer.setData(ITEM_DRAG, it.id); e.dataTransfer.effectAllowed = 'move'; },
                      onDragOver: (e) => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); setDragOver(it.id); } },
                      onDragLeave: () => setDragOver((d) => (d === it.id ? null : d)),
                      onDrop: (e) => {
                        if (!hasFiles(e)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        dragDepth.current = 0;
                        setDragOver(null);
                        openVersionUpload(it, e.dataTransfer.files);
                      }
                    }}
                    menu={[
                      can.upload && { label: 'Upload new version', icon: UploadCloud, onClick: () => openVersionUpload(it) },
                      { label: 'Rename', icon: Pencil, onClick: () => setDialog({ type: 'renameItem', item: it }) },
                      { label: 'Move to folder', icon: FolderInput, onClick: () => setDialog({ type: 'moveItem', item: it }) },
                      { label: 'Delete', icon: Trash2, danger: true, onClick: () => deleteItem(it) }
                    ]} />
                ))}
              </ul>
            )}
          </section>
        )}
        {dragOver === 'page' && (
          <div className="absolute inset-2 lg:left-[260px] z-40 pointer-events-none flex items-center justify-center rounded-2xl bg-purple/25 border-2 border-dashed border-purple-bright">
            <p className="rounded-full bg-purple text-white px-5 h-11 flex items-center text-read font-semibold">Drop to upload to {here}</p>
          </div>
        )}
      </MediaPage>

      {dialog?.type === 'newFolder' && <NameModal title={`New folder in ${here}`} action="Create folder" onClose={() => setDialog(null)} onSave={(name) => run(() => reviewService.createFolder(project.id, { name, parentId: folder?.id || null }), `${name} created`)} />}
      {dialog?.type === 'renameFolder' && <NameModal title="Rename folder" initial={dialog.folder.name} action="Rename" onClose={() => setDialog(null)} onSave={(name) => run(() => reviewService.updateFolder(dialog.folder.id, { name }))} />}
      {dialog?.type === 'renameItem' && <NameModal title="Rename video" initial={dialog.item.name} action="Rename" onClose={() => setDialog(null)} onSave={(name) => run(() => reviewService.updateItem(dialog.item.id, { name }))} />}
      {dialog?.type === 'moveItem' && <MoveModal title={`Move ${dialog.item.name}`} allFolders={data.allFolders} current={dialog.item.folderId} onClose={() => setDialog(null)} onMove={(to) => moveItem(dialog.item, to)} />}
      {dialog?.type === 'moveFolder' && (
        <MoveModal title={`Move ${dialog.folder.name}`} allFolders={data.allFolders} current={dialog.folder.parentId} exclude={dialog.folder.id} onClose={() => setDialog(null)}
          onMove={(to) => run(() => reviewService.updateFolder(dialog.folder.id, { parentId: to }), `${dialog.folder.name} moved`, { label: 'Undo', onClick: () => quiet(run(() => reviewService.updateFolder(dialog.folder.id, { parentId: dialog.folder.parentId || null }))) })} />
      )}
      {dialog?.type === 'share' && <ShareLinksModal target={folder ? { folderId: folder.id } : { projectId: project.id }} title={here} links={links} onClose={() => setDialog(null)} onChanged={load} />}
      {dialog?.type === 'project' && <ProjectFormModal project={project} clients={clients} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); showToast('Project saved', 'success'); load(); }} />}
      {uploading && (
        <UploadDraftModal target={uploading.target} nextVersion={uploading.nextVersion} where={uploading.where} maxBytes={data.storage.maxBytes}
          initialFiles={[...(uploading.files || [])]} onClose={() => setUploading(null)} onDone={() => { showToast('Upload finished', 'success'); load(); }} />
      )}
    </>
  );
};

const STATUS_LOOK = { none: null, needs_review: ['bg-purple-bright', 'Needs review'], in_progress: ['bg-[var(--color-ink)]', 'In progress'], approved: ['bg-ok', 'Approved'] };

const VideoCard = ({ it, free, over, drag, menu }) => {
  const a = it.latest;
  const look = STATUS_LOOK[it.label];
  const rounds = it.rounds > 0 ? revisionText({ rounds: it.rounds, free }) : '';
  return (
    <li {...drag} className={cn('group relative rounded-xl p-1.5 transition-colors duration-150', over ? 'bg-purple' : 'bg-ink-3 hover:bg-ink-4')}>
      <Link to={`/reviews/item/${it.id}`} draggable={false} className="block rounded-lg">
        <span className="block relative aspect-square rounded-lg overflow-hidden bg-black">
          <VideoThumb asset={a} bare className="!absolute inset-0 [&_img]:!object-contain [&_video]:!object-contain" />
          {a && <span className="num absolute left-2 bottom-2 h-6 px-2 rounded-md bg-black/75 text-white text-small flex items-center">v{a.version}</span>}
          {a?.durationMs > 0 && <span className="num absolute right-2 bottom-2 h-6 px-2 rounded-md bg-black/75 text-white text-small flex items-center">{shortTime(a.durationMs)}</span>}
          {over && <span className="absolute inset-0 bg-purple/85 flex items-center justify-center text-white text-body font-semibold">Drop to add v{it.versions + 1}</span>}
        </span>
        <span className="block px-2 pt-2.5 truncate text-body font-semibold text-ink">{it.name}</span>
        <span className="flex items-center gap-2 h-9 pointer-coarse:h-10 pl-2 pr-10 text-small text-mute-dark" title={rounds || undefined}>
          {look ? <span className="inline-flex items-center gap-1.5 min-w-0 text-ink/90">{it.label === 'approved' ? <Check className="w-3.5 h-3.5 text-ok shrink-0" strokeWidth={3} aria-hidden="true" /> : <span className={cn('w-2 h-2 rounded-full shrink-0', look[0])} aria-hidden="true" />}<span className="truncate">{look[1]}</span></span>
            : <span className="truncate">{formatDistanceToNowStrict(new Date(it.lastActivity), { addSuffix: true })}</span>}
          {it.openComments > 0 && <span className="num inline-flex items-center gap-1 shrink-0"><MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />{it.openComments}<span className="sr-only"> open comments</span></span>}
        </span>
      </Link>
      <DropMenu label={`More for ${it.name}`} items={menu} width="w-52" side="top" className="!absolute right-1 bottom-1" />
    </li>
  );
};

export default ProjectPage;
