import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { format, formatDistanceToNowStrict } from 'date-fns';
import {
  Check, ChevronRight, Download, ExternalLink, Folder, FolderInput, FolderOpen, FolderPlus, LayoutGrid,
  Link2, List, Maximize2, Pencil, Plus, RotateCw, Search, Trash2, Upload, X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import fileService, { formatFileSize } from '../../services/fileService';
import clientService from '../../services/clientService';
import AddFilesModal from '../../components/files/AddFilesModal';
import EditFileModal from '../../components/files/EditFileModal';
import FilePreviewModal from '../../components/files/FilePreviewModal';
import FileThumb from '../../components/files/FileThumb';
import FolderTree, { childrenOf } from '../../components/files/FolderTree';
import { CARD_GRID, COVER_GRID, CoverCard, CoverSkeleton, FolderCard, GroupHead, MediaPage, ToolMenu } from '../../components/media/cards';
import { coversOf, hasPicture } from '../../components/clients/clientCovers';
import EmptyState from '../../components/common/EmptyState';
import { DropMenu } from '../../components/ui/menu';
import { Dialog, confirmDialog } from '../../components/ui/dialog';
import SlideTabs from '../../components/ui/tabs';
import { ACCEPT_ATTR, FileTile, categoryLabel, fileKind, guessCategory, kindKey, linkProvider, previewType } from '../../components/files/fileUtils';

// Files work like a project in a video tool: one card per client (plus General
// for the agency's own files). Open a card to see its folders and files;
// folders can hold subfolders. The whole team shares the same library.
//
// URL: /files                       the client cards
//      /files?client=<id|none>      the top of one client
//      /files?client=..&folder=<id> inside a folder

const SORTS = {
  newest: ['Newest first', (a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt)],
  name: ['Name, A to Z', (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })],
  size: ['Largest first', (a, b) => (b.size || 0) - (a.size || 0)]
};
const DRAG_TYPE = 'application/x-velnox-file';
const VIEW_KEY = 'velnox_files_view';
const SORT_NAMES = { newest: 'newest first', name: 'name', size: 'size' };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const sizeOf = (f) => (f.kind === 'link' ? linkProvider(f.url) : formatFileSize(f.size));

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

const SearchField = ({ value, onChange, label, className = '' }) => (
  <div className={`relative ${className}`}>
    <Search className="w-4 h-4 text-mute absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label}
      className="field !rounded-full !pl-10 [&::-webkit-search-cancel-button]:hidden" />
    {value && <button type="button" onClick={() => onChange('')} aria-label="Clear search" className="absolute right-1 top-1/2 -translate-y-1/2 btn-icon !w-8 !h-8"><X className="w-4 h-4" /></button>}
  </div>
);

const Problem = ({ message, action }) => (
  <div className="p-4 rounded-xl border border-bad/30 flex flex-wrap items-center justify-between gap-3" role="alert">
    <p className="text-body text-ink">{message}</p>{action}
  </div>
);

// ---------- The client cards ----------

const SPACE_SORTS = { recent: 'last change', name: 'name', files: 'most files' };
const sortSpaces = {
  recent: (a, b) => new Date(b.lastAt || 0) - new Date(a.lastAt || 0),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  files: (a, b) => b.files - a.files
};

const SpacesView = ({ go }) => {
  const [spaces, setSpaces] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [allFiles, setAllFiles] = useState(null);

  const load = useCallback(() => {
    setError('');
    fileService.spaces().then((r) => setSpaces(r.spaces || [])).catch((err) => setError(err.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  const [sort, setSort] = useState('recent');

  // Every file: for the picture on each card, and so search finds files too.
  useEffect(() => { fileService.list().then((r) => setAllFiles(r.files || [])).catch(() => setAllFiles([])); }, []);
  const covers = useMemo(() => coversOf(allFiles), [allFiles]);

  const q = query.trim().toLowerCase();
  const shown = (spaces || []).filter((s) => !q || s.name.toLowerCase().includes(q)).sort(sortSpaces[sort]);
  const matches = q && allFiles
    ? allFiles.filter((f) => [f.name, f.clientName, f.taskTitle, f.uploadedByName].some((v) => v && v.toLowerCase().includes(q))).slice(0, 50)
    : [];

  return (
    <MediaPage title="Files" tools={(
      <>
        <SearchField value={query} onChange={setQuery} label="Search clients and files" className="flex-1 max-w-sm" />
        <ToolMenu lead="Sorted by" options={SPACE_SORTS} value={sort} onChange={setSort} align="right" />
      </>
    )}>
      <div className="pt-1">
        {error && <Problem message={error} action={<button type="button" onClick={load} className="btn-line btn-sm">Try again</button>} />}
        <ul className={COVER_GRID} aria-label="Clients">
          {!spaces && !error && <CoverSkeleton />}
          {shown.map((s) => {
            const cover = covers.get(s.clientId || 'none');
            return (
              <CoverCard key={s.clientId || 'general'} onClick={() => go({ client: s.clientId || 'none' })} name={s.name}
                sub={`${s.files || s.folders ? `${plural(s.files, 'file')}, ${plural(s.folders, 'folder')}` : 'Empty'}${s.status === 'archived' ? ', archived' : ''}`}
                foot={s.lastAt ? `Updated ${formatDistanceToNowStrict(new Date(s.lastAt))} ago` : 'Nothing added yet'}
                image={cover && <FileThumb file={cover} fit="object-cover" className="!absolute inset-0" />} />
            );
          })}
        </ul>
        {spaces && q && !shown.length && !matches.length && allFiles && <EmptyState icon={Search} title="Nothing matches" description="Try part of a file, client or task name." />}
        {matches.length > 0 && (
          <section className="mt-8">
            <h2 className="text-section font-semibold">Files</h2>
            <ul className="mt-2 -mx-3">
              {matches.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => go({ client: f.clientId || 'none', folder: f.folderId })} className="w-full flex items-center gap-3 px-3 min-h-[56px] text-left rounded-lg hover:bg-mist">
                    <FileTile file={f} />
                    <span className="min-w-0"><span className="block truncate text-read font-semibold">{f.name}</span><span className="block truncate text-small text-mute">{f.clientName || 'General'}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </MediaPage>
  );
};

// ---------- Inside a client or folder ----------

const useWide = (query) => {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const change = () => setOn(m.matches);
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, [query]);
  return on;
};

const FolderView = ({ clientParam, folderId, go }) => {
  const { user } = useAuth();
  const { showToast } = useNotifications();
  const toast = useRef(showToast);
  toast.current = showToast;
  const roomy = useWide('(min-width: 1280px)');

  const [data, setData] = useState(null); // { space, folder, path, folders, files }
  const [tree, setTree] = useState([]);
  const [library, setLibrary] = useState([]); // the client's files, for the pictures on folders
  const [shut, setShut] = useState({});       // folded groups
  const [error, setError] = useState('');
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [view, setViewState] = useState(() => { try { return localStorage.getItem(VIEW_KEY) || 'grid'; } catch { return 'grid'; } });
  const setView = (v) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private window */ } };
  const [picked, setPicked] = useState([]);         // ids of selected files
  const [showInfo, setShowInfo] = useState(false);  // details open (one file)
  const lastPick = useRef(null);
  const [linking, setLinking] = useState(false);
  const [editing, setEditing] = useState(null);
  const [previewing, setPreviewing] = useState(null);
  const [moving, setMoving] = useState(null);       // { files: [], folder }
  const [naming, setNaming] = useState(null);       // { folder? } new or rename
  const [dropTarget, setDropTarget] = useState(null);
  const [leaving, setLeaving] = useState([]);       // files on their way into a folder
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState([]);
  const dragDepth = useRef(0);
  const chooser = useRef(null);
  const place = `${clientParam}/${folderId || ''}`;
  const placeRef = useRef(place);
  placeRef.current = place;

  const load = useCallback(async () => {
    const asked = placeRef.current;
    try {
      const id = clientParam === 'none' ? null : clientParam;
      const res = await fileService.browse({ clientId: id, folderId });
      if (asked !== placeRef.current) return;
      setData(res);
      setError('');
      fileService.tree(res.space.clientId).then((r) => setTree(r.folders || [])).catch(() => {});
      fileService.list({ clientId: res.space.clientId || 'none' }).then((r) => setLibrary(r.files || [])).catch(() => {});
    } catch (err) {
      if (asked === placeRef.current) setError(err.message || 'This folder did not open.');
    }
  }, [clientParam, folderId]);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => { setData(null); setPicked([]); setShowInfo(false); setSearch(''); load(); }, [load]);
  useEffect(() => {
    if (user?.role === 'employee') return; // only leads can move files between clients
    clientService.getClients().then((r) => setClients((r.clients || []).filter((c) => c.status !== 'archived'))).catch(() => {});
  }, [user?.role]);

  const clientId = data?.space?.clientId ?? null;
  const here = data?.folder?.id || null;
  const placeLabel = data ? [data.space.name, ...data.path.map((p) => p.name)].join(' / ') : '';
  const nameOf = (id) => (id ? [...tree, ...(data?.folders || [])].find((f) => f.id === id)?.name || 'the folder' : data?.space?.name);

  const q = search.trim().toLowerCase();
  const folders = (data?.folders || []).filter((d) => !q || d.name.toLowerCase().includes(q));
  const files = useMemo(() => (data?.files || [])
    .filter((f) => !q || [f.name, f.taskTitle, f.uploadedByName].some((v) => v && v.toLowerCase().includes(q)))
    .sort(SORTS[sort][1]), [data, q, sort]);
  // The newest pictures inside each folder, its subfolders included.
  const insides = useMemo(() => {
    const up = new Map(tree.map((f) => [f.id, f.parentId || null]));
    const out = new Map();
    library.filter((f) => f.folderId && hasPicture(f)).forEach((f) => {
      for (let id = f.folderId, i = 0; id && i < 30; id = up.get(id), i += 1) {
        if (!out.has(id)) out.set(id, []);
        if (out.get(id).length < 3) out.get(id).push(f);
      }
    });
    return out;
  }, [library, tree]);
  const bytes = files.reduce((n, f) => n + (f.kind === 'link' ? 0 : f.size || 0), 0);
  const chosen = files.filter((f) => picked.includes(f.id));
  const one = showInfo && chosen.length === 1 ? chosen[0] : null;

  // ---------- Selecting ----------
  const pick = (file, e, viaBox = false) => {
    if (e.shiftKey && lastPick.current) {
      const a = files.findIndex((f) => f.id === lastPick.current);
      const b = files.findIndex((f) => f.id === file.id);
      if (a >= 0) { setPicked(files.slice(Math.min(a, b), Math.max(a, b) + 1).map((f) => f.id)); setShowInfo(false); return; }
    }
    lastPick.current = file.id;
    if (viaBox || e.ctrlKey || e.metaKey) {
      setPicked((cur) => (cur.includes(file.id) ? cur.filter((x) => x !== file.id) : [...cur, file.id]));
      setShowInfo(false);
    } else {
      setPicked([file.id]);
      setShowInfo(true);
    }
  };
  const clearPick = () => { setPicked([]); setShowInfo(false); };
  const busyElsewhere = linking || editing || previewing || moving || naming;
  useEffect(() => {
    const onKey = (e) => {
      if (busyElsewhere || e.target.closest?.('input, textarea, select, [role="menu"], [role="dialog"]')) return;
      if (e.key === 'Escape' && picked.length) clearPick();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && files.length) { e.preventDefault(); setPicked(files.map((f) => f.id)); setShowInfo(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const openFile = (file) => {
    if (previewType(file)) setPreviewing(file);
    else fileService.open(file.url, file.name).catch((err) => toast.current(err.message, 'error'));
  };
  const previewable = files.filter(previewType);
  const step = (d) => setPreviewing((cur) => {
    const at = previewable.findIndex((f) => f.id === cur?.id);
    return previewable[(at + d + previewable.length) % previewable.length] || cur;
  });
  const download = async (list) => {
    for (const f of list) {
      try { await fileService.download(f.url, f.name); } catch (err) { toast.current(err.message, 'error'); }
    }
  };

  // ---------- Changing things: shown at once, put back if the server says no ----------
  const removeFiles = async (list) => {
    const mine = list.filter((f) => f.canEdit);
    if (!mine.length) return;
    const uploadsIn = mine.filter((f) => f.kind !== 'link').length;
    const tasks = mine.filter((f) => f.taskId);
    const body = [
      uploadsIn ? `${uploadsIn === 1 ? 'The uploaded file is' : `${uploadsIn} uploaded files are`} deleted. The owner can bring ${uploadsIn === 1 ? 'it' : 'them'} back for 7 days.` : '',
      mine.length > uploadsIn ? 'Links are removed here; what they point to stays where it is.' : '',
      tasks.length ? `${tasks.length === 1 ? `It also comes off the task “${tasks[0].taskTitle}”` : `${tasks.length} of them also come off their tasks`}.` : ''
    ].filter(Boolean).join(' ');
    if (!(await confirmDialog({ title: mine.length === 1 ? `Delete ${mine[0].name}?` : `Delete ${mine.length} files?`, body, action: 'Delete', danger: true }))) return;
    const ids = mine.map((f) => f.id);
    setData((d) => ({ ...d, files: d.files.filter((f) => !ids.includes(f.id)) }));
    clearPick();
    const results = await Promise.allSettled(ids.map((id) => fileService.deleteFile(id)));
    const failed = results.find((r) => r.status === 'rejected');
    toast.current(failed ? failed.reason.message : mine.length === 1 ? `${mine[0].name} deleted` : `${mine.length} files deleted`, failed ? 'error' : 'success');
    load();
  };

  const removeFolder = async (d) => {
    const inside = (d.fileCount || 0) + (d.folderCount || 0);
    if (!(await confirmDialog({ title: `Remove the folder ${d.name}?`, body: inside ? 'Everything inside moves up one level. No files are deleted.' : 'It is empty, so nothing else changes.', action: 'Remove folder' }))) return;
    try {
      const res = await fileService.deleteFolder(d.id);
      toast.current(res.message, 'success');
    } catch (err) {
      toast.current(err.message, 'error');
    }
    load();
  };

  const moveFiles = async (list, targetId) => {
    const mine = list.filter((f) => f.canEdit && (f.folderId || null) !== (targetId || null));
    if (!mine.length) {
      if (list.some((f) => !f.canEdit)) toast.current('Only the owner or the person who added a file can move it.', 'error');
      return;
    }
    const send = (f, to) => fileService.update(f.id, { folderId: to || null, ...(to ? {} : { clientId }) });
    const ids = mine.map((f) => f.id);
    setLeaving(ids);
    clearPick();
    await new Promise((r) => { setTimeout(r, 170); });
    setLeaving([]);
    setData((d) => d && ({
      ...d,
      files: d.files.filter((f) => !ids.includes(f.id)),
      folders: d.folders.map((x) => (x.id === targetId ? { ...x, fileCount: (x.fileCount || 0) + ids.length } : x))
    }));
    const results = await Promise.allSettled(mine.map((f) => send(f, targetId)));
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) toast.current(failed.reason.message, 'error');
    else {
      toast.current(`${mine.length === 1 ? mine[0].name : `${mine.length} files`} moved to ${nameOf(targetId)}`, 'success', {
        label: 'Undo',
        onClick: async () => {
          const back = await Promise.allSettled(mine.map((f) => send(f, f.folderId)));
          if (back.some((r) => r.status === 'rejected')) toast.current('Some files could not be moved back.', 'error');
          loadRef.current();
        }
      });
    }
    loadRef.current();
  };

  const moveFolder = async (d, targetId) => {
    if (d.id === targetId || (d.parentId || null) === (targetId || null)) return;
    try {
      await fileService.updateFolder(d.id, { parentId: targetId || null });
      toast.current(`${d.name} moved to ${nameOf(targetId)}`, 'success', {
        label: 'Undo',
        onClick: () => fileService.updateFolder(d.id, { parentId: d.parentId || null }).catch((err) => toast.current(err.message, 'error')).then(() => loadRef.current())
      });
    } catch (err) {
      toast.current(err.message, 'error');
    }
    load();
  };

  // ---------- Uploading: each file shows its progress on its own card ----------
  const patchUpload = (key, change) => setUploads((cur) => cur.map((u) => (u.key === key ? { ...u, ...change } : u)));
  const sendUpload = async (u) => {
    patchUpload(u.key, { error: '', progress: 0 });
    try {
      await fileService.upload(u.file, {
        clientId: u.clientId || undefined, folderId: u.folderId || undefined, category: guessCategory(u.file.name),
        onProgress: (p) => patchUpload(u.key, { progress: p })
      });
      if (placeRef.current === u.place) await loadRef.current();
      setUploads((cur) => cur.filter((x) => x.key !== u.key));
      return true;
    } catch (err) {
      patchUpload(u.key, { error: err.message });
      return false;
    }
  };
  const upload = async (list) => {
    const jobs = Array.from(list || []).map((file, i) => ({ key: `${Date.now()}-${i}-${file.name}`, file, progress: 0, error: '', place, clientId, folderId: here }));
    if (!jobs.length) return;
    setUploads((cur) => [...cur, ...jobs]);
    const waiting = [...jobs];
    let done = 0;
    await Promise.all([0, 1].map(async () => { while (waiting.length) if (await sendUpload(waiting.shift())) done += 1; }));
    if (done) toast.current(done === 1 && jobs.length === 1 ? `${jobs[0].file.name} added` : `${plural(done, 'file')} added`, 'success');
  };
  const uploadsHere = uploads.filter((u) => u.place === place);

  // ---------- Dragging ----------
  const onDragStart = (e, item) => {
    const ids = item.type === 'file' && picked.includes(item.id) ? picked : [item.id];
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ type: item.type, ids }));
    e.dataTransfer.effectAllowed = 'move';
    const ghost = document.createElement('div');
    ghost.className = 'fixed -top-40 left-0 px-4 h-10 flex items-center rounded-full bg-purple text-white text-body font-semibold max-w-[260px] truncate';
    ghost.textContent = ids.length > 1 ? `${ids.length} files` : item.name;
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, 16, 20);
    setTimeout(() => ghost.remove(), 0);
  };
  // Drop files or folders on a folder, a tree row or a breadcrumb to move them.
  const dropProps = (targetId) => ({
    onDragOver: (e) => {
      if (!Array.from(e.dataTransfer.types).includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropTarget(targetId || 'root');
    },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropTarget(null); },
    onDrop: (e) => {
      const raw = e.dataTransfer.getData(DRAG_TYPE);
      if (!raw) return;
      e.preventDefault();
      e.stopPropagation();
      setDropTarget(null);
      const { type, ids } = JSON.parse(raw);
      if (type === 'file') moveFiles(data.files.filter((f) => ids.includes(f.id)), targetId);
      else {
        const d = [...data.folders, ...tree].find((x) => x.id === ids[0]);
        if (d) moveFolder(d, targetId);
      }
    }
  });
  const hasOsFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  const pageDrop = busyElsewhere || !data ? {} : {
    onDragEnter: (e) => { if (!hasOsFiles(e)) return; dragDepth.current += 1; setDragging(true); },
    onDragLeave: () => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); },
    onDragOver: (e) => { if (hasOsFiles(e)) e.preventDefault(); },
    onDrop: (e) => {
      if (!hasOsFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      upload(e.dataTransfer.files);
    }
  };

  const crumbs = data ? [{ id: null, name: data.space.name }, ...data.path.map((p) => ({ id: p.id, name: p.name }))] : [];
  const fileMenu = (f) => [
    previewType(f) && { label: 'Open', icon: Maximize2, onClick: () => setPreviewing(f) },
    f.kind === 'link'
      ? { label: 'Open link', icon: ExternalLink, onClick: () => fileService.open(f.url) }
      : { label: 'Download', icon: Download, onClick: () => download([f]) },
    f.canEdit && { label: 'Move', icon: FolderInput, onClick: () => setMoving({ files: [f] }) },
    f.canEdit && { label: 'Rename or edit', icon: Pencil, onClick: () => setEditing(f) },
    f.canEdit && 'line',
    f.canEdit && { label: 'Delete', icon: Trash2, danger: true, onClick: () => removeFiles([f]) }
  ];
  const cardProps = (f) => ({
    file: f, selected: picked.includes(f.id), choosing: picked.length > 1 || (picked.length === 1 && !showInfo), leaving: leaving.includes(f.id),
    onPick: pick, onOpen: openFile, menu: fileMenu(f), you: user?.id,
    drag: { draggable: true, onDragStart: (e) => onDragStart(e, { type: 'file', id: f.id, name: f.name }) }
  });
  const details = one && <FileDetails file={one} you={user?.id} onOpen={openFile} onDownload={(f) => download([f])} menu={fileMenu(one)} />;

  const page = (
    <MediaPage className="flex-1 min-w-0" title={crumbs.at(-1)?.name || (error ? 'Files' : '\u00a0')}
      side={data && <FolderTree spaceName={data.space.name} folders={tree} path={data.path} here={here} dropTarget={dropTarget} dropProps={dropProps}
        onGo={(id) => go({ client: clientParam, folder: id })} onAll={() => go({})} />}
      path={(
        <nav aria-label="Folder path" className="flex items-center flex-wrap text-body -ml-1.5">
          <button type="button" onClick={() => go({})} className="px-1.5 min-h-8 rounded text-mute hover:text-ink">All clients</button>
          {crumbs.slice(0, -1).map((c) => (
            <React.Fragment key={c.id || 'top'}>
              <ChevronRight className="w-3.5 h-3.5 text-faint" aria-hidden="true" />
              <button type="button" onClick={() => go({ client: clientParam, folder: c.id })} {...dropProps(c.id)}
                className={`px-1.5 min-h-8 rounded transition-colors ${dropTarget === (c.id || 'root') ? 'bg-purple text-white' : 'text-mute hover:text-ink'}`}>{c.name}</button>
            </React.Fragment>
          ))}
        </nav>
      )}
      actions={(
        <>
          <DropMenu label="New folder or link" trigger={<button type="button" disabled={!data} className="btn-line max-sm:!w-11 max-sm:!px-0" aria-label="New folder or link"><Plus className="w-4 h-4" /><span className="max-sm:hidden">New</span></button>} items={[
            { label: 'New folder', icon: FolderPlus, onClick: () => setNaming({}) },
            { label: 'Add a link', hint: 'Drive, Dropbox, Frame.io', icon: Link2, onClick: () => setLinking(true) }
          ]} />
          <button type="button" disabled={!data} onClick={() => chooser.current.click()} className="btn-ink"><Upload className="w-4 h-4" /> Upload</button>
          <input ref={chooser} type="file" multiple accept={ACCEPT_ATTR} className="hidden" aria-hidden="true" tabIndex={-1} onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
        </>
      )}
      tools={(
        <>
          <SlideTabs look="pill" label="View" value={view} onChange={setView} tabs={[{ id: 'grid', name: 'Grid', icon: LayoutGrid }, { id: 'list', name: 'List', icon: List }]} />
          <ToolMenu lead="Sorted by" options={SORT_NAMES} value={sort} onChange={setSort} />
          <SearchField value={search} onChange={setSearch} label="Search this folder" className="ml-auto flex-1 max-w-[280px]" />
        </>
      )}
      bodyProps={{ onClick: (e) => { if (e.target === e.currentTarget) clearPick(); } }}>
          {error && <Problem message={error} action={<button type="button" onClick={() => go({})} className="btn-line btn-sm">Back to all clients</button>} />}
          {!data && !error && <div className={`${CARD_GRID} animate-pulse`} aria-label="Loading files">{[...Array(8)].map((_, i) => <div key={i} className="aspect-[4/5] rounded-xl bg-ink-3" />)}</div>}

          {folders.length > 0 && (
            <section className="mb-6">
              <GroupHead title={plural(folders.length, 'folder')} open={!shut.folders} onToggle={() => setShut((x) => ({ ...x, folders: !x.folders }))} />
              {!shut.folders && (
                <ul className={`${CARD_GRID} mt-1`} aria-label="Folders">
                  {folders.map((d) => (
                    <FolderCard key={d.id} name={d.name} target={dropTarget === d.id} onClick={() => go({ client: clientParam, folder: d.id })}
                      count={d.fileCount || d.folderCount ? [d.fileCount && plural(d.fileCount, 'file'), d.folderCount && plural(d.folderCount, 'folder')].filter(Boolean).join(', ') : 'Empty'}
                      previews={(insides.get(d.id) || []).map((f) => <FileThumb key={f.id} file={f} fit="object-cover" />)}
                      draggable={d.canEdit} onDragStart={(e) => onDragStart(e, { type: 'folder', id: d.id, name: d.name })} {...dropProps(d.id)}
                      menu={d.canEdit && [
                        { label: 'Rename', icon: Pencil, onClick: () => setNaming({ folder: d }) },
                        { label: 'Move', icon: FolderInput, onClick: () => setMoving({ folder: d }) },
                        'line',
                        { label: 'Remove', icon: Trash2, danger: true, onClick: () => removeFolder(d) }
                      ]} />
                  ))}
                </ul>
              )}
            </section>
          )}

          {(files.length > 0 || uploadsHere.length > 0) && (
            <GroupHead title={plural(files.length, 'file')} note={bytes ? formatFileSize(bytes) : ''} open={!shut.files} onToggle={() => setShut((x) => ({ ...x, files: !x.files }))}
              checkLabel="Select every file" checked={!files.length || !picked.length ? false : picked.length === files.length ? true : 'mixed'}
              onCheck={() => { setShowInfo(false); setPicked(picked.length === files.length ? [] : files.map((f) => f.id)); }} />
          )}
          {!shut.files && (files.length > 0 || uploadsHere.length > 0) && (view === 'grid' ? (
            <ul className={`${CARD_GRID} mt-1`} aria-label="Files">
              {uploadsHere.map((u) => <UploadCard key={u.key} upload={u} onRetry={() => sendUpload(u)} onDrop={() => setUploads((cur) => cur.filter((x) => x.key !== u.key))} />)}
              {files.map((f) => <FileCard key={f.id} {...cardProps(f)} />)}
            </ul>
          ) : (
            <ul className="-mx-2" aria-label="Files">
              {uploadsHere.map((u) => <UploadCard key={u.key} row upload={u} onRetry={() => sendUpload(u)} onDrop={() => setUploads((cur) => cur.filter((x) => x.key !== u.key))} />)}
              {files.map((f) => <FileRow key={f.id} {...cardProps(f)} />)}
            </ul>
          ))}

          {data && !folders.length && !files.length && !uploadsHere.length && (q
            ? <EmptyState icon={Search} title="Nothing matches" description="Try another word, or search all clients." />
            : <EmptyState icon={FolderOpen} title="This folder is empty" description="Drop files here, or upload them. For big footage, add a Drive or Dropbox link." actionLabel="Upload files" onAction={() => chooser.current.click()} />)}
    </MediaPage>
  );

  return (
    <div className="lg:h-full flex relative" {...pageDrop}>
      {page}

      {details && (roomy ? (
        <aside className="w-[312px] shrink-0 bg-ink-2 border-l border-line overflow-y-auto animate-slide-in" aria-label={`Details of ${one.name}`}>
          <div className="h-14 pl-5 pr-2.5 flex items-center justify-between"><h2 className="text-read font-semibold">Details</h2><button type="button" onClick={clearPick} aria-label="Close details" className="btn-icon"><X className="w-[18px] h-[18px]" /></button></div>
          <div className="px-5 pb-6">{details}</div>
        </aside>
      ) : !busyElsewhere && <Dialog title="Details" onClose={clearPick}>{details}</Dialog>)}

      {chosen.length > 0 && !showInfo && (
        <div className="dark fixed lg:absolute z-30 left-1/2 -translate-x-1/2 bottom-[calc(72px+env(safe-area-inset-bottom))] lg:bottom-6">
          <div role="toolbar" aria-label="Selected files" className="flex items-center gap-1 h-14 pl-5 pr-2 rounded-full bg-ink-4 text-white shadow-modal animate-slide-up whitespace-nowrap">
            <span className="text-body font-semibold mr-2" aria-live="polite">{chosen.length} <span className="max-sm:hidden">selected</span></span>
            {[
              chosen.some((f) => f.canEdit) && [FolderInput, 'Move', () => setMoving({ files: chosen })],
              chosen.some((f) => f.kind !== 'link') && [Download, 'Download', () => download(chosen.filter((f) => f.kind !== 'link'))],
              chosen.some((f) => f.canEdit) && [Trash2, 'Delete', () => removeFiles(chosen)]
            ].filter(Boolean).map(([Icon, label, act]) => (
              <button key={label} type="button" onClick={act} className="h-11 px-3 rounded-full text-body font-semibold inline-flex items-center gap-2 hover:bg-white/10"><Icon className="w-4 h-4" aria-hidden="true" /> <span className="max-[400px]:sr-only">{label}</span></button>
            ))}
            <button type="button" onClick={clearPick} aria-label="Clear selection" className="btn-icon"><X className="w-[18px] h-[18px]" /></button>
          </div>
        </div>
      )}

      {dragging && (
        <div className="absolute inset-2 z-40 pointer-events-none rounded-2xl border-2 border-dashed border-purple bg-purple-soft/95 flex flex-col items-center justify-center text-center animate-fade-in">
          <Upload className="w-8 h-8 text-purple" aria-hidden="true" />
          <p className="mt-3 text-title font-semibold text-ink tracking-[-0.025em]">Drop to add to {crumbs.at(-1)?.name}</p>
        </div>
      )}

      {linking && (
        <AddFilesModal initialMode="link" clients={clients} defaultClientId={clientId || ''} folderId={here} placeLabel={placeLabel}
          onClose={() => setLinking(false)}
          onAdded={(added) => { toast.current(added.length === 1 ? `${added[0].name} added` : `${added.length} files added`, 'success'); load(); }} />
      )}
      {editing && <EditFileModal file={editing} clients={clients} canMove={user?.role !== 'employee'} onClose={() => setEditing(null)} onSaved={load} />}
      {previewing && createPortal(<FilePreviewModal file={previewing} onClose={() => setPreviewing(null)} onStep={previewable.length > 1 ? step : undefined} />, document.body)}
      {naming && (
        <FolderNameModal folder={naming.folder} placeLabel={placeLabel} onClose={() => setNaming(null)}
          onSave={async (name) => {
            if (naming.folder) await fileService.updateFolder(naming.folder.id, { name });
            else await fileService.createFolder({ name, clientId: clientId || 'none', parentId: here });
            toast.current(naming.folder ? 'Folder renamed' : `${name} created`, 'success');
            setNaming(null);
            load();
          }} />
      )}
      {moving && (
        <MoveModal moving={moving} folders={tree} here={here} spaceName={data?.space?.name} onClose={() => setMoving(null)}
          onMove={(targetId) => { if (moving.folder) moveFolder(moving.folder, targetId); else moveFiles(moving.files, targetId); setMoving(null); }} />
      )}
    </div>
  );
};

// ---------- One file ----------

const PickBox = ({ file, selected, choosing, onPick, className = '' }) => (
  <button type="button" role="checkbox" aria-checked={selected} aria-label={`Select ${file.name}`} onClick={(e) => { e.stopPropagation(); onPick(file, e, true); }}
    className={`w-9 h-9 pointer-coarse:w-11 pointer-coarse:h-11 flex items-center justify-center rounded-lg transition-opacity ${selected || choosing ? '' : 'pointer-fine:opacity-0 group-hover:opacity-100 focus-visible:opacity-100'} ${className}`}>
    <span className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors ${selected ? 'bg-purple border-purple text-white' : 'bg-black/45 border-white/60'}`}>{selected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}</span>
  </button>
);

// Click shows details, double click or Space opens.
const mainProps = ({ file, onPick, onOpen, selected }) => ({
  type: 'button',
  'aria-current': selected || undefined,
  onClick: (e) => onPick(file, e),
  onDoubleClick: () => onOpen(file),
  onKeyDown: (e) => { if (e.key === ' ') { e.preventDefault(); onOpen(file); } },
  onKeyUp: (e) => { if (e.key === ' ') e.preventDefault(); }
});

const FileCard = (p) => {
  const { file, selected, choosing, leaving, onPick, menu, drag } = p;
  return (
    <li {...drag} className={`group relative rounded-xl p-1.5 transition-[transform,opacity,background-color,box-shadow] duration-150 ${selected ? 'bg-ink-4 ring-2 ring-purple-bright' : 'bg-ink-3 hover:bg-ink-4'} ${leaving ? 'scale-50 opacity-0' : ''}`}>
      <button {...mainProps(p)} className="block w-full text-left rounded-lg">
        <FileThumb file={file} className="aspect-square rounded-lg" />
        <span className="block px-2 pt-2.5 truncate text-body font-semibold text-ink">{file.name}</span>
        <span className="flex items-center h-9 pointer-coarse:h-10 pl-2 pr-10 text-small text-mute"><span className="truncate">{[sizeOf(file), file.uploadedAt && format(new Date(file.uploadedAt), 'd MMM')].filter(Boolean).join(', ')}</span></span>
      </button>
      <PickBox file={file} selected={selected} choosing={choosing} onPick={onPick} className="absolute top-1.5 left-1.5" />
      <DropMenu label={`More for ${file.name}`} items={menu} width="w-48" side="top" className="!absolute right-1 bottom-1" />
    </li>
  );
};

const FileRow = (p) => {
  const { file, selected, choosing, leaving, onPick, menu, drag, you } = p;
  return (
    <li {...drag} className={`group flex items-center rounded-lg transition-[transform,opacity,background-color] duration-150 ${selected ? 'bg-purple-soft' : 'hover:bg-mist'} ${leaving ? 'scale-95 opacity-0' : ''}`}>
      <PickBox file={file} selected={selected} choosing={choosing} onPick={onPick} />
      <button {...mainProps(p)} className="flex-1 min-w-0 flex items-center gap-3 min-h-[56px] text-left rounded-lg">
        <FileThumb file={file} className="@container w-14 h-10 rounded-md shrink-0" />
        <span className="min-w-0 flex-1"><span className="block truncate text-body font-semibold">{file.name}</span><span className="@lg:hidden block truncate text-small text-mute">{sizeOf(file)}</span></span>
        <span className="hidden @4xl:block w-32 truncate text-body text-mute">{file.uploadedBy === you ? 'You' : file.uploadedByName || ''}</span>
        <span className="hidden @2xl:block w-24 text-body text-mute">{file.uploadedAt && format(new Date(file.uploadedAt), 'd MMM yyyy')}</span>
        <span className="num hidden @lg:block w-24 truncate text-body text-mute text-right">{sizeOf(file)}</span>
      </button>
      <DropMenu label={`More for ${file.name}`} items={menu} width="w-48" className="mx-1" />
    </li>
  );
};

const UploadCard = ({ upload, onRetry, onDrop, row }) => {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!upload.file.type.startsWith('image/')) return undefined;
    const u = URL.createObjectURL(upload.file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [upload.file]);
  const pct = Math.round(upload.progress * 100);
  return (
    <li className={row ? 'flex items-center gap-3 px-2 min-h-[56px]' : 'rounded-xl p-1.5 bg-ink-3'}>
      <div className={`relative overflow-hidden rounded-lg bg-mist ${row ? 'w-14 h-10 shrink-0' : 'aspect-square'}`}>
        {url && <img src={url} alt="" className="absolute inset-0 w-full h-full object-cover opacity-50" />}
        {!upload.error && <div className="absolute inset-x-2 bottom-2 h-1.5 rounded-full bg-ink/20 overflow-hidden" role="progressbar" aria-label={`Uploading ${upload.file.name}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-full w-full bg-purple origin-left transition-transform duration-150" style={{ transform: `scaleX(${upload.progress})` }} /></div>}
      </div>
      <div className={row ? 'min-w-0 flex-1' : 'px-2 pt-2.5 pb-2'}>
        <p className="truncate text-body font-semibold">{upload.file.name}</p>
        {upload.error ? (
          <>
            <p className="text-small text-bad" role="alert">{upload.error}</p>
            <div className="flex gap-1 -ml-2.5"><button type="button" onClick={onRetry} className="btn-quiet btn-sm !px-2.5"><RotateCw className="w-3.5 h-3.5" /> Try again</button><button type="button" onClick={onDrop} className="btn-quiet btn-sm !px-2.5">Dismiss</button></div>
          </>
        ) : <p className="num text-small text-mute">{pct < 100 ? `Uploading, ${pct}%` : 'Saving…'}</p>}
      </div>
    </li>
  );
};

const FileDetails = ({ file, you, onOpen, onDownload, menu }) => {
  const rows = [
    ['Kind', file.kind === 'link' ? `Link to ${linkProvider(file.url)}` : fileKind(file).label],
    file.kind !== 'link' && ['Size', formatFileSize(file.size)],
    ['Category', categoryLabel(file.category)],
    ['Added by', file.uploadedBy === you ? 'You' : file.uploadedByName],
    file.uploadedAt && ['Added', format(new Date(file.uploadedAt), 'd MMMM yyyy')]
  ].filter((r) => r && r[1]);
  const isLink = file.kind === 'link';
  return (
    <div key={file.id}>
      <button type="button" onClick={() => onOpen(file)} aria-label={`Open ${file.name}`} className="group relative block w-full rounded-xl">
        <FileThumb file={file} fit="object-contain" className="aspect-[4/3] rounded-xl ring-1 ring-line" />
      </button>
      <h3 className="mt-4 text-section font-semibold break-words">{file.name}</h3>
      <div className="mt-4 flex items-center gap-2">
        <button type="button" onClick={() => onOpen(file)} className="btn-line flex-1">{isLink ? <><ExternalLink className="w-4 h-4" /> Open link</> : previewType(file) ? <><Maximize2 className="w-4 h-4" /> Open</> : 'Open'}</button>
        {!isLink && <button type="button" onClick={() => onDownload(file)} className="btn-line flex-1"><Download className="w-4 h-4" /> Download</button>}
        <DropMenu label={`More for ${file.name}`} items={menu.filter((m) => !['Open', 'Open link', 'Download'].includes(m?.label))} width="w-48" />
      </div>
      <dl className="mt-5 space-y-3 text-body">
        {rows.map(([k, v]) => <div key={k} className="flex gap-3"><dt className="w-20 shrink-0 text-mute">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}
        {file.taskId && <div className="flex gap-3"><dt className="w-20 shrink-0 text-mute">Task</dt><dd className="min-w-0"><Link to={`/tasks?taskId=${file.taskId}`} className="font-semibold text-purple-deep hover:underline underline-offset-2">{file.taskTitle}</Link></dd></div>}
      </dl>
    </div>
  );
};

// ---------- Small windows ----------

const FolderNameModal = ({ folder, placeLabel, onClose, onSave }) => {
  const [name, setName] = useState(folder?.name || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError('Give the folder a name.'); return; }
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
    <Dialog title={folder ? 'Rename folder' : 'New folder'} onClose={onClose} width="max-w-sm">
      <form onSubmit={submit}>
        {!folder && <p className="text-body text-mute mb-3">In {placeLabel}</p>}
        <label htmlFor="folder-name" className="block text-body font-semibold mb-1.5">Name</label>
        <input id="folder-name" data-autofocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Raw footage" className="field" aria-invalid={!!error} />
        {error && <p className="mt-1.5 text-small text-bad" role="alert">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-line">Cancel</button>
          <button type="submit" disabled={busy} className="btn-ink">{busy ? 'Saving…' : folder ? 'Rename' : 'Create folder'}</button>
        </div>
      </form>
    </Dialog>
  );
};

// Pick a folder of the same client (files and folders move within a client).
const MoveModal = ({ moving, folders, here, spaceName, onClose, onMove }) => {
  // In tree order, with depth for indenting. A folder can't go into itself.
  const rows = useMemo(() => {
    const kids = childrenOf(folders);
    const out = [{ id: null, name: spaceName, depth: 0 }];
    const walk = (parent, depth, blocked) => (kids.get(parent) || []).forEach((f) => {
      const stop = blocked || f.id === moving.folder?.id;
      out.push({ ...f, depth, blocked: stop });
      walk(f.id, depth + 1, stop);
    });
    walk('root', 1, false);
    return out;
  }, [folders, moving, spaceName]);
  const what = moving.folder ? moving.folder.name : moving.files.length === 1 ? moving.files[0].name : `${moving.files.length} files`;
  return (
    <Dialog title={`Move ${what}`} onClose={onClose}>
      <ul className="-mx-2">
        {rows.map((f) => {
          const current = (f.id || null) === here;
          return (
            <li key={f.id || 'root'}>
              <button type="button" disabled={current || f.blocked} onClick={() => onMove(f.id)} style={{ paddingLeft: 10 + f.depth * 18 }} className="menu-item min-h-11 disabled:opacity-45 disabled:hover:bg-transparent">
                <Folder aria-hidden="true" /><span className="truncate flex-1">{f.name}</span>{current && <span className="text-small text-mute">It’s here now</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {!moving.folder && <p className="mt-3 text-small text-mute">To move a file to another client, choose Rename or edit.</p>}
    </Dialog>
  );
};

export default FilesPage;
