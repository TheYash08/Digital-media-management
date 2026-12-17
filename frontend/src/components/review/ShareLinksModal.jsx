import React, { useEffect, useState } from 'react';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { X, Link2, Copy, Check, Lock, CalendarClock, Download, AlertCircle } from 'lucide-react';
import reviewService from '../../services/reviewService';

const inputClass =
  'w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

export const reviewUrl = (token) => `${window.location.origin}/r/${token}`;

const BLURB = {
  item: 'They can watch every version, comment on the timeline and approve. No account needed.',
  folder: 'They see every video in this folder (and the folders inside it), and comment on or approve each one.',
  project: 'They see every video in the project, and comment on or approve each one.'
};

// Create and manage the links a client uses to review a video, a folder or a
// whole project. target: { itemId } | { folderId } | { projectId }.
export const ShareLinksModal = ({ target, title, links, onClose, onChanged }) => {
  const kind = target.itemId ? 'item' : target.folderId ? 'folder' : 'project';
  const [form, setForm] = useState({ password: '', expiresInDays: '', allowDownload: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = async (link) => {
    try {
      await navigator.clipboard.writeText(reviewUrl(link.token));
      setCopied(link.id);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      // No clipboard access: select the link so it can be copied by hand.
      const el = document.querySelector(`[data-link="${link.id}"]`);
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
      }
      setError('Copying was blocked by the browser. The link is selected; press Ctrl+C to copy it.');
    }
  };

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await reviewService.createLink(target, {
        password: form.password || undefined,
        expiresInDays: form.expiresInDays ? Number(form.expiresInDays) : undefined,
        allowDownload: form.allowDownload
      });
      setForm({ password: '', expiresInDays: '', allowDownload: false });
      await onChanged();
      copy(res.link);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (link) => {
    if (!window.confirm('Turn this link off? Anyone who has it will no longer be able to open the review.')) return;
    try {
      await reviewService.revokeLink(link.id);
      await onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl w-full max-w-lg shadow-modal max-h-[92vh] flex flex-col" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <div className="min-w-0">
            <h3 id="share-title" className="font-display text-[19px] font-semibold text-ink">Share with the client</h3>
            <p className="text-[11px] text-mute mt-0.5">{BLURB[kind]}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
        </div>

        <div className="px-5 py-4 space-y-4 overflow-y-auto text-xs">
          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /><span>{error}</span>
            </div>
          )}

          {links.length > 0 && (
            <ul className="space-y-2">
              {links.map((l) => (
                <li key={l.id} className="border border-line rounded-xl p-3">
                  <div className="flex items-center gap-2">
                    <Link2 className="w-3.5 h-3.5 text-mute shrink-0" />
                    <code data-link={l.id} className="flex-1 truncate font-mono text-[11.5px] text-ink select-all">{reviewUrl(l.token)}</code>
                    <button onClick={() => copy(l)} className="btn-ink !px-2.5 !py-1.5 shrink-0">
                      {copied === l.id ? <><Check className="w-3.5 h-3.5" /> Copied</> : <><Copy className="w-3.5 h-3.5" /> Copy</>}
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-mute pl-5">
                    {l.hasPassword && <span className="inline-flex items-center gap-1"><Lock className="w-3 h-3" />Password</span>}
                    <span className="inline-flex items-center gap-1"><CalendarClock className="w-3 h-3" />{l.expiresAt ? `Expires ${format(new Date(l.expiresAt), 'd MMM')}` : 'No expiry'}</span>
                    {l.allowDownload && <span className="inline-flex items-center gap-1"><Download className="w-3 h-3" />Downloads on</span>}
                    <span>{l.lastOpenedAt ? `Opened ${formatDistanceToNowStrict(new Date(l.lastOpenedAt), { addSuffix: true })}` : 'Not opened yet'}</span>
                    <button onClick={() => revoke(l)} className="ml-auto text-signal-600 hover:underline font-medium">Turn off</button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={create} className="space-y-3 rounded-xl bg-paper-2/60 border border-line p-3">
            <div className="eyebrow">{links.length ? 'Another link' : 'New link'}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sl-pass" className="block eyebrow mb-1.5">Password <span className="normal-case tracking-normal">(optional)</span></label>
                <input id="sl-pass" type="text" autoComplete="off" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} placeholder="Leave empty for none" className={inputClass} maxLength={64} />
              </div>
              <div>
                <label htmlFor="sl-exp" className="block eyebrow mb-1.5">Expires</label>
                <select id="sl-exp" value={form.expiresInDays} onChange={(e) => setForm((f) => ({ ...f, expiresInDays: e.target.value }))} className={inputClass}>
                  <option value="">Never</option>
                  <option value="3">In 3 days</option>
                  <option value="7">In 7 days</option>
                  <option value="30">In 30 days</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-[12px] text-ink cursor-pointer">
              <input type="checkbox" checked={form.allowDownload} onChange={(e) => setForm((f) => ({ ...f, allowDownload: e.target.checked }))} className="accent-[#E5461C]" />
              Let the client download {kind === 'item' ? 'the video' : 'the videos'}
            </label>
            <button type="submit" disabled={busy} className="btn-ink w-full">{busy ? 'Creating…' : 'Create link and copy'}</button>
          </form>
          <p className="text-[11px] text-mute">
            Links are for “{title}”. {kind === 'item' ? 'Each new version shows up on the same link.' : 'Videos added here later show up on the same link.'}
          </p>
        </div>
      </div>
    </div>
  );
};

export default ShareLinksModal;
