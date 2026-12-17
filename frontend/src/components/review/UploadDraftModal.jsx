import React, { useEffect, useRef, useState } from 'react';
import { X, UploadCloud, Film, AlertCircle, CheckCircle2, Trash2 } from 'lucide-react';
import { uploadDraft } from '../../services/reviewService';
import { formatFileSize } from '../../services/fileService';
import { FPS_OPTIONS, readVideoMeta, shortTime } from './reviewUtils';

const inputClass =
  'w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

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

  const close = () => {
    if (running && !window.confirm('Stop uploading? Finished videos are kept.')) return;
    abortRef.current?.abort();
    if (rows.some((r) => r.done)) onDone?.();
    onClose();
  };

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
  const title = single ? `Upload v${nextVersion}` : 'Upload videos';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl w-full max-w-lg shadow-modal max-h-[92vh] flex flex-col" role="dialog" aria-modal="true" aria-labelledby="ud-title">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <div className="min-w-0">
            <h3 id="ud-title" className="font-display text-[19px] font-semibold text-ink">{title}</h3>
            {where && <p className="text-[11px] text-mute mt-0.5 truncate">To {where}</p>}
          </div>
          <button onClick={close} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-5 py-4 space-y-3 text-xs overflow-y-auto">
          {(!single || rows.length === 0) && !running && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}
              className="w-full rounded-xl border-2 border-dashed border-line-strong hover:border-ink/40 bg-paper-2/50 px-4 py-7 text-center"
            >
              <UploadCloud className="w-6 h-6 mx-auto text-mute" />
              <p className="mt-2 text-[13px] font-medium text-ink">
                {single ? 'Drop the new version here, or click to choose' : 'Drop videos here, or click to choose'}
              </p>
              <p className="mt-1 text-[11px] text-mute">MP4 (H.264) works everywhere · MOV and WebM if the browser can play them{maxBytes ? ` · up to ${formatFileSize(maxBytes)} each` : ''}</p>
            </button>
          )}
          <input ref={inputRef} type="file" multiple={!single} accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" className="hidden"
            onChange={(e) => { add(e.target.files); e.target.value = ''; }} />

          {rows.length > 0 && (
            <ul className="space-y-2">
              {rows.map((r) => (
                <li key={r.key} className="border border-line rounded-xl p-2.5">
                  <div className="flex items-center gap-3">
                    <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${r.done ? 'bg-[#E3F2E8] text-[#1E7A44]' : 'bg-ink text-white'}`}>
                      {r.done ? <CheckCircle2 className="w-4 h-4" /> : <Film className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-ink">{r.file.name}</p>
                      <p className="text-[11px] text-mute">
                        {formatFileSize(r.file.size)}
                        {r.meta ? ` · ${r.meta.width}×${r.meta.height} · ${shortTime(r.meta.durationMs)}` : r.error ? '' : ' · checking…'}
                      </p>
                    </div>
                    {!running && !r.done && (
                      <button onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="p-1 text-faint hover:text-ink" aria-label={`Remove ${r.file.name}`}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {r.progress !== null && !r.done && (
                    <div className="mt-2 h-1.5 rounded-full bg-paper-2 overflow-hidden" role="progressbar" aria-valuenow={Math.round(r.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-full bg-signal-500 transition-[width] duration-200" style={{ width: `${Math.round(r.progress * 100)}%` }} />
                    </div>
                  )}
                  {r.error && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-[11.5px] text-red-700"><AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />{r.error}</p>
                  )}
                </li>
              ))}
            </ul>
          )}

          {rows.some((r) => r.meta) && (
            <div>
              <label htmlFor="ud-fps" className="block eyebrow mb-1.5">Frame rate</label>
              <select id="ud-fps" value={fps} onChange={(e) => setFps(Number(e.target.value))} disabled={running} className={inputClass}>
                {FPS_OPTIONS.map((f) => <option key={f} value={f}>{f} fps</option>)}
              </select>
              <p className="mt-1 text-[11px] text-mute">Used for frame-accurate timecodes in comments. Most reels are 30 or 25.</p>
            </div>
          )}
          {running && <p className="text-[11px] text-mute">Keep this tab open. A dropped connection retries by itself.</p>}
        </div>
        <div className="px-5 py-3 border-t border-line flex justify-end gap-2">
          <button onClick={close} className="btn-line">{running ? 'Stop' : 'Cancel'}</button>
          <button onClick={start} disabled={!totalReady || running} className="btn-ink">
            {running ? 'Uploading…' : single ? `Upload v${nextVersion}` : `Upload ${totalReady || ''} video${totalReady === 1 ? '' : 's'}`.replace('  ', ' ')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default UploadDraftModal;
