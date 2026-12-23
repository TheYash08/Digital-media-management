import React, { useEffect, useRef, useState } from 'react';
import { X, Download, ExternalLink, ChevronLeft, ChevronRight } from 'lucide-react';
import fileService, { formatFileSize } from '../../services/fileService';
import { previewType } from './fileUtils';
import { useFocusTrap } from '../ui/dialog';

// Shows an image, PDF, MP4, audio or text file on a dark, quiet screen.
// onStep(1 | -1) moves to the next or previous file, when there is one.
export const FilePreviewModal = ({ file, onClose, onStep }) => {
  const type = previewType(file);
  const box = useRef(null);
  const [objectUrl, setObjectUrl] = useState(null);
  const [text, setText] = useState(null);
  const [error, setError] = useState('');
  useFocusTrap(box);

  useEffect(() => {
    let url = null;
    let cancelled = false;
    setObjectUrl(null);
    setText(null);
    setError('');
    // Video and sound start playing while they load; the rest loads first.
    const streams = type === 'video' || type === 'audio';
    (streams ? fileService.directUrl(file.url) : Promise.resolve(null))
      .then(async (direct) => {
        if (cancelled) return;
        if (direct) { setObjectUrl(direct); return; }
        const blob = await fileService.fetchBlob(file.url);
        if (cancelled) return;
        if (type === 'text') {
          setText((await blob.text()).slice(0, 200_000));
        } else {
          url = URL.createObjectURL(blob);
          setObjectUrl(url);
        }
      })
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.url, type]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.target.matches?.('video, audio')) return;
      if (e.key === 'ArrowRight') onStep?.(1);
      if (e.key === 'ArrowLeft') onStep?.(-1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onStep]);

  const loading = !error && !objectUrl && text === null;
  const fail = (err) => setError(err.message);

  return (
    <div ref={box} tabIndex={-1} className="dark fixed inset-0 z-[60] flex flex-col bg-ink text-white outline-none animate-fade-in" role="dialog" aria-modal="true" aria-label={`Preview of ${file.name}`}>
      <div className="h-14 shrink-0 pl-4 sm:pl-6 pr-2 flex items-center gap-1">
        <p className="min-w-0 flex-1 truncate text-read font-semibold">{file.name} <span className="ml-2 font-normal text-small text-mute-dark">{formatFileSize(file.size)}</span></p>
        <button type="button" onClick={() => fileService.open(file.url, file.name).catch(fail)} className="btn-icon" aria-label="Open in a new tab" title="Open in a new tab"><ExternalLink className="w-[18px] h-[18px]" /></button>
        <button type="button" onClick={() => fileService.download(file.url, file.name).catch(fail)} className="btn-icon" aria-label="Download" title="Download"><Download className="w-[18px] h-[18px]" /></button>
        <button type="button" onClick={onClose} aria-label="Close preview" title="Close (Esc)" className="btn-icon"><X className="w-5 h-5" /></button>
      </div>
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-2 sm:px-16 pb-4 sm:pb-8" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        {error && <p className="text-read text-center max-w-sm" role="alert">{error}</p>}
        {loading && <div className="w-7 h-7 rounded-full border-2 border-white/20 border-t-purple-bright animate-spin" role="status" aria-label="Loading preview" />}
        {objectUrl && type === 'image' && <img src={objectUrl} alt={file.name} className="max-w-full max-h-full object-contain animate-fade-in" />}
        {objectUrl && type === 'pdf' && <iframe src={objectUrl} title={file.name} className="w-full max-w-5xl h-full bg-white rounded-lg" />}
        {objectUrl && type === 'video' && <video src={objectUrl} controls autoPlay className="max-w-full max-h-full" />}
        {objectUrl && type === 'audio' && <audio src={objectUrl} controls className="w-full max-w-md" />}
        {text !== null && <pre className="w-full max-w-3xl h-full overflow-auto p-6 text-read text-ink whitespace-pre-wrap font-sans bg-white rounded-lg">{text}</pre>}
        {onStep && [[-1, ChevronLeft, 'Previous file', 'left-2'], [1, ChevronRight, 'Next file', 'right-2']].map(([d, Icon, label, side]) => (
          <button key={d} type="button" onClick={() => onStep(d)} aria-label={label} className={`btn-icon !bg-black/70 absolute top-1/2 -translate-y-1/2 ${side}`}><Icon className="w-5 h-5" /></button>
        ))}
      </div>
    </div>
  );
};

export default FilePreviewModal;
