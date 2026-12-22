import React, { useEffect, useRef, useState } from 'react';
import { X, UploadCloud, Link2, Check, AlertCircle, Loader2 } from 'lucide-react';
import fileService, { formatFileSize } from '../../services/fileService';
import { FILE_CATEGORIES, ACCEPT_ATTR, FileTile, guessCategory, linkProvider } from './fileUtils';

const inputClass =
  'w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

// Add files to the library: upload from the computer, or add a link to a file
// kept elsewhere (raw footage on Drive, a Frame.io review...).
// With `taskId` the files go on that task (and its client).
export const AddFilesModal = ({
  onClose, onAdded, clients = [], defaultClientId = '', taskId = null, taskTitle = '',
  initialFiles = [], initialMode = 'upload', folderId = null, placeLabel = ''
}) => {
  // With folderId (or placeLabel) the place is already chosen: no client picker.
  const fixedPlace = !!(folderId || placeLabel);
  const [mode, setMode] = useState(initialMode);
  const [clientId, setClientId] = useState(defaultClientId || '');
  const [category, setCategory] = useState('auto');
  const [queue, setQueue] = useState(() => initialFiles.map((file, i) => ({ key: `${Date.now()}-${i}`, file, state: 'ready' })));
  const [link, setLink] = useState({ url: '', name: '', category: 'footage' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [maxBytes, setMaxBytes] = useState(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    fileService.status().then((s) => setMaxBytes(s.maxBytes)).catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, busy]);

  const addToQueue = (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setError('');
    setQueue((q) => [...q, ...files.map((file, i) => ({ key: `${Date.now()}-${i}-${file.name}`, file, state: 'ready' }))]);
  };

  const setItem = (key, patch) => setQueue((q) => q.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  const startUpload = async () => {
    const todo = queue.filter((it) => it.state === 'ready' || it.state === 'error');
    if (!todo.length) { setError('Choose at least one file.'); return; }
    setBusy(true);
    setError('');
    const added = [];
    for (const it of todo) {
      setItem(it.key, { state: 'uploading', message: '' });
      try {
        const res = await fileService.upload(it.file, {
          clientId: taskId ? undefined : clientId || undefined,
          folderId: taskId ? undefined : folderId || undefined,
          taskId: taskId || undefined,
          category: category === 'auto' ? guessCategory(it.file.name) : category
        });
        added.push(res.file);
        setItem(it.key, { state: 'done' });
      } catch (err) {
        setItem(it.key, { state: 'error', message: err.message });
      }
    }
    setBusy(false);
    if (added.length) onAdded?.(added);
    // Close when everything went up; otherwise leave the failures on screen.
    setQueue((q) => {
      if (q.every((it) => it.state === 'done')) setTimeout(onClose, 250);
      return q;
    });
  };

  const saveLink = async (e) => {
    e.preventDefault();
    if (!/^https?:\/\//i.test(link.url.trim())) { setError('Paste a full link that starts with https://'); return; }
    setBusy(true);
    setError('');
    try {
      const res = await fileService.addLink({
        url: link.url.trim(), name: link.name.trim(), category: link.category,
        clientId: taskId ? undefined : clientId || undefined, taskId: taskId || undefined,
        folderId: taskId ? undefined : folderId || undefined
      });
      onAdded?.([res.file]);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const tooBig = (file) => maxBytes && file.size > maxBytes;
  const readyCount = queue.filter((it) => it.state === 'ready' || it.state === 'error').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl w-full max-w-xl shadow-modal max-h-[92vh] flex flex-col" role="dialog" aria-modal="true" aria-labelledby="add-files-title">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <div className="min-w-0">
            <h3 id="add-files-title" className="font-display text-[19px] font-semibold text-ink">Add files</h3>
            <p className="text-[11px] text-mute mt-0.5 truncate">
              {taskId ? <>On task <span className="text-ink font-medium">{taskTitle || 'this task'}</span></>
                : fixedPlace ? <>Into <span className="text-ink font-medium">{placeLabel}</span></>
                : 'Upload from your computer, or link a file kept elsewhere'}
            </p>
          </div>
          <button onClick={onClose} disabled={busy} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="inline-flex p-0.5 rounded-lg bg-paper-2 border border-line text-[12px]" role="tablist">
            {[['upload', 'Upload', UploadCloud], ['link', 'Add a link', Link2]].map(([value, label, Icon]) => (
              <button
                key={value}
                role="tab"
                aria-selected={mode === value}
                onClick={() => { setMode(value); setError(''); }}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 font-medium transition ${mode === value ? 'bg-card text-ink shadow-sm' : 'text-mute hover:text-ink'}`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-5 py-4 space-y-4 overflow-y-auto text-xs">
          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!taskId && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {!fixedPlace && <div>
                <label htmlFor="af-client" className="block eyebrow mb-1.5">Client</label>
                <select id="af-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className={inputClass}>
                  <option value="">General (no client)</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>}
              {mode === 'upload' && (
                <div>
                  <label htmlFor="af-cat" className="block eyebrow mb-1.5">Category</label>
                  <select id="af-cat" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
                    <option value="auto">Pick by file type</option>
                    {FILE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}
          {taskId && mode === 'upload' && (
            <div className="sm:w-1/2">
              <label htmlFor="af-cat" className="block eyebrow mb-1.5">Category</label>
              <select id="af-cat" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
                <option value="auto">Pick by file type</option>
                {FILE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          )}

          {mode === 'upload' ? (
            <>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); addToQueue(e.dataTransfer.files); }}
                className={`w-full rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${dragging ? 'border-signal-500 bg-signal-50' : 'border-line-strong hover:border-ink/40 bg-paper-2/50'}`}
              >
                <UploadCloud className="w-5 h-5 mx-auto text-mute" />
                <p className="mt-2 text-[13px] font-medium text-ink">Drop files here, or click to choose</p>
                <p className="mt-1 text-[11px] text-mute">
                  PDF, images, PSD, MP4/MOV, audio, Office files, ZIP, SRT
                  {maxBytes ? ` · up to ${formatFileSize(maxBytes)} each` : ''}
                </p>
              </button>
              <input ref={inputRef} type="file" multiple accept={ACCEPT_ATTR} className="hidden"
                onChange={(e) => { addToQueue(e.target.files); e.target.value = ''; }} />

              {queue.length > 0 && (
                <ul className="divide-y divide-line border border-line rounded-xl">
                  {queue.map((it) => (
                    <li key={it.key} className="flex items-center gap-3 px-3 py-2">
                      <FileTile file={{ name: it.file.name, kind: 'upload' }} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] text-ink">{it.file.name}</p>
                        <p className={`text-[11px] ${it.state === 'error' || tooBig(it.file) ? 'text-signal-600' : 'text-mute'}`}>
                          {it.state === 'error' ? it.message
                            : tooBig(it.file) ? `${formatFileSize(it.file.size)}: too big to upload. Add it as a link instead.`
                            : formatFileSize(it.file.size)}
                        </p>
                      </div>
                      {it.state === 'uploading' && <Loader2 className="w-4 h-4 animate-spin text-mute" aria-label="Uploading" />}
                      {it.state === 'done' && <Check className="w-4 h-4 text-[#1E7A44]" aria-label="Uploaded" />}
                      {(it.state === 'ready' || it.state === 'error') && !busy && (
                        <button onClick={() => setQueue((q) => q.filter((x) => x.key !== it.key))} aria-label={`Remove ${it.file.name}`} className="p-1 rounded text-mute hover:bg-paper-2">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-mute">
                Raw footage or a final master too big to upload? Switch to <button type="button" className="underline text-ink" onClick={() => setMode('link')}>Add a link</button> and paste its Drive, Frame.io or Dropbox link.
              </p>
            </>
          ) : (
            <form id="af-link-form" onSubmit={saveLink} className="space-y-3">
              <div>
                <label htmlFor="af-url" className="block eyebrow mb-1.5">Link</label>
                <input id="af-url" value={link.url} onChange={(e) => setLink((l) => ({ ...l, url: e.target.value }))}
                  placeholder="https://drive.google.com/…" className={inputClass} autoFocus inputMode="url" />
                {/^https?:\/\/\S+\.\S+/i.test(link.url.trim()) && (
                  <p className="mt-1 text-[11px] text-mute">Opens in {linkProvider(link.url.trim())}</p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="af-name" className="block eyebrow mb-1.5">Name <span className="normal-case tracking-normal">(optional)</span></label>
                  <input id="af-name" value={link.name} onChange={(e) => setLink((l) => ({ ...l, name: e.target.value }))}
                    placeholder="e.g. Shoot day 2 — raw" className={inputClass} maxLength={160} />
                </div>
                <div>
                  <label htmlFor="af-link-cat" className="block eyebrow mb-1.5">Category</label>
                  <select id="af-link-cat" value={link.category} onChange={(e) => setLink((l) => ({ ...l, category: e.target.value }))} className={inputClass}>
                    {FILE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
              </div>
            </form>
          )}
        </div>

        <div className="px-5 py-3 border-t border-line flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="btn-line">Cancel</button>
          {mode === 'upload' ? (
            <button onClick={startUpload} disabled={busy || readyCount === 0} className="btn-ink disabled:opacity-50">
              {busy ? 'Uploading…' : readyCount > 1 ? `Upload ${readyCount} files` : 'Upload'}
            </button>
          ) : (
            <button type="submit" form="af-link-form" disabled={busy} className="btn-ink disabled:opacity-50">
              {busy ? 'Saving…' : 'Add link'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default AddFilesModal;
