import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  UploadCloud, Link2, Search, Eye, Download, Pencil, Trash2, ExternalLink, FolderOpen, Building2, CheckSquare
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import fileService, { formatFileSize } from '../../services/fileService';
import clientService from '../../services/clientService';
import PageHeader from '../../components/common/PageHeader';
import AddFilesModal from '../../components/files/AddFilesModal';
import EditFileModal from '../../components/files/EditFileModal';
import FilePreviewModal from '../../components/files/FilePreviewModal';
import { FILE_CATEGORIES, FileTile, categoryLabel, linkProvider, previewType } from '../../components/files/fileUtils';

const SORTS = {
  newest: (a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  size: (a, b) => (b.size || 0) - (a.size || 0)
};

export const FilesPage = () => {
  const { user, isEmployee } = useAuth();
  const { showToast } = useNotifications();
  const toastRef = useRef(showToast);
  toastRef.current = showToast;
  const [params, setParams] = useSearchParams();

  const [files, setFiles] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [adding, setAdding] = useState(null); // { mode, files }
  const [editing, setEditing] = useState(null);
  const [previewing, setPreviewing] = useState(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const folder = params.get('client') || 'all'; // 'all' | 'none' | clientId
  const category = params.get('category') || 'all';
  const setParam = (key, value, fallback) => {
    const next = new URLSearchParams(params);
    if (!value || value === fallback) next.delete(key); else next.set(key, value);
    setParams(next, { replace: true });
  };

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [fileRes, clientRes] = await Promise.all([
        fileService.list(),
        isEmployee ? Promise.resolve({ clients: [] }) : clientService.getClients().catch(() => ({ clients: [] }))
      ]);
      setFiles(fileRes.files || []);
      setClients((clientRes.clients || []).filter((c) => c.status !== 'archived'));
    } catch (err) {
      setLoadError(err.message || 'Could not load files.');
    } finally {
      setLoading(false);
    }
  }, [isEmployee]);

  useEffect(() => { load(); }, [load]);

  // Folders: every client that has files or is current, plus "Agency".
  const folders = useMemo(() => {
    const counts = new Map();
    files.forEach((f) => counts.set(f.clientId || 'none', (counts.get(f.clientId || 'none') || 0) + 1));
    const named = new Map(clients.map((c) => [c.id, c.name]));
    files.forEach((f) => f.clientId && !named.has(f.clientId) && named.set(f.clientId, f.clientName || 'Client'));
    const list = [...named].map(([id, name]) => ({ id, name, count: counts.get(id) || 0 }))
      .filter((f) => !isEmployee || f.count > 0)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { list, agency: counts.get('none') || 0 };
  }, [files, clients, isEmployee]);

  const inFolder = useMemo(() => files.filter((f) =>
    folder === 'all' ? true : folder === 'none' ? !f.clientId : f.clientId === folder
  ), [files, folder]);

  const categoryCounts = useMemo(() => {
    const counts = {};
    inFolder.forEach((f) => { counts[f.category] = (counts[f.category] || 0) + 1; });
    return counts;
  }, [inFolder]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inFolder
      .filter((f) => category === 'all' || f.category === category)
      .filter((f) => !q || [f.name, f.clientName, f.taskTitle, f.uploadedByName, f.kind === 'link' ? linkProvider(f.url) : '']
        .some((v) => v && v.toLowerCase().includes(q)))
      .sort(SORTS[sort]);
  }, [inFolder, category, search, sort]);

  const totals = useMemo(() => ({
    bytes: files.reduce((s, f) => s + (f.kind === 'upload' ? f.size : 0), 0),
    links: files.filter((f) => f.kind === 'link').length
  }), [files]);

  const folderName = folder === 'all' ? 'All files' : folder === 'none' ? 'Agency' : folders.list.find((f) => f.id === folder)?.name || 'Client';
  const defaultClientId = folder !== 'all' && folder !== 'none' ? folder : '';

  const onAdded = (added) => {
    setFiles((prev) => [...added, ...prev.filter((f) => !added.some((a) => a.id === f.id))]);
    toastRef.current(added.length === 1 ? `${added[0].name} added` : `${added.length} files added`, 'success');
  };

  const openFile = (file) => {
    if (previewType(file)) setPreviewing(file);
    else fileService.open(file.url, file.name).catch((err) => toastRef.current(err.message, 'error'));
  };

  const removeFile = async (file) => {
    const onTask = file.taskId ? ` It will also come off the task "${file.taskTitle}".` : '';
    const what = file.kind === 'link' ? 'This removes the link (the file itself stays where it is).' : 'This cannot be undone.';
    if (!window.confirm(`Delete "${file.name}"? ${what}${onTask}`)) return;
    try {
      await fileService.deleteFile(file.id);
      setFiles((prev) => prev.filter((f) => f.id !== file.id));
      toastRef.current(`${file.name} deleted`, 'success');
    } catch (err) {
      toastRef.current(err.message, 'error');
    }
  };

  // Drop files anywhere on the page to upload them into the folder you're in.
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  const dragHandlers = isEmployee || adding || editing || previewing ? {} : {
    onDragEnter: (e) => {
      if (!hasFiles(e)) return;
      dragDepth.current += 1;
      setDragging(true);
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    },
    onDragOver: (e) => { if (hasFiles(e)) e.preventDefault(); },
    onDrop: (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const dropped = Array.from(e.dataTransfer.files || []);
      if (dropped.length) setAdding({ mode: 'upload', files: dropped });
    }
  };

  const FolderButton = ({ id, label, count, icon: Icon }) => {
    const active = folder === id;
    return (
      <button
        onClick={() => setParam('client', id, 'all')}
        aria-current={active ? 'true' : undefined}
        className={`w-full flex items-center gap-2 px-2.5 py-[7px] rounded-lg text-left text-[12.5px] transition ${active ? 'bg-ink text-[#FFFDF8]' : 'text-ink hover:bg-paper-2'}`}
      >
        <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-signal-400' : 'text-mute'}`} />
        <span className="truncate flex-1">{label}</span>
        <span className={`num text-[11px] ${active ? 'text-[#FFFDF8]/70' : 'text-faint'}`}>{count}</span>
      </button>
    );
  };

  return (
    <div className="space-y-5 relative" {...dragHandlers}>
      <PageHeader
        eyebrow="Files"
        title={isEmployee ? 'Your files' : 'Files & footage'}
        note={isEmployee
          ? 'Scripts, references and drafts on your tasks. To add one, open the task and use Files.'
          : 'Scripts, brand kits, footage links and finished edits, filed by client. Drop files anywhere on this page to upload.'}
        actions={!isEmployee && (
          <>
            <button onClick={() => setAdding({ mode: 'link', files: [] })} className="btn-line">
              <Link2 className="w-3.5 h-3.5" /> Add link
            </button>
            <button onClick={() => setAdding({ mode: 'upload', files: [] })} className="btn-ink">
              <UploadCloud className="w-3.5 h-3.5" /> Upload
            </button>
          </>
        )}
      />

      <div className="panel overflow-hidden grid grid-cols-2 sm:flex">
        {[
          ['Files', files.length],
          ['Stored', formatFileSize(totals.bytes) || '0 KB'],
          ['Links', totals.links],
          ['Clients', folders.list.filter((f) => f.count).length]
        ].map(([label, value]) => (
          <div key={label} className="sm:flex-1 px-4 py-3 border-line border-b sm:border-b-0 even:border-l sm:even:border-l-0 sm:border-r sm:last:border-r-0 [&:nth-last-child(-n+2)]:border-b-0">
            <div className="eyebrow">{label}</div>
            <div className="font-display text-[26px] leading-none mt-2 font-semibold num text-ink">{value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-col lg:flex-row gap-5">
        {/* Folders */}
        <aside className="lg:w-56 shrink-0">
          <label htmlFor="files-folder" className="sr-only">Folder</label>
          <select
            id="files-folder"
            value={folder}
            onChange={(e) => setParam('client', e.target.value, 'all')}
            className="lg:hidden w-full text-[13px] py-2 px-2.5 bg-card border border-line rounded-lg text-ink"
          >
            <option value="all">All files ({files.length})</option>
            <option value="none">Agency ({folders.agency})</option>
            {folders.list.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.count})</option>)}
          </select>
          <nav className="hidden lg:block panel p-2 space-y-0.5 sticky top-20" aria-label="Folders">
            <FolderButton id="all" label="All files" count={files.length} icon={FolderOpen} />
            <FolderButton id="none" label="Agency" count={folders.agency} icon={FolderOpen} />
            {folders.list.length > 0 && <div className="eyebrow px-2.5 pt-3 pb-1">Clients</div>}
            {folders.list.map((f) => <FolderButton key={f.id} id={f.id} label={f.name} count={f.count} icon={Building2} />)}
          </nav>
        </aside>

        <section className="flex-1 min-w-0 space-y-3">
          {/* Categories */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Category">
            {[{ value: 'all', label: 'Everything' }, ...FILE_CATEGORIES].map((c) => {
              const count = c.value === 'all' ? inFolder.length : categoryCounts[c.value] || 0;
              const active = category === c.value;
              if (!active && c.value !== 'all' && count === 0) return null;
              return (
                <button
                  key={c.value}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setParam('category', c.value, 'all')}
                  className={`shrink-0 px-2.5 py-1 rounded-full border text-[12px] transition ${active ? 'bg-ink border-ink text-[#FFFDF8]' : 'bg-card border-line text-ink hover:border-ink/40'}`}
                >
                  {c.label} <span className={`num ml-0.5 ${active ? 'text-[#FFFDF8]/70' : 'text-faint'}`}>{count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${folderName.toLowerCase() === 'all files' ? 'all files' : folderName}…`}
                aria-label="Search files"
                className="w-full text-[12.5px] pl-8 pr-3 py-[7px] bg-card border border-line rounded-lg focus:outline-none focus:border-ink/50 text-ink placeholder:text-faint"
              />
            </div>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort files"
              className="text-[12.5px] py-[7px] px-2.5 bg-card border border-line rounded-lg focus:outline-none focus:border-ink/50 text-ink"
            >
              <option value="newest">Newest first</option>
              <option value="name">Name A–Z</option>
              <option value="size">Largest first</option>
            </select>
          </div>

          {loading ? (
            <div className="eyebrow p-6 text-center">Loading files</div>
          ) : loadError ? (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded">{loadError}</div>
          ) : visible.length === 0 ? (
            <div className="panel border-dashed p-10 text-center">
              <FolderOpen className="w-6 h-6 mx-auto text-faint" />
              <p className="mt-3 text-[13px] font-medium text-ink">
                {files.length === 0 ? 'No files yet' : 'No files match'}
              </p>
              <p className="mt-1 text-[12px] text-mute max-w-sm mx-auto">
                {isEmployee
                  ? 'Files attached to your tasks will show up here.'
                  : files.length === 0
                    ? 'Upload the client\'s scripts and brand kit, or link the Drive folder with the raw footage.'
                    : 'Try another folder, category or search.'}
              </p>
              {!isEmployee && files.length === 0 && (
                <button onClick={() => setAdding({ mode: 'upload', files: [] })} className="btn-ink mt-4">
                  <UploadCloud className="w-3.5 h-3.5" /> Upload files
                </button>
              )}
            </div>
          ) : (
            <ul className="panel divide-y divide-line overflow-hidden">
              {visible.map((file) => (
                <li key={file.id} className="group flex items-center gap-3 px-3 sm:px-4 py-2.5 hover:bg-paper-2/60">
                  <FileTile file={file} />
                  <div className="min-w-0 flex-1">
                    <button onClick={() => openFile(file)} className="block max-w-full truncate text-left text-[13px] font-medium text-ink hover:underline underline-offset-2">
                      {file.name}
                    </button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-mute">
                      {folder === 'all' && <span className="text-ink/80">{file.clientName || 'Agency'}</span>}
                      <span>{categoryLabel(file.category)}</span>
                      <span className="num">{file.kind === 'link' ? linkProvider(file.url) : formatFileSize(file.size)}</span>
                      {file.taskId && (
                        <Link to={`/tasks?taskId=${file.taskId}`} className="inline-flex items-center gap-1 max-w-[220px] text-ink/80 hover:text-ink hover:underline">
                          <CheckSquare className="w-3 h-3 shrink-0" /><span className="truncate">{file.taskTitle}</span>
                        </Link>
                      )}
                      <span className="sm:hidden">{file.uploadedAt && format(new Date(file.uploadedAt), 'd MMM')}</span>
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
                        <IconButton label={`Download ${file.name}`} onClick={() => fileService.download(file.url, file.name).catch((err) => toastRef.current(err.message, 'error'))} icon={Download} />
                      </>
                    )}
                    {file.canEdit && (
                      <>
                        <IconButton label={`Edit ${file.name}`} onClick={() => setEditing(file)} icon={Pencil} />
                        <IconButton label={`Delete ${file.name}`} onClick={() => removeFile(file)} icon={Trash2} danger />
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!loading && visible.length > 0 && (
            <p className="eyebrow text-center pt-1">{visible.length} of {files.length} files</p>
          )}
        </section>
      </div>

      {dragging && (
        <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-ink/30 backdrop-blur-[1px]">
          <div className="bg-card rounded-2xl border-2 border-dashed border-signal-500 px-10 py-8 text-center shadow-modal">
            <UploadCloud className="w-6 h-6 mx-auto text-signal-500" />
            <p className="mt-2 font-display text-[18px] font-semibold text-ink">Drop to upload</p>
            <p className="text-[12px] text-mute">into {folderName === 'All files' ? 'Agency' : folderName}</p>
          </div>
        </div>
      )}

      {adding && (
        <AddFilesModal
          initialMode={adding.mode}
          initialFiles={adding.files}
          clients={clients}
          defaultClientId={defaultClientId}
          onClose={() => setAdding(null)}
          onAdded={onAdded}
        />
      )}
      {editing && (
        <EditFileModal
          file={editing}
          clients={clients}
          canMove={!isEmployee}
          onClose={() => setEditing(null)}
          onSaved={(updated) => setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)))}
        />
      )}
      {previewing && <FilePreviewModal file={previewing} onClose={() => setPreviewing(null)} />}
    </div>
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
