import React, { useState } from 'react';
import { Dialog } from '../ui/dialog';
import { Field } from '../common/kit';
import fileService from '../../services/fileService';
import { FILE_CATEGORIES, extOf } from './fileUtils';

// Rename a file, file it under another client, or change its category.
export const EditFileModal = ({ file, clients = [], canMove = true, onClose, onSaved }) => {
  const ext = file.kind === 'upload' ? extOf(file.name) : '';
  const baseName = ext ? file.name.slice(0, -(ext.length + 1)) : file.name;
  const [name, setName] = useState(baseName);
  const [clientId, setClientId] = useState(file.clientId || '');
  const [category, setCategory] = useState(file.category || 'other');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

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
    <Dialog title="Edit file" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
        <Field id="ef-name" label="Name">
          <div className="flex items-center gap-2"><input id="ef-name" data-autofocus value={name} onChange={(e) => setName(e.target.value)} className="field" maxLength={160} />{ext && <span className="text-body text-mute">.{ext}</span>}</div>
        </Field>
        <Field id="ef-cat" label="Category"><select id="ef-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="field">{FILE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
        {canMove && (
          <Field id="ef-client" label="Client" hint={file.taskId ? 'It’s on a task, so it stays with that task’s client.' : undefined}>
            <select id="ef-client" value={clientId} onChange={(e) => setClientId(e.target.value)} disabled={!!file.taskId} className="field disabled:opacity-60"><option value="">General, no client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </Field>
        )}
        <div className="pt-2 flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={saving} className="btn-ink">{saving ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Dialog>
  );
};

export default EditFileModal;
