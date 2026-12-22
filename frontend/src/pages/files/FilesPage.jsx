import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { format, formatDistanceToNowStrict } from 'date-fns';
import {
  UploadCloud, Link2, Search, Eye, Download, Pencil, Trash2, ExternalLink, FolderOpen, Folder, FolderPlus,
  CheckSquare, ChevronRight, FolderInput, X, AlertCircle, Building2, LayoutGrid
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import fileService, { formatFileSize } from '../../services/fileService';
import clientService from '../../services/clientService';
import PageHeader from '../../components/common/PageHeader';
import AddFilesModal from '../../components/files/AddFilesModal';
import EditFileModal from '../../components/files/EditFileModal';
import FilePreviewModal from '../../components/files/FilePreviewModal';
import { FileTile, categoryLabel, linkProvider, previewType } from '../../components/files/fileUtils';

// Files work like a project in Frame.io: one card per client (plus General
// for the agency's own files). Open a card to see its folders and files;
// folders can hold subfolders. The whole team shares the same library.
//
// URL: /files                       the client cards
//      /files?client=<id|none>      the top of one client
//      /files?client=..&folder=<id> inside a folder

const SORTS = {
  newest: (a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  size: (a, b) => (b.size || 0) - (a.size || 0)
};

const DRAG_TYPE = 'application/x-velnox-file';

export const FilesPage = () => {
  const [params, setParams] = useSearchParams();
  const client = params.get('client');
  const folder = params.get('folder');

  const go = useCallback((next) => {
    const p = new URLSearchParams();
    if (next.client !== undefined && next.client !== null) p.set('client', next.client);
    if (next.folder) p.set('folder', next.folder);
    setParams(p);
  }, [setParams]);

  return client || folder
    ? <FolderView clientParam={client || 'none'} folderId={folder} go={go} />
    : <SpacesView go={go} />;
};

// ---------- The client cards ----------

const SpacesView = ({ go }) => {
  const [spaces, setSpaces] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [allFiles, setAllFiles] = useState(null);

  useEffect(() => {
    fileService.spaces().then((r) => setSpaces(r.spaces || [])).catch((err) => setError(err.message));
  }, []);

  // Searching looks through every file's name, not just the card names.
  useEffect(() => {
    if (!query.trim() || allFiles) return;
    fileService.list().then((r) => setAllFiles(r.files || [])).catch(() => setAllFiles([]));
  }, [query, allFiles]);

  const q = query.trim().toLowerCase();
  const shownSpaces = (spaces || []).filter((s) => !q || s.name.toLowerCase().includes(q));
  const matches = q && allFiles
    ? allFiles.filter((f) => [f.name, f.clientName, f.taskTitle, f.uploadedByName].some((v) => v && v.toLowerCase().includes(q))).slice(0, 50)
    : [];

  const totals = useMemo(() => (spaces || []).reduce((t, s) => ({
    files: t.files + s.files, folders: t.folders + s.folders, bytes: t.bytes + s.bytes
  }), { files: 0, folders: 0, bytes: 0 }), [spaces]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Files"
        title="Files & footage"
        note="One space per client, shared by the whole team. Open a client to add folders, upload files or link footage kept on Drive or Dropbox."
      />

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search clients and files…"
            aria-label="Search clients and files"
            className="w-full text-[12.5px] pl-8 pr-3 py-[7px] bg-card border border-line rounded-lg focus:outline-none focus:border-ink/50 text-ink placeholder:text-faint"
          />
        </div>
        {spaces && (
          <p className="text-[12px] text-mute num">
            {totals.files} files · {totals.folders} folders · {formatFileSize(totals.bytes) || '0 KB'} stored
          </p>
        )}
      </div>

      {error && <ErrorBox message={error} />}
      {!spaces && !error && <div className="eyebrow p-6 text-center">Loading</div>}

      {spaces && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {shownSpaces.map((s) => (
            <button
              key={s.clientId || 'general'}
              onClick={() => go({ client: s.clientId || 'none' })}
              className="group text-left panel overflow-hidden hover:border-ink/40 hover:shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/40"
            >
              <SpaceCover name={s.name} general={!s.clientId} />
              <div className="p-3.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[14px] text-ink truncate flex-1">{s.name}</span>
                  {s.status === 'archived' && <span className="text-[10px] px-1.5 py-0.5 rounded bg-paper-2 text-mute">Archived</span>}
                </div>
                <p className="mt-1 text-[12px] text-mute num">
                  {s.files} {s.files === 1 ? 'file' : 'files'} · {s.folders} {s.folders === 1 ? 'folder' : 'folders'}
                  {s.bytes > 0 && <> · {formatFileSize(s.bytes)}</>}
                </p>
                <p className="mt-0.5 text-[11px] text-faint">
                  {s.lastAt ? `Updated ${formatDistanceToNowStrict(new Date(s.lastAt))} ago` : 'Nothing here yet'}
                </p>
              </div>
            </button>
          ))}
          {shownSpaces.length === 0 && !matches.length && (
            <p className="text-[13px] text-mute col-span-full text-center py-8">No client matches “{query}”.</p>
          )}
        </div>
      )}

      {q && matches.length > 0 && (
        <section className="space-y-2">
          <h2 className="eyebrow">Files matching “{query}”</h2>
          <ul className="panel divide-y divide-line overflow-hidden">
            {matches.map((f) => (
              <li key={f.id}>
                <button
                  onClick={() => go({ client: f.clientId || 'none', folder: f.folderId })}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-paper-2/60"
                >
                  <FileTile file={f} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-ink">{f.name}</span>
                    <span className="block text-[11px] text-mute">{f.clientName || 'General'}{f.taskTitle ? ` · ${f.taskTitle}` : ''}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-faint" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

const COVERS = ['#1F2A44', '#3B2F5C', '#13443B', '#5A3A1A', '#4A1F33', '#22384F'];
const SpaceCover = ({ name, general }) => {
  const color = general ? '#17140F' : COVERS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % COVERS.length];
  const initials = general ? '' : name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return (
    <div className="h-24 relative flex items-end p-3" style={{ background: color }}>
      <div className="absolute inset-0 opacity-[0.12]" style={{ backgroundImage: 'radial-gradient(circle at 80% 20%, #fff 0, transparent 55%)' }} />
      {general
        ? <LayoutGrid className="w-6 h-6 text-white/80 relative" aria-hidden="true" />
        : <span className="relative font-display text-[28px] font-semibold text-white/90 leading-none">{initials}</span>}
      <Building2 className="w-4 h-4 text-white/40 absolute top-3 right-3" aria-hidden="true" />
    </div>
  );
};

// ---------- Inside a client or folder ----------

const FolderView = ({ clientParam, folderId, go }) => {
  const { user } = useAuth();
  const { showToast } = useNotifications();
  const toast = useRef(showToast);
  toast.current = showToast;

  const [data, setData] = useState(null); // { space, folder, path, folders, files }
  const [error, setError] = useState('');
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [adding, setAdding] = useState(null);
  const [editing, setEditing] = useState(null);
  const [previewing, setPreviewing] = useState(null);
  const [moving, setMoving] = useState(null);       // a file or folder to move
  const [naming, setNaming] = useState(null);       // { folder? } new or rename
  const [dropTarget, setDropTarget] = useState(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fileService.browse({ clientId: clientParam === 'none' ? null : clientParam, folderId });
      setData(res);
    } catch (err) {
      setError(err.message || 'Could not open this folder.');
    }
  }, [clientParam, folderId]);

  useEffect(() => { setData(null); load(); }, [load]);
  useEffect(() => {
    clientService.getClients().then((r) => setClients((r.clients || []).filter((c) => c.status !== 'archived'))).catch(() => {});
  }, []);

  const clientId = data?.space?.clientId ?? null;
  const here = data?.folder?.id || null;
  const placeLabel = data ? [data.space.name, ...data.path.map((p) => p.name)].join(' / ') : '';

  const q = search.trim().toLowerCase();
  const folders = (data?.folders || []).filter((d) => !q || d.name.toLowerCase().includes(q));
  const files = (data?.files || [])
    .filter((f) => !q || [f.name, f.taskTitle, f.uploadedByName].some((v) => v && v.toLowerCase().includes(q)))
    .sort(SORTS[sort]);

  const openFile = (file) => {
    if (previewType(file)) setPreviewing(file);
    else fileService.open(file.url, file.name).catch((err) => toast.current(err.message, 'error'));
  };

  const removeFile = async (file) => {
    const onTask = file.taskId ? ` It will also come off the task "${file.taskTitle}".` : '';
    const what = file.kind === 'link' ? 'This removes the link (the file itself stays where it is).' : 'This cannot be undone.';
    if (!window.confirm(`Delete "${file.name}"? ${what}${onTask}`)) return;
    try {
      await fileService.deleteFile(file.id);
      toast.current(`${file.name} deleted`, 'success');
      load();
    } catch (err) {
      toast.current(err.message, 'error');
    }
  };

  const removeFolder = async (d) => {
    const inside = (d.fileCount || 0) + (d.folderCount || 0);
    const note = inside ? ' What is inside moves up one level, nothing is deleted.' : '';
    if (!window.confirm(`Remove the folder "${d.name}"?${note}`)) return;
    try {
      const res = await fileService.deleteFolder(d.id);
      toast.current(res.message, 'success');
      load();
    } catch (err) {
      toast.current(err.message, 'error');
    }
  };

  const moveFileTo = async (file, targetFolderId) => {
    if ((file.folderId || null) === (targetFolderId || null)) return;
    try {
      await fileService.update(file.id, { folderId: targetFolderId || null, ...(targetFolderId ? {} : { clientId }) });
      toast.current(`${file.name} moved`, 'success');
      load();
    } catch (err) {
      toast.current(err.message, 'error');
    }
  };

  const moveFolderTo = async (d, targetFolderId) => {
    try {
      await fileService.updateFolder(d.id, { parentId: targetFolderId || null });
      toast.current(`${d.name} moved`, 'success');
      load();
    } catch (err) {
      toast.current(err.message, 'error');
    }
  };

  // Drag a file onto a folder (or a breadcrumb) to move it there. Drop files
  // from the computer anywhere to upload them into the folder you're in.
  const onItemDragStart = (e, item) => {
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(item));
    e.dataTransfer.effectAllowed = 'move';
  };
  const dropProps = (targetId) => ({
    onDragOver: (e) => {
      if (!Array.from(e.dataTransfer.types).includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropTarget(targetId || 'root');
    },
    onDragLeave: () => setDropTarget(null),
    onDrop: (e) => {
      const raw = e.dataTransfer.getData(DRAG_TYPE);
      if (!raw) return;
      e.preventDefault();
      e.stopPropagation();
      setDropTarget(null);
      const item = JSON.parse(raw);
      if (item.type === 'file') {
        const file = data.files.find((f) => f.id === item.id);
        if (file) moveFileTo(file, targetId);
      } else if (item.type === 'folder' && item.id !== targetId) {
        const d = data.folders.find((x) => x.id === item.id);
        if (d) moveFolderTo(d, targetId);
      }
    }
  });

  const hasOsFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  const pageDrop = adding || editing || previewing || moving || naming ? {} : {
    onDragEnter: (e) => { if (!hasOsFiles(e)) return; dragDepth.current += 1; setDragging(true); },
    onDragLeave: () => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); },
    onDragOver: (e) => { if (hasOsFiles(e)) e.preventDefault(); },
    onDrop: (e) => {
      if (!hasOsFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const dropped = Array.from(e.dataTransfer.files || []);
      if (dropped.length) setAdding({ mode: 'upload', files: dropped });
    }
  };

  const crumbs = data ? [
    { id: null, name: data.space.name },
    ...data.path.map((p) => ({ id: p.id, name: p.name }))
  ] : [];

  return (
    <div className="space-y-4 relative" {...pageDrop}>
      {/* Breadcrumbs */}
      <nav aria-label="Folder path" className="flex items-center flex-wrap gap-1 text-[13px]">
        <button onClick={() => go({})} className="px-1.5 py-0.5 rounded text-mute hover:text-ink hover:bg-paper-2">Files</button>
        {crumbs.map((c, i) => (
          <React.Fragment key={c.id || 'top'}>
            <ChevronRight className="w-3.5 h-3.5 text-faint" aria-hidden="true" />
            {i === crumbs.length - 1 ? (
              <span className="px-1.5 py-0.5 font-semibold text-ink" aria-current="page">{c.name}</span>
            ) : (
              <button
                onClick={() => go({ client: clientParam, folder: c.id })}
                {...dropProps(c.id)}
                className={`px-1.5 py-0.5 rounded text-mute hover:text-ink hover:bg-paper-2 ${dropTarget === (c.id || 'root') ? 'bg-signal-50 ring-1 ring-signal-500 text-ink' : ''}`}
              >
                {c.name}
              </button>
            )}
          </React.Fragment>
        ))}
      </nav>

      <div className="flex flex-col lg:flex-row lg:items-end gap-3 justify-between">
        <div>
          <h1 className="font-display text-[26px] font-semibold text-ink leading-tight">{crumbs.at(-1)?.name || ' '}</h1>
          {data && (
            <p className="text-[12px] text-mute mt-0.5 num">
              {data.folders.length} {data.folders.length === 1 ? 'folder' : 'folders'} · {data.files.length} {data.files.length === 1 ? 'file' : 'files'}
              <span className="hidden sm:inline"> · Drag a file onto a folder to move it. Drop files from your computer to upload.</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setNaming({})} className="btn-line" disabled={!data}>
            <FolderPlus className="w-3.5 h-3.5" /> New folder
          </button>
          <button onClick={() => setAdding({ mode: 'link', files: [] })} className="btn-line" disabled={!data}>
            <Link2 className="w-3.5 h-3.5" /> Add link
          </button>
          <button onClick={() => setAdding({ mode: 'upload', files: [] })} className="btn-ink" disabled={!data}>
            <UploadCloud className="w-3.5 h-3.5" /> Upload
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search this folder…"
            aria-label="Search this folder"
            className="w-full text-[12.5px] pl-8 pr-3 py-[7px] bg-card border border-line rounded-lg focus:outline-none focus:border-ink/50 text-ink placeholder:text-faint"
          />
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort files"
          className="text-[12.5px] py-[7px] px-2.5 bg-card border border-line rounded-lg focus:outline-none focus:border-ink/50 text-ink">
          <option value="newest">Newest first</option>
          <option value="name">Name A–Z</option>
          <option value="size">Largest first</option>
        </select>
      </div>

      {error && <ErrorBox message={error} action={<button onClick={() => go({})} className="underline">Back to all clients</button>} />}
      {!data && !error && <div className="eyebrow p-6 text-center">Loading</div>}

      {data && (
        <>
          {folders.length > 0 && (
            <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3" aria-label="Folders">
              {folders.map((d) => (
                <li
                  key={d.id}
                  draggable={d.canEdit}
                  onDragStart={(e) => onItemDragStart(e, { type: 'folder', id: d.id })}
                  {...dropProps(d.id)}
                  className={`group panel relative transition ${dropTarget === d.id ? 'ring-2 ring-signal-500 bg-signal-50' : 'hover:border-ink/40'}`}
                >
                  <button
                    onClick={() => go({ client: clientParam, folder: d.id })}
                    className="w-full text-left p-3 flex items-start gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/40 rounded-xl"
                  >
                    <Folder className="w-8 h-8 text-[#C9A96E] fill-[#E9D9B5] shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-ink">{d.name}</span>
                      <span className="block text-[11px] text-mute num">
                        {d.fileCount || 0} {d.fileCount === 1 ? 'file' : 'files'}{d.folderCount ? ` · ${d.folderCount} ${d.folderCount === 1 ? 'folder' : 'folders'}` : ''}
                      </span>
                    </span>
                  </button>
                  {d.canEdit && (
                    <div className="absolute top-1.5 right-1.5 flex gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition bg-card rounded-md">
                      <IconButton label={`Rename ${d.name}`} onClick={() => setNaming({ folder: d })} icon={Pencil} />
                      <IconButton label={`Move ${d.name}`} onClick={() => setMoving({ type: 'folder', item: d })} icon={FolderInput} />
                      <IconButton label={`Remove ${d.name}`} onClick={() => removeFolder(d)} icon={Trash2} danger />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {files.length > 0 ? (
            <ul className="panel divide-y divide-line overflow-hidden" aria-label="Files">
              {files.map((file) => (
                <li
                  key={file.id}
                  draggable
                  onDragStart={(e) => onItemDragStart(e, { type: 'file', id: file.id })}
                  className="group flex items-center gap-3 px-3 sm:px-4 py-2.5 hover:bg-paper-2/60"
                >
                  <FileTile file={file} />
                  <div className="min-w-0 flex-1">
                    <button onClick={() => openFile(file)} className="block max-w-full truncate text-left text-[13px] font-medium text-ink hover:underline underline-offset-2">
                      {file.name}
                    </button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-mute">
                      <span>{categoryLabel(file.category)}</span>
                      <span className="num">{file.kind === 'link' ? linkProvider(file.url) : formatFileSize(file.size)}</span>
                      {file.taskId && (
                        <Link to={`/tasks?taskId=${file.taskId}`} className="inline-flex items-center gap-1 max-w-[220px] text-ink/80 hover:text-ink hover:underline">
                          <CheckSquare className="w-3 h-3 shrink-0" /><span className="truncate">{file.taskTitle}</span>
                        </Link>
                      )}
                    </div>
                  </div>
                  <div className="hidden sm:block text-right text-[11px] text-mute shrink-0 w-32">
                    <div className="truncate text-ink/80">{file.uploadedBy === user?.id ? 'You' : file.uploadedByName || '—'}</div>
                    <div className="num">{file.uploadedAt && format(new Date(file.uploadedAt), 'd MMM yyyy')}</div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0 sm:opacity-60 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition">
                    {file.kind === 'link' ? (
                      <IconButton label={`Open ${file.name}`} onClick={() => fileService.open(file.url)} icon={ExternalLink} />
                    ) : (
                      <>
                        {previewType(file) && <IconButton label={`Preview ${file.name}`} onClick={() => setPreviewing(file)} icon={Eye} className="hidden sm:inline-flex" />}
                        <IconButton label={`Download ${file.name}`} onClick={() => fileService.download(file.url, file.name).catch((err) => toast.current(err.message, 'error'))} icon={Download} />
                      </>
                    )}
                    {file.canEdit && (
                      <>
                        <IconButton label={`Move ${file.name}`} onClick={() => setMoving({ type: 'file', item: file })} icon={FolderInput} />
                        <IconButton label={`Edit ${file.name}`} onClick={() => setEditing(file)} icon={Pencil} />
                        <IconButton label={`Delete ${file.name}`} onClick={() => removeFile(file)} icon={Trash2} danger />
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : folders.length === 0 && (
            <div className="panel border-dashed p-10 text-center">
              <FolderOpen className="w-6 h-6 mx-auto text-faint" />
              <p className="mt-3 text-[13px] font-medium text-ink">{q ? 'Nothing matches' : 'This folder is empty'}</p>
              <p className="mt-1 text-[12px] text-mute max-w-sm mx-auto">
                {q ? 'Try another search.' : 'Make folders for scripts, raw footage and finals, then upload files or link the Drive folder.'}
              </p>
              {!q && (
                <div className="mt-4 flex justify-center gap-2">
                  <button onClick={() => setNaming({})} className="btn-line"><FolderPlus className="w-3.5 h-3.5" /> New folder</button>
                  <button onClick={() => setAdding({ mode: 'upload', files: [] })} className="btn-ink"><UploadCloud className="w-3.5 h-3.5" /> Upload</button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {dragging && (
        <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-ink/30 backdrop-blur-[1px]">
          <div className="bg-card rounded-2xl border-2 border-dashed border-signal-500 px-10 py-8 text-center shadow-modal">
            <UploadCloud className="w-6 h-6 mx-auto text-signal-500" />
            <p className="mt-2 font-display text-[18px] font-semibold text-ink">Drop to upload</p>
            <p className="text-[12px] text-mute">into {placeLabel}</p>
          </div>
        </div>
      )}

      {adding && (
        <AddFilesModal
          initialMode={adding.mode}
          initialFiles={adding.files}
          clients={clients}
          defaultClientId={clientId || ''}
          folderId={here}
          placeLabel={placeLabel}
          onClose={() => setAdding(null)}
          onAdded={(added) => {
            toast.current(added.length === 1 ? `${added[0].name} added` : `${added.length} files added`, 'success');
            load();
          }}
        />
      )}
      {editing && (
        <EditFileModal
          file={editing}
          clients={clients}
          canMove={user?.role !== 'employee'}
          onClose={() => setEditing(null)}
          onSaved={() => load()}
        />
      )}
      {previewing && <FilePreviewModal file={previewing} onClose={() => setPreviewing(null)} />}
      {naming && (
        <FolderNameModal
          folder={naming.folder}
          placeLabel={placeLabel}
          onClose={() => setNaming(null)}
          onSave={async (name) => {
            if (naming.folder) await fileService.updateFolder(naming.folder.id, { name });
            else await fileService.createFolder({ name, clientId: clientId || 'none', parentId: here });
            toast.current(naming.folder ? 'Folder renamed' : `${name} created`, 'success');
            setNaming(null);
            load();
          }}
        />
      )}
      {moving && (
        <MoveModal
          moving={moving}
          clientId={clientId}
          spaceName={data?.space?.name}
          onClose={() => setMoving(null)}
          onMove={async (targetId) => {
            if (moving.type === 'file') await moveFileTo(moving.item, targetId);
            else await moveFolderTo(moving.item, targetId);
            setMoving(null);
          }}
        />
      )}
    </div>
  );
};

// ---------- Small pieces ----------

const ErrorBox = ({ message, action }) => (
  <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded flex items-center gap-2" role="alert">
    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
    <span className="flex-1">{message}</span>
    {action}
  </div>
);

const Modal = ({ title, onClose, children }) => {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl w-full max-w-md shadow-modal max-h-[85vh] flex flex-col" role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 className="font-display text-[18px] font-semibold text-ink">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
};

const FolderNameModal = ({ folder, placeLabel, onClose, onSave }) => {
  const [name, setName] = useState(folder?.name || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return setError('Give the folder a name.');
    setBusy(true);
    setError('');
    try {
      await onSave(name.trim());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal title={folder ? 'Rename folder' : 'New folder'} onClose={onClose}>
      <form onSubmit={submit} className="px-5 py-4 space-y-3 text-xs">
        {!folder && <p className="text-mute">In <span className="text-ink font-medium">{placeLabel}</span></p>}
        {error && <ErrorBox message={error} />}
        <div>
          <label htmlFor="folder-name" className="block eyebrow mb-1.5">Folder name</label>
          <input
            id="folder-name"
            autoFocus
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Raw footage"
            className="w-full text-[13px] px-3 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink"
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-line">Cancel</button>
          <button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : folder ? 'Rename' : 'Create folder'}</button>
        </div>
      </form>
    </Modal>
  );
};

// Pick a folder of the same client (files and folders move within a client).
const MoveModal = ({ moving, clientId, spaceName, onClose, onMove }) => {
  const [folders, setFolders] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fileService.tree(clientId).then((r) => setFolders(r.folders || [])).catch((err) => setError(err.message));
  }, [clientId]);

  // Flatten the tree in order, with depth for indenting. A folder being moved
  // can't go into itself or anything inside it.
  const rows = useMemo(() => {
    if (!folders) return [];
    const kids = new Map();
    folders.forEach((f) => {
      const key = f.parentId || 'root';
      if (!kids.has(key)) kids.set(key, []);
      kids.get(key).push(f);
    });
    const out = [];
    const walk = (parent, depth, blocked) => {
      (kids.get(parent) || []).forEach((f) => {
        const isBlocked = blocked || (moving.type === 'folder' && f.id === moving.item.id);
        out.push({ ...f, depth, blocked: isBlocked });
        walk(f.id, depth + 1, isBlocked);
      });
    };
    walk('root', 1, false);
    return out;
  }, [folders, moving]);

  const current = moving.type === 'file' ? moving.item.folderId || null : moving.item.parentId || null;
  const pick = async (id) => {
    setBusy(true);
    try { await onMove(id); } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <Modal title={`Move “${moving.item.name}”`} onClose={onClose}>
      <div className="px-3 py-3 overflow-y-auto text-[13px]">
        {error && <div className="px-2 pb-2"><ErrorBox message={error} /></div>}
        {!folders && !error && <div className="eyebrow p-4 text-center">Loading folders</div>}
        {folders && (
          <ul>
            {[{ id: null, name: `${spaceName} (top level)`, depth: 0 }, ...rows].map((f) => {
              const here = (f.id || null) === current;
              const disabled = busy || here || f.blocked;
              return (
                <li key={f.id || 'root'}>
                  <button
                    disabled={disabled}
                    onClick={() => pick(f.id)}
                    style={{ paddingLeft: 8 + f.depth * 16 }}
                    className="w-full flex items-center gap-2 pr-2 py-1.5 rounded-md text-left hover:bg-paper-2 disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    <Folder className="w-4 h-4 text-[#C9A96E] shrink-0" aria-hidden="true" />
                    <span className="truncate flex-1">{f.name}</span>
                    {here && <span className="text-[11px] text-mute">Current</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="px-2 pt-3 text-[11px] text-mute">To move a file to another client, use Edit.</p>
      </div>
    </Modal>
  );
};

const IconButton = ({ label, onClick, icon: Icon, danger = false, className = '' }) => (
  <button
    onClick={onClick}
    aria-label={label}
    title={label.split(' ')[0]}
    className={`inline-flex p-1.5 rounded-md text-mute transition ${danger ? 'hover:bg-signal-50 hover:text-signal-600' : 'hover:bg-paper-2 hover:text-ink'} ${className}`}
  >
    <Icon className="w-3.5 h-3.5" />
  </button>
);

export default FilesPage;
