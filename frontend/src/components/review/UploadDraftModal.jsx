import React, { useEffect, useRef, useState } from 'react';
import { X, UploadCloud, Film, AlertCircle } from 'lucide-react';
import { uploadDraft } from '../../services/reviewService';
import { formatFileSize } from '../../services/fileService';
import { FPS_OPTIONS, readVideoMeta, shortTime } from './reviewUtils';

const inputClass =
  'w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

// Pick a video, check the browser can play it, then upload it in parts with
// progress. Closing while uploading cancels the upload.
export const UploadDraftModal = ({ taskId, nextVersion, maxBytes, initialFile = null, onClose, onUploaded }) => {
  const [file, setFile] = useState(null);
  const [meta, setMeta] = useState(null);
  const [fps, setFps] = useState(30);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(null);
  const [speed, setSpeed] = useState('');
  const abortRef = useRef(null);
  const inputRef = useRef(null);
  const startedAt = useRef(0);

  const choose = async (f) => {
    if (!f) return;
    setError('');
    setMeta(null);
    setFile(f);
    if (maxBytes && f.size > maxBytes) {
      setError(`${f.name} is ${formatFileSize(f.size)}. Drafts can be up to ${formatFileSize(maxBytes)}: export a review copy (H.264, 1080p).`);
      return;
    }
    try {
      setMeta(await readVideoMeta(f));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { if (initialFile) choose(initialFile); }, [initialFile]); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = progress !== null;
  const close = () => {
    if (busy && !window.confirm('Stop this upload?')) return;
    abortRef.current?.abort();
    onClose();
  };

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Warn before leaving the page mid-upload.
  useEffect(() => {
    if (!busy) return undefined;
    const onLeave = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [busy]);

  const start = async () => {
    if (!file || !meta) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError('');
    setProgress(0);
    startedAt.current = Date.now();
    try {
      const asset = await uploadDraft(taskId, file, { ...meta, fps }, {
        signal: controller.signal,
        onProgress: (p) => {
          setProgress(p);
          const secs = (Date.now() - startedAt.current) / 1000;
          if (secs > 1) setSpeed(`${formatFileSize((p * file.size) / secs)}/s`);
        }
      });
      onUploaded(asset);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'Upload failed.');
      setProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl w-full max-w-md shadow-modal" role="dialog" aria-modal="true" aria-labelledby="ud-title">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 id="ud-title" className="font-display text-[19px] font-semibold text-ink">Upload v{nextVersion}</h3>
          <button onClick={close} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-5 py-4 space-y-3 text-xs">
          {!file || (!meta && !error) ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files?.[0]); }}
              className="w-full rounded-xl border-2 border-dashed border-line-strong hover:border-ink/40 bg-paper-2/50 px-4 py-8 text-center"
            >
              <UploadCloud className="w-6 h-6 mx-auto text-mute" />
              <p className="mt-2 text-[13px] font-medium text-ink">{file ? 'Checking the video…' : 'Drop the draft here, or click to choose'}</p>
              <p className="mt-1 text-[11px] text-mute">MP4 (H.264) works everywhere · MOV and WebM if the browser can play them{maxBytes ? ` · up to ${formatFileSize(maxBytes)}` : ''}</p>
            </button>
          ) : (
            <div className="flex items-center gap-3 border border-line rounded-xl p-3">
              <span className="w-10 h-10 rounded-lg bg-ink text-white flex items-center justify-center shrink-0"><Film className="w-4 h-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-ink">{file.name}</p>
                <p className="text-[11px] text-mute">
                  {formatFileSize(file.size)}{meta ? ` · ${meta.width}×${meta.height} · ${shortTime(meta.durationMs)}` : ''}
                </p>
              </div>
              {!busy && <button onClick={() => { setFile(null); setMeta(null); setError(''); }} className="text-[11.5px] text-mute hover:text-ink">Change</button>}
            </div>
          )}
          <input ref={inputRef} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" className="hidden"
            onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-px" /><span>{error}</span>
            </div>
          )}

          {meta && (
            <div>
              <label htmlFor="ud-fps" className="block eyebrow mb-1.5">Frame rate</label>
              <select id="ud-fps" value={fps} onChange={(e) => setFps(Number(e.target.value))} disabled={busy} className={inputClass}>
                {FPS_OPTIONS.map((f) => <option key={f} value={f}>{f} fps</option>)}
              </select>
              <p className="mt-1 text-[11px] text-mute">Used for frame-accurate timecodes in comments. Most reels are 30 or 25.</p>
            </div>
          )}

          {busy && (
            <div>
              <div className="flex justify-between text-[11.5px] text-ink mb-1">
                <span>{progress >= 1 ? 'Finishing…' : `Uploading ${Math.round(progress * 100)}%`}</span>
                <span className="text-mute font-mono">{speed}</span>
              </div>
              <div className="h-2 rounded-full bg-paper-2 overflow-hidden" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-signal-500 transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <p className="mt-1.5 text-[11px] text-mute">Keep this tab open. A dropped connection retries by itself.</p>
            </div>
          )}
        </div>
        <div className="px-5 py-3 border-t border-line flex justify-end gap-2">
          <button onClick={close} className="btn-line">{busy ? 'Stop' : 'Cancel'}</button>
          <button onClick={start} disabled={!meta || busy || !!error} className="btn-ink">{busy ? 'Uploading…' : `Upload v${nextVersion}`}</button>
        </div>
      </div>
    </div>
  );
};

export default UploadDraftModal;
