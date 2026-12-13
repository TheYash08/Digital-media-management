import React, { useEffect, useState } from 'react';
import { X, Download, ExternalLink, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import fileService, { formatFileSize } from '../../services/fileService';
import { FileTile, previewType, categoryLabel } from './fileUtils';

// Shows an image, PDF, MP4, audio or text file in place, with a download button.
export const FilePreviewModal = ({ file, onClose }) => {
  const type = previewType(file);
  const [objectUrl, setObjectUrl] = useState(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let url = null;
    let cancelled = false;
    fileService.fetchBlob(file.url)
      .then(async (blob) => {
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
    const onKeyDown = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const loading = !error && !objectUrl && !text;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-ink/70 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="bg-card rounded-2xl w-full max-w-4xl shadow-modal max-h-[94vh] flex flex-col overflow-hidden"
        role="dialog" aria-modal="true" aria-label={`Preview of ${file.name}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-line">
          <FileTile file={file} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-medium text-ink">{file.name}</p>
            <p className="text-[11px] text-mute truncate">
              {[file.clientName || 'Agency', categoryLabel(file.category), formatFileSize(file.size),
                file.uploadedAt && format(new Date(file.uploadedAt), 'd MMM yyyy')].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button onClick={() => fileService.open(file.url, file.name).catch((err) => setError(err.message))} className="btn-line !px-2.5" title="Open in a new tab">
            <ExternalLink className="w-3.5 h-3.5" /><span className="hidden sm:inline">Open</span>
          </button>
          <button onClick={() => fileService.download(file.url, file.name).catch((err) => setError(err.message))} className="btn-ink !px-2.5">
            <Download className="w-3.5 h-3.5" /><span className="hidden sm:inline">Download</span>
          </button>
          <button onClick={onClose} aria-label="Close preview" className="p-1.5 rounded text-mute hover:bg-paper-2">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-[300px] bg-paper-2 flex items-center justify-center overflow-auto">
          {error && <p className="text-[13px] text-signal-600 px-6 text-center">{error}</p>}
          {loading && <Loader2 className="w-5 h-5 animate-spin text-mute" aria-label="Loading preview" />}
          {objectUrl && type === 'image' && <img src={objectUrl} alt={file.name} className="max-w-full max-h-[78vh] object-contain" />}
          {objectUrl && type === 'pdf' && <iframe src={objectUrl} title={file.name} className="w-full h-[78vh] bg-white" />}
          {objectUrl && type === 'video' && <video src={objectUrl} controls className="max-w-full max-h-[78vh] bg-ink" />}
          {objectUrl && type === 'audio' && <audio src={objectUrl} controls className="w-full max-w-md" />}
          {text && (
            <pre className="self-stretch w-full min-h-[300px] max-h-[78vh] overflow-auto p-5 text-[12.5px] leading-relaxed font-mono text-ink whitespace-pre-wrap bg-card">{text}</pre>
          )}
        </div>
      </div>
    </div>
  );
};

export default FilePreviewModal;
