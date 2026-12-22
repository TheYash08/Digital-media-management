import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Film, UploadCloud, X } from 'lucide-react';
import { Dialog, confirmDialog } from '../ui/dialog';
import { Field } from '../common/kit';
import { uploadDraft } from '../../services/reviewService';
import { formatFileSize } from '../../services/fileService';
import { FPS_OPTIONS, readVideoMeta, shortTime } from './reviewUtils';

const VIDEO_RE = /\.(mp4|m4v|mov|webm)$/i;
let nextKey = 1;

// Upload videos. With `itemId` it adds one new version to that video;
// otherwise each file becomes a new video in the project/folder. Every file
// is checked for browser playback first, then sent up in parts with
// progress. Closing mid-upload cancels what's left.
export const UploadDraftModal = ({
  target, // { itemId } | { projectId, folderId }
  nextVersion,
  where, // label for "Upload to …"
  maxBytes,
  initialFiles = [],
  onClose,
  onUploaded, // (asset) per finished file
  onDone // () after the batch
}) => {
  const single = !!target.itemId;
  const [rows, setRows] = useState([]); // { key, file, meta, error, progress, done }
  const [fps, setFps] = useState(30);
  const [running, setRunning] = useState(false);
  const abortRef = useRef(null);
  const inputRef = useRef(null);

  const patch = (key, data) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...data } : r)));

  const add = async (files) => {
    const list = [...(files || [])].filter((f) => VIDEO_RE.test(f.name) || f.type.startsWith('video/'));
    const picked = (single ? list.slice(0, 1) : list).map((file) => ({ key: nextKey++, file, meta: null, error: '', progress: null, done: false }));
    if (!picked.length) return;
    setRows((rs) => (single ? picked : [...rs, ...picked]));
    for (const r of picked) {
      if (maxBytes && r.file.size > maxBytes) {
        patch(r.key, { error: `${formatFileSize(r.file.size)} is over the ${formatFileSize(maxBytes)} limit. Export a review copy (H.264, 1080p).` });
        continue;
      }
      try {
        patch(r.key, { meta: await readVideoMeta(r.file) });
      } catch (err) {
        patch(r.key, { error: err.message });
      }
    }
  };

  useEffect(() => { if (initialFiles.length) add(initialFiles); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const close = async () => {
    if (abortRef.current && running && !(await confirmDialog({ title: 'Stop uploading?', body: 'Videos that already finished are kept.', action: 'Stop', cancel: 'Keep going', danger: true }))) return;
    abortRef.current?.abort();
    if (rows.some((r) => r.done)) onDone?.();
    onClose();
  };

  // Warn before leaving the page mid-upload.
  useEffect(() => {
    if (!running) return undefined;
    const onLeave = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [running]);

  const ready = rows.filter((r) => r.meta && !r.error && !r.done);

  const start = async () => {
    if (!ready.length) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    let anyFailed = false;
    // One file at a time; each file already uploads three parts in parallel.
    for (const r of ready) {
      if (controller.signal.aborted) break;
      patch(r.key, { progress: 0, error: '' });
      try {
        const asset = await uploadDraft(target, r.file, { ...r.meta, fps }, {
          signal: controller.signal,
          onProgress: (p) => patch(r.key, { progress: p })
        });
        patch(r.key, { done: true, progress: 1 });
        onUploaded?.(asset);
      } catch (err) {
        if (err.name === 'AbortError') break;
        anyFailed = true;
        patch(r.key, { error: err.message || 'Upload failed.', progress: null });
      }
    }
    setRunning(false);
    if (!anyFailed && !controller.signal.aborted) {
      onDone?.();
      onClose();
    }
  };

  const totalReady = ready.length;
  return (
    <Dialog title={single ? `Upload version ${nextVersion}` : 'Upload videos'} onClose={close} width="max-w-lg">
      {where && <p className="-mt-1 mb-4 text-body text-mute truncate">To {where}</p>}
      {(!single || rows.length === 0) && !running && (
        <button type="button" onClick={() => inputRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}
          className="w-full rounded-2xl border border-dashed border-line-strong hover:border-purple-bright hover:bg-purple-soft/40 transition-colors px-4 py-9 text-center">
          <UploadCloud className="w-7 h-7 mx-auto text-purple-deep" strokeWidth={1.5} aria-hidden="true" />
          <span className="block mt-3 text-read font-semibold">{single ? 'Drop the new cut here, or click to choose' : 'Drop videos here, or click to choose'}</span>
          <span className="block mt-1 text-small text-mute">MP4 plays everywhere{maxBytes ? `. Up to ${formatFileSize(maxBytes)} each` : ''}</span>
        </button>
      )}
      <input ref={inputRef} type="file" multiple={!single} accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" className="hidden" aria-label="Choose videos"
        onChange={(e) => { add(e.target.files); e.target.value = ''; }} />

      {rows.length > 0 && (
        <ul className="mt-3 space-y-2">
          {rows.map((r) => (
            <li key={r.key} className="rounded-xl bg-ink-3 p-3">
              <div className="flex items-center gap-3">
                <span className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${r.done ? 'bg-ok-soft text-ok' : 'bg-ink-4 text-ink'}`}>{r.done ? <Check className="w-5 h-5" /> : <Film className="w-5 h-5" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold">{r.file.name}</span>
                  <span className="num block text-small text-mute">{r.progress !== null && !r.done ? `${Math.round(r.progress * 100)}% uploaded` : [formatFileSize(r.file.size), r.meta ? shortTime(r.meta.durationMs) : !r.error && 'checking…'].filter(Boolean).join(', ')}</span>
                </span>
                {!running && !r.done && <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="btn-icon" aria-label={`Remove ${r.file.name}`}><X className="w-[18px] h-[18px]" /></button>}
              </div>
              {r.progress !== null && !r.done && (
                <div className="mt-2.5 h-1.5 rounded-full bg-ink-4 overflow-hidden" role="progressbar" aria-label={`Uploading ${r.file.name}`} aria-valuenow={Math.round(r.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-purple-bright origin-left transition-transform duration-200" style={{ transform: `scaleX(${r.progress})` }} />
                </div>
              )}
              {r.error && <p role="alert" className="mt-2 flex items-start gap-2 text-body text-bad"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />{r.error}</p>}
            </li>
          ))}
        </ul>
      )}
      {rows.some((r) => r.meta) && !running && (
        <Field id="ud-fps" label="Frame rate" hint="Keeps comments on the exact frame. Most reels are 30 or 25." className="mt-4">
          <select id="ud-fps" value={fps} onChange={(e) => setFps(Number(e.target.value))} className="field">{FPS_OPTIONS.map((f) => <option key={f} value={f}>{f} frames a second</option>)}</select>
        </Field>
      )}
      {running && <p className="mt-3 text-body text-mute">Keep this tab open. If the connection drops, it carries on by itself.</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={close} className="btn-line">{running ? 'Stop' : 'Cancel'}</button>
        <button type="button" onClick={start} disabled={!totalReady || running} className="btn-ink">{running ? 'Uploading…' : totalReady > 1 ? `Upload ${totalReady} videos` : 'Upload'}</button>
      </div>
    </Dialog>
  );
};

export default UploadDraftModal;
