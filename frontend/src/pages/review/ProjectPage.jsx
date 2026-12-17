import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatDistanceToNowStrict } from 'date-fns';
import {
  ChevronRight, Folder, FolderPlus, UploadCloud, Share2, MoreHorizontal, Pencil, Trash2, FolderInput,
  Settings, MessageSquare, Search, X, Building2
} from 'lucide-react';
import clientService from '../../services/clientService';
import reviewService from '../../services/reviewService';
import { useNotifications } from '../../context/NotificationContext';
import { ProjectFormModal } from './ReviewsPage';
import ShareLinksModal from '../../components/review/ShareLinksModal';
import UploadDraftModal from '../../components/review/UploadDraftModal';
import usePolling from '../../components/review/usePolling';
import useLive from '../../components/review/useLive';
import { LABELS, LabelPill, RevisionBadge, VideoThumb } from '../../components/review/workspaceUi';

const inputClass =
  'w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';
const ITEM_DRAG = 'application/x-velnox-item';
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');

// Small dialog for a name (new folder, rename).
export const NameModal = ({ title, initial = '', action, onClose, onSave }) => {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const submit = async (e) => {
    e.preventDefault();
    if (!value.trim()) { setError('Enter a name.'); return; }
    setBusy(true);
    try { await onSave(value.trim()); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <form onSubmit={submit} className="bg-card rounded-2xl w-full max-w-sm shadow-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 className="font-display text-[18px] font-semibold text-ink">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-5 py-4">
          <input value={value} onChange={(e) => setValue(e.target.value)} className={inputClass} autoFocus maxLength={120} aria-label="Name" />
          {error && <p className="mt-2 text-[12px] text-signal-600">{error}</p>}
        </div>
        <div className="px-5 py-3 border-t border-line flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-line">Cancel</button>
          <button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : action}</button>
        </div>
      </form>
    </div>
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
  const [target, setTarget] = useState(current || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = folderOptions(allFolders, exclude);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl w-full max-w-sm shadow-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 className="font-display text-[18px] font-semibold text-ink truncate">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
        </div>
        <div className="max-h-[50vh] overflow-y-auto py-1">
          {[{ id: '', name: 'Project (top level)', depth: 0 }, ...options.map((o) => ({ ...o, depth: o.depth + 1 }))].map((o) => (
            <button key={o.id || 'root'} onClick={() => setTarget(o.id)}
              className={`w-full text-left flex items-center gap-2 py-2 pr-4 text-[13px] ${target === o.id ? 'bg-signal-50 text-ink font-medium' : 'hover:bg-paper-2/70 text-ink'}`}
              style={{ paddingLeft: 16 + o.depth * 16 }}>
              <Folder className="w-3.5 h-3.5 text-mute shrink-0" /><span className="truncate">{o.name}</span>
            </button>
          ))}
        </div>
        {error && <p className="px-5 pb-2 text-[12px] text-signal-600">{error}</p>}
        <div className="px-5 py-3 border-t border-line flex justify-end gap-2">
          <button onClick={onClose} className="btn-line">Cancel</button>
          <button disabled={busy || target === (current || '')} className="btn-ink"
            onClick={async () => { setBusy(true); try { await onMove(target || null); } catch (err) { setError(err.message); setBusy(false); } }}>
            Move here
          </button>
        </div>
      </div>
    </div>
  );
};

// A ⋯ menu that closes on outside click.
export const Menu = ({ items, label = 'More actions', className = '' }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  return (
    <div ref={ref} className={`relative ${className}`}>
      <button type="button" aria-label={label} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((o) => !o); }}
        className="p-1.5 rounded-md text-mute hover:text-ink hover:bg-paper-2">
        <MoreHorizontal className="w-4 h-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-30 w-44 bg-card border border-line rounded-lg shadow-lg py-1 text-[12.5px]">
          {shown.map((it) => (
            <button key={it.label} type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(false); it.onClick(); }}
              className={`w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-paper-2 ${it.danger ? 'text-signal-600' : 'text-ink'}`}>
              {it.icon && <it.icon className="w-3.5 h-3.5" />}{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const SORTS = {
  recent: (a, b) => new Date(b.lastActivity) - new Date(a.lastActivity),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
};

// One project, or one folder inside it: sub-folders, then videos.
export const ProjectPage = () => {
  const { projectId, folderId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useNotifications();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // { type, ... }
  const [uploading, setUploading] = useState(null); // { target, files, where, nextVersion }
  const [dragOver, setDragOver] = useState(null); // 'page' | folderId | itemId
  const [labelFilter, setLabelFilter] = useState('');
  const [sort, setSort] = useState('recent');
  const [search, setSearch] = useState('');
  const [clients, setClients] = useState([]);
  const dragDepth = useRef(0);

  const load = useCallback(async () => {
    try {
      const res = await reviewService.browse(projectId, folderId);
      setData(res);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not open this project.');
    }
  }, [projectId, folderId]);

  useEffect(() => { setData(null); load(); }, [load]);
  const live = useLive(() => reviewService.live({ project: projectId }), load, !!data, projectId);
  usePolling(load, live ? 30000 : 10000, !!data && !uploading && !dialog);

  const items = useMemo(() => (data?.items || [])
    .filter((i) => !labelFilter || i.label === labelFilter)
    .filter((i) => !search.trim() || i.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort(SORTS[sort]), [data, labelFilter, search, sort]);

  if (error && !data) {
    return (
      <div className="panel p-8 text-center max-w-md mx-auto mt-10">
        <p className="text-[13px] text-ink">{error}</p>
        <Link to="/reviews" className="btn-line mt-4">Back to Reviews</Link>
      </div>
    );
  }
  if (!data) return <div className="eyebrow p-10 text-center">Opening project</div>;

  const { project, folder, path, can, links, revisionTerms } = data;
  const here = folder ? folder.name : project.name;
  const target = { projectId: project.id, folderId: folder?.id || null };
  const folderUrl = (id) => (id ? `/reviews/${project.id}/f/${id}` : `/reviews/${project.id}`);
  const run = async (fn, ok) => {
    try { await fn(); if (ok) showToast(ok, 'success'); setDialog(null); load(); } catch (err) { showToast(err.message, 'error'); throw err; }
  };

  const openUpload = (files = []) => {
    if (!can.upload) { showToast('Uploads are off: video storage isn’t set up on this server.', 'error'); return; }
    setUploading({ target, files, where: here });
  };
  const openVersionUpload = (item, files = []) => {
    if (!can.upload) return;
    setUploading({ target: { itemId: item.id }, files, where: item.name, nextVersion: item.versions + 1 });
  };

  // Page-wide file drop = new videos here.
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

  const moveItem = (itemId, folder) => run(() => reviewService.updateItem(itemId, { folderId: folder }), 'Video moved');

  const deleteFolder = (f) => {
    if (!window.confirm(`Delete “${f.name}” with every folder and video inside it? This cannot be undone.`)) return;
    run(() => reviewService.deleteFolder(f.id), 'Folder deleted').then(() => {
      if (folder?.id === f.id) navigate(folderUrl(path.length > 1 ? path[path.length - 2].id : null));
    }).catch(() => {});
  };
  const deleteItem = (it) => {
    if (!window.confirm(`Delete “${it.name}” and all ${it.versions} version${it.versions === 1 ? '' : 's'}? This cannot be undone.`)) return;
    run(() => reviewService.deleteItem(it.id), 'Video deleted').catch(() => {});
  };
  const deleteProject = () => {
    if (!window.confirm(`Delete the whole project “${project.name}” with every folder and video? This cannot be undone.`)) return;
    reviewService.deleteProject(project.id)
      .then(() => { showToast('Project deleted', 'success'); navigate('/reviews'); })
      .catch((err) => showToast(err.message, 'error'));
  };

  const openSettings = async () => {
    if (!clients.length) {
      try { setClients((await clientService.getClients()).clients || []); } catch { /* keep empty */ }
    }
    setDialog({ type: 'project' });
  };

  return (
    <div className="space-y-4 relative" {...pageDrag}>
      {/* Breadcrumbs */}
      <nav className="flex items-center flex-wrap gap-1 text-[12px] text-mute" aria-label="Breadcrumb">
        <Link to="/reviews" className="hover:text-ink">Reviews</Link>
        <ChevronRight className="w-3 h-3" />
        {folder ? <Link to={folderUrl(null)} className="hover:text-ink">{project.name}</Link> : <span className="text-ink">{project.name}</span>}
        {path.map((p, i) => (
          <React.Fragment key={p.id}>
            <ChevronRight className="w-3 h-3" />
            {i === path.length - 1 ? <span className="text-ink">{p.name}</span> : <Link to={folderUrl(p.id)} className="hover:text-ink">{p.name}</Link>}
          </React.Fragment>
        ))}
        {live && <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-[#1E7A44]" title="Updates appear instantly"><span className="w-1.5 h-1.5 rounded-full bg-[#1E7A44] animate-pulse" />Live</span>}
      </nav>

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title !text-[26px] sm:!text-[30px] truncate">{here}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-mute">
            <span className="inline-flex items-center gap-1"><Building2 className="w-3 h-3" />{project.clientName || 'No client'}</span>
            {revisionTerms.free !== null && (
              <span>{revisionTerms.free} free revision{revisionTerms.free === 1 ? '' : 's'} per video{revisionTerms.fee ? ` · then ${revisionTerms.fee} each` : ''}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button onClick={() => setDialog({ type: 'newFolder' })} className="btn-line"><FolderPlus className="w-3.5 h-3.5" /> New folder</button>
          {can.share && (
            <button onClick={() => setDialog({ type: 'share' })} className="btn-line">
              <Share2 className="w-3.5 h-3.5" /> Share {folder ? 'folder' : 'project'}{links.length ? <span className="num text-mute ml-0.5">{links.length}</span> : null}
            </button>
          )}
          <button onClick={() => openUpload()} disabled={!can.upload} className="btn-ink"><UploadCloud className="w-3.5 h-3.5" /> Upload</button>
          <Menu label="Project actions" items={[
            can.manage && folder && { label: 'Rename folder', icon: Pencil, onClick: () => setDialog({ type: 'renameFolder', folder }) },
            can.manage && folder && { label: 'Move folder', icon: FolderInput, onClick: () => setDialog({ type: 'moveFolder', folder }) },
            can.manage && folder && { label: 'Delete folder', icon: Trash2, danger: true, onClick: () => deleteFolder(folder) },
            can.manage && { label: 'Project settings', icon: Settings, onClick: openSettings },
            can.deleteProject && { label: 'Delete project', icon: Trash2, danger: true, onClick: deleteProject }
          ]} />
        </div>
      </div>

      {data.storage.mode === 'local' && (
        <div className="rounded-xl px-4 py-2.5 text-[12px] bg-[#FCEFD9] border border-[#F1D9A8] text-[#6B4504]">
          Videos uploaded here are saved on this computer only, so the live site and clients can’t play them. Add the R2 keys to
          backend/.env (same as on Vercel) and restart, so uploads go to cloud storage.
        </div>
      )}
      {!can.upload && (
        <div className="rounded-xl px-4 py-3 text-[12.5px] bg-[#FCEFD9] border border-[#F1D9A8] text-[#6B4504]">
          Uploads are off on this server: video storage (Cloudflare R2) isn’t set up yet.
        </div>
      )}

      {/* Folders */}
      {data.folders.length > 0 && (
        <section>
          <div className="eyebrow mb-2">Folders</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {data.folders.map((f) => (
              <Link
                key={f.id}
                to={folderUrl(f.id)}
                onDragOver={(e) => { if ([...e.dataTransfer.types].includes(ITEM_DRAG)) { e.preventDefault(); setDragOver(f.id); } }}
                onDragLeave={() => setDragOver((d) => (d === f.id ? null : d))}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData(ITEM_DRAG);
                  if (!id) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOver(null);
                  moveItem(id, f.id).catch(() => {});
                }}
                className={`group panel px-3 py-3 flex items-center gap-3 hover:border-line-strong transition ${dragOver === f.id ? 'ring-2 ring-signal-500 border-signal-500' : ''}`}
              >
                <Folder className="w-8 h-8 text-[#D99A1E] shrink-0" fill="#FCEFD9" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-ink truncate">{f.name}</div>
                  <div className="text-[11px] text-mute">
                    {f.itemCount} video{f.itemCount === 1 ? '' : 's'}{f.folderCount ? ` · ${f.folderCount} folder${f.folderCount === 1 ? '' : 's'}` : ''}
                  </div>
                </div>
                {can.manage && (
                  <Menu label={`Actions for ${f.name}`} className="opacity-0 group-hover:opacity-100 focus-within:opacity-100" items={[
                    { label: 'Rename', icon: Pencil, onClick: () => setDialog({ type: 'renameFolder', folder: f }) },
                    { label: 'Move', icon: FolderInput, onClick: () => setDialog({ type: 'moveFolder', folder: f }) },
                    { label: 'Delete', icon: Trash2, danger: true, onClick: () => deleteFolder(f) }
                  ]} />
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Videos */}
      <section>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-2">
          <div className="eyebrow">Videos <span className="text-faint">· {data.items.length}</span></div>
          {data.items.length > 0 && (
            <div className="sm:ml-auto flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search videos…" className={`${inputClass} !pl-8 !py-1.5 w-48`} />
              </div>
              <select value={labelFilter} onChange={(e) => setLabelFilter(e.target.value)} className={`${inputClass} !py-1.5 w-40`} aria-label="Filter by status">
                <option value="">Any status</option>
                {Object.entries(LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)} className={`${inputClass} !py-1.5 w-36`} aria-label="Sort videos">
                <option value="recent">Recent activity</option>
                <option value="name">Name</option>
              </select>
            </div>
          )}
        </div>

        {data.items.length === 0 ? (
          <button
            type="button"
            onClick={() => openUpload()}
            disabled={!can.upload}
            className="w-full panel border-dashed border-2 py-14 text-center hover:border-ink/40 disabled:hover:border-line disabled:cursor-default"
          >
            <UploadCloud className="w-7 h-7 mx-auto text-faint" />
            <p className="mt-3 font-display text-[18px] font-semibold text-ink">{data.folders.length ? 'No videos at this level' : 'Nothing here yet'}</p>
            <p className="mt-1 text-[12.5px] text-mute max-w-sm mx-auto">Drop videos anywhere on this page, or click to choose. Add folders to keep cuts, rounds or deliverables apart.</p>
          </button>
        ) : items.length === 0 ? (
          <div className="panel p-6 text-center text-[13px] text-mute">No video matches this filter.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {items.map((it) => (
              <Link
                key={it.id}
                to={`/reviews/item/${it.id}`}
                draggable
                onDragStart={(e) => { e.dataTransfer.setData(ITEM_DRAG, it.id); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); setDragOver(it.id); } }}
                onDragLeave={() => setDragOver((d) => (d === it.id ? null : d))}
                onDrop={(e) => {
                  if (!hasFiles(e)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  dragDepth.current = 0;
                  setDragOver(null);
                  openVersionUpload(it, e.dataTransfer.files);
                }}
                className={`group panel overflow-hidden hover:border-line-strong hover:shadow-sm transition ${dragOver === it.id ? 'ring-2 ring-signal-500' : ''}`}
              >
                <div className="relative">
                  <VideoThumb asset={it.latest} badge={<RevisionBadge rounds={it.rounds} free={revisionTerms.free} compact />} />
                  {dragOver === it.id && (
                    <div className="absolute inset-0 bg-signal-500/80 flex items-center justify-center text-white text-[13px] font-medium">Drop to add v{it.versions + 1}</div>
                  )}
                </div>
                <div className="p-3 space-y-1.5">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1 text-[13px] font-medium text-ink truncate group-hover:underline underline-offset-2 decoration-line-strong">{it.name}</div>
                    <Menu label={`Actions for ${it.name}`} className="-mr-1 -mt-1" items={[
                      { label: 'Upload new version', icon: UploadCloud, onClick: () => openVersionUpload(it) },
                      { label: 'Rename', icon: Pencil, onClick: () => setDialog({ type: 'renameItem', item: it }) },
                      { label: 'Move to folder', icon: FolderInput, onClick: () => setDialog({ type: 'moveItem', item: it }) },
                      { label: 'Delete', icon: Trash2, danger: true, onClick: () => deleteItem(it) }
                    ]} />
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-mute">
                    <LabelPill label={it.label} />
                    {it.openComments > 0 && <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" />{it.openComments}</span>}
                    <span className="ml-auto text-faint truncate">{formatDistanceToNowStrict(new Date(it.lastActivity), { addSuffix: true })}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {dragOver === 'page' && (
        <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-signal-500/10 border-4 border-dashed border-signal-500">
          <div className="bg-card rounded-xl px-5 py-3 shadow-lg text-[14px] font-medium text-ink">Drop to upload to “{here}”</div>
        </div>
      )}

      {dialog?.type === 'newFolder' && (
        <NameModal title={`New folder in ${here}`} action="Create folder" onClose={() => setDialog(null)}
          onSave={(name) => run(() => reviewService.createFolder(project.id, { name, parentId: folder?.id || null }), 'Folder created')} />
      )}
      {dialog?.type === 'renameFolder' && (
        <NameModal title="Rename folder" initial={dialog.folder.name} action="Rename" onClose={() => setDialog(null)}
          onSave={(name) => run(() => reviewService.updateFolder(dialog.folder.id, { name }))} />
      )}
      {dialog?.type === 'renameItem' && (
        <NameModal title="Rename video" initial={dialog.item.name} action="Rename" onClose={() => setDialog(null)}
          onSave={(name) => run(() => reviewService.updateItem(dialog.item.id, { name }))} />
      )}
      {dialog?.type === 'moveItem' && (
        <MoveModal title={`Move “${dialog.item.name}”`} allFolders={data.allFolders} current={dialog.item.folderId} onClose={() => setDialog(null)}
          onMove={(to) => moveItem(dialog.item.id, to)} />
      )}
      {dialog?.type === 'moveFolder' && (
        <MoveModal title={`Move “${dialog.folder.name}”`} allFolders={data.allFolders} current={dialog.folder.parentId} exclude={dialog.folder.id}
          onClose={() => setDialog(null)} onMove={(to) => run(() => reviewService.updateFolder(dialog.folder.id, { parentId: to }), 'Folder moved')} />
      )}
      {dialog?.type === 'share' && (
        <ShareLinksModal target={folder ? { folderId: folder.id } : { projectId: project.id }} title={here} links={links}
          onClose={() => setDialog(null)} onChanged={load} />
      )}
      {dialog?.type === 'project' && (
        <ProjectFormModal project={project} clients={clients} onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); showToast('Project saved', 'success'); load(); }} />
      )}
      {uploading && (
        <UploadDraftModal
          target={uploading.target}
          nextVersion={uploading.nextVersion}
          where={uploading.where}
          maxBytes={data.storage.maxBytes}
          initialFiles={[...(uploading.files || [])]}
          onClose={() => setUploading(null)}
          onDone={() => { showToast('Upload finished', 'success'); load(); }}
        />
      )}
    </div>
  );
};

export default ProjectPage;
