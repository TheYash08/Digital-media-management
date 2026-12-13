import React, { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import fileService from '../../services/fileService';
import { FILE_CATEGORIES, extOf } from './fileUtils';

const inputClass =
  'w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

// Rename a file, file it under another client, or change its category.
export const EditFileModal = ({ file, clients = [], canMove = true, onClose, onSaved }) => {
  const ext = file.kind === 'upload' ? extOf(file.name) : '';
  const baseName = ext ? file.name.slice(0, -(ext.length + 1)) : file.name;
  const [name, setName] = useState(baseName);
  const [clientId, setClientId] = useState(file.clientId || '');
  const [category, setCategory] = useState(file.category || 'other');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const save = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError('Give the file a name.'); return; }
    const changes = {};
    const fullName = ext ? `${name.trim()}.${ext}` : name.trim();
    if (fullName !== file.name) changes.name = fullName;
    if (category !== file.category) changes.category = category;
    if (canMove && !file.taskId && (clientId || null) !== (file.clientId || null)) changes.clientId = clientId || null;
    if (!Object.keys(changes).length) { onClose(); return; }
    setSaving(true);
    setError('');
    try {
      const res = await fileService.update(file.id, changes);
      onSaved?.(res.file);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <form onSubmit={save} className="bg-card rounded-2xl w-full max-w-md shadow-modal" role="dialog" aria-modal="true" aria-labelledby="edit-file-title">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 id="edit-file-title" className="font-display text-[19px] font-semibold text-ink">Edit file</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3 text-xs">
          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /><span>{error}</span>
            </div>
          )}
          <div>
            <label htmlFor="ef-name" className="block eyebrow mb-1.5">Name</label>
            <div className="flex items-center gap-1.5">
              <input id="ef-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoFocus maxLength={160} />
              {ext && <span className="font-mono text-[12px] text-mute">.{ext}</span>}
            </div>
          </div>
          <div>
            <label htmlFor="ef-cat" className="block eyebrow mb-1.5">Category</label>
            <select id="ef-cat" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
              {FILE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          {canMove && (
            <div>
              <label htmlFor="ef-client" className="block eyebrow mb-1.5">Client</label>
              <select id="ef-client" value={clientId} onChange={(e) => setClientId(e.target.value)} disabled={!!file.taskId} className={`${inputClass} disabled:bg-paper-2 disabled:text-mute`}>
                <option value="">Agency (no client)</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {file.taskId && <p className="mt-1 text-[11px] text-mute">On a task, so it stays with that task's client.</p>}
            </div>
          )}
        </div>
        <div className="px-5 py-3 border-t border-line flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-line">Cancel</button>
          <button type="submit" disabled={saving} className="btn-ink">{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </div>
  );
};

export default EditFileModal;
