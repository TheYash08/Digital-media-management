import React, { useEffect, useRef, useState } from 'react';
import { X, UploadCloud, Link2, Check, Loader2 } from 'lucide-react';
import { Dialog } from '../ui/dialog';
import SlideTabs from '../ui/tabs';
import { Field } from '../common/kit';
import fileService, { formatFileSize } from '../../services/fileService';
import { FILE_CATEGORIES, ACCEPT_ATTR, FileTile, guessCategory, linkProvider } from './fileUtils';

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
      setItem(it.key, { state: 'uploading', message: '', progress: 0 });
      try {
        const res = await fileService.upload(it.file, {
          clientId: taskId ? undefined : clientId || undefined,
          folderId: taskId ? undefined : folderId || undefined,
          taskId: taskId || undefined,
          category: category === 'auto' ? guessCategory(it.file.name) : category,
          onProgress: (p) => setItem(it.key, { progress: p })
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

  const categories = FILE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>);
  const place = taskId ? `on ${taskTitle || 'this task'}` : fixedPlace ? `to ${placeLabel}` : '';

  return (
    <Dialog title={`Add files ${place}`.trim()} onClose={() => { if (!busy) onClose(); }} width="max-w-lg" footer={(
      <>
        <button type="button" onClick={onClose} disabled={busy} className="btn-line">Cancel</button>
        {mode === 'upload'
          ? <button type="button" onClick={startUpload} disabled={busy || readyCount === 0} className="btn-ink">{busy ? 'Uploading…' : readyCount > 1 ? `Upload ${readyCount} files` : 'Upload'}</button>
          : <button type="submit" form="af-link-form" disabled={busy} className="btn-ink">{busy ? 'Saving…' : 'Add link'}</button>}
      </>
    )}>
      <div className="space-y-4">
        <SlideTabs look="pill" label="How" value={mode} onChange={(m) => { setMode(m); setError(''); }} tabs={[{ id: 'upload', label: 'Upload', icon: UploadCloud }, { id: 'link', label: 'Add a link', icon: Link2 }]} />
        {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}

        {mode === 'upload' ? (
          <>
            <button type="button" onClick={() => inputRef.current?.click()} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); addToQueue(e.dataTransfer.files); }}
              className={`w-full rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors ${dragging ? 'border-purple bg-purple-soft' : 'border-line-strong hover:border-purple'}`}>
              <UploadCloud className="w-6 h-6 mx-auto text-purple-deep" aria-hidden="true" />
              <span className="mt-2 block text-read font-semibold">Drop files here, or choose them</span>
              <span className="mt-0.5 block text-small text-mute">Pictures, video, sound, PDF, Office, PSD, ZIP{maxBytes ? `. Up to ${formatFileSize(maxBytes)} each` : ''}</span>
            </button>
            <input ref={inputRef} type="file" multiple accept={ACCEPT_ATTR} className="hidden" onChange={(e) => { addToQueue(e.target.files); e.target.value = ''; }} />
            {queue.length > 0 && (
              <ul className="space-y-1">
                {queue.map((it) => (
                  <li key={it.key} className="flex items-center gap-3 min-h-12">
                    <FileTile file={{ name: it.file.name, kind: 'upload' }} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body font-semibold">{it.file.name}</p>
                      <p className={`text-small ${it.state === 'error' || tooBig(it.file) ? 'text-bad' : 'text-mute'}`}>{it.state === 'error' ? it.message : tooBig(it.file) ? `${formatFileSize(it.file.size)} is too big. Add it as a link.` : it.state === 'uploading' ? `${Math.round((it.progress || 0) * 100)}% of ${formatFileSize(it.file.size)}` : formatFileSize(it.file.size)}</p>
                    </div>
                    {it.state === 'uploading' && <Loader2 className="w-4 h-4 mr-2 animate-spin text-purple-deep" aria-label="Uploading" />}
                    {it.state === 'done' && <Check className="w-4 h-4 mr-2 text-ok" aria-label="Uploaded" />}
                    {(it.state === 'ready' || it.state === 'error') && !busy && <button type="button" onClick={() => setQueue((q) => q.filter((x) => x.key !== it.key))} aria-label={`Leave out ${it.file.name}`} className="btn-icon"><X className="w-4 h-4" /></button>}
                  </li>
                ))}
              </ul>
            )}
            <div className="grid sm:grid-cols-2 gap-4">
              {!taskId && !fixedPlace && <Field id="af-client" label="Client"><select id="af-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className="field"><option value="">General, no client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
              <Field id="af-cat" label="Category"><select id="af-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="field"><option value="auto">Pick by file type</option>{categories}</select></Field>
            </div>
            <p className="text-small text-mute">Raw footage too big to upload? <button type="button" className="font-semibold text-purple-deep hover:underline" onClick={() => setMode('link')}>Add its Drive or Dropbox link</button> instead.</p>
          </>
        ) : (
          <form id="af-link-form" onSubmit={saveLink} className="space-y-4">
            <Field id="af-url" label="Link" hint={/^https?:\/\/\S+\.\S+/i.test(link.url.trim()) ? `Opens in ${linkProvider(link.url.trim())}` : undefined}><input id="af-url" data-autofocus value={link.url} onChange={(e) => setLink((l) => ({ ...l, url: e.target.value }))} placeholder="https://drive.google.com/" className="field" inputMode="url" /></Field>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field id="af-name" label="Name" optional><input id="af-name" value={link.name} onChange={(e) => setLink((l) => ({ ...l, name: e.target.value }))} placeholder="Shoot day 2, raw" className="field" maxLength={160} /></Field>
              <Field id="af-link-cat" label="Category"><select id="af-link-cat" value={link.category} onChange={(e) => setLink((l) => ({ ...l, category: e.target.value }))} className="field">{categories}</select></Field>
              {!taskId && !fixedPlace && <Field id="af-client2" label="Client"><select id="af-client2" value={clientId} onChange={(e) => setClientId(e.target.value)} className="field"><option value="">General, no client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
            </div>
          </form>
        )}
      </div>
    </Dialog>
  );
};

export default AddFilesModal;
