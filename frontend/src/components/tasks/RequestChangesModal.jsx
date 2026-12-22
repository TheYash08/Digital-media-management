import React, { useState } from 'react';
import { Dialog } from '../ui/dialog';

export const RequestChangesModal = ({ isOpen, onClose, onSubmit, taskTitle, isLoading }) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  if (!isOpen) return null;

  const submit = (e) => {
    e.preventDefault();
    if (!reason.trim()) { setError('Say what needs to change, so they know what to fix.'); return; }
    setError('');
    onSubmit(reason.trim());
  };

  return (
    <Dialog title="Ask for changes" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="text-body text-mute">{taskTitle}</p>
        <label htmlFor="rc-reason" className="block mt-4 mb-1.5 text-body font-semibold">What should change?</label>
        <textarea id="rc-reason" data-autofocus rows={4} value={reason} onChange={(e) => setReason(e.target.value)} className="field resize-none"
          placeholder="Shorten the intro to 3 seconds and move the title higher." aria-invalid={!!error} aria-describedby={error ? 'rc-error' : undefined} />
        {error && <p id="rc-error" className="mt-1.5 text-small text-bad">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-line">Cancel</button>
          <button type="submit" disabled={isLoading} className="btn-ink">{isLoading ? 'Sending…' : 'Ask for changes'}</button>
        </div>
      </form>
    </Dialog>
  );
};

export default RequestChangesModal;
