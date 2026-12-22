import React, { useState } from 'react';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { CalendarClock, Check, Copy, Download, Link2, Link2Off, Lock } from 'lucide-react';
import { Dialog, confirmDialog } from '../ui/dialog';
import { DropMenu } from '../ui/menu';
import { Field } from '../common/kit';
import reviewService from '../../services/reviewService';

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
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(null);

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
    if (!(await confirmDialog({ title: 'Turn this link off?', body: 'Anyone who has it can’t open the review any more. Their comments stay.', action: 'Turn off', danger: true }))) return;
    try {
      await reviewService.revokeLink(link.id);
      await onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Dialog title="Share with the client" onClose={onClose} width="max-w-lg">
      <p className="-mt-1 mb-5 text-body text-mute">{BLURB[kind]}</p>
      {error && <p role="alert" className="mb-4 rounded-xl bg-bad-soft px-4 py-3 text-body">{error}</p>}

      {links.length > 0 && (
        <ul className="mb-6 space-y-2">
          {links.map((l) => (
            <li key={l.id} className="rounded-xl border border-line-strong p-3 pl-4">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span data-link={l.id} className="block truncate text-body font-semibold select-all">{reviewUrl(l.token).replace(/^https?:\/\//, '')}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-mute">
                    <span>{l.lastOpenedAt ? `Opened ${formatDistanceToNowStrict(new Date(l.lastOpenedAt), { addSuffix: true })}` : 'Not opened yet'}</span>
                    {l.hasPassword && <span className="inline-flex items-center gap-1"><Lock className="w-3.5 h-3.5" aria-hidden="true" />Password</span>}
                    {l.expiresAt && <span className="inline-flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />Until {format(new Date(l.expiresAt), 'd MMM')}</span>}
                    {l.allowDownload && <span className="inline-flex items-center gap-1"><Download className="w-3.5 h-3.5" aria-hidden="true" />Can download</span>}
                  </span>
                </span>
                <button type="button" onClick={() => copy(l)} className="btn-line btn-sm">{copied === l.id ? <><Check className="w-4 h-4 text-ok" /> Copied</> : <><Copy className="w-4 h-4" /> Copy</>}</button>
                <DropMenu label="More for this link" width="w-44" items={[{ label: 'Turn off', icon: Link2Off, danger: true, onClick: () => revoke(l) }]} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={create}>
        {more ? (
          <div className="mb-5 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field id="sl-pass" label="Password" optional><input id="sl-pass" autoComplete="off" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} className="field" maxLength={64} /></Field>
              <Field id="sl-exp" label="Stops working">
                <select id="sl-exp" value={form.expiresInDays} onChange={(e) => setForm((f) => ({ ...f, expiresInDays: e.target.value }))} className="field">
                  <option value="">Never</option><option value="3">In 3 days</option><option value="7">In 7 days</option><option value="30">In 30 days</option>
                </select>
              </Field>
            </div>
            <label className="flex items-center gap-3 min-h-11 text-body cursor-pointer">
              <input type="checkbox" checked={form.allowDownload} onChange={(e) => setForm((f) => ({ ...f, allowDownload: e.target.checked }))} className="w-[18px] h-[18px] accent-purple" />
              Let the client download {kind === 'item' ? 'the video' : 'the videos'}
            </label>
          </div>
        ) : <button type="button" onClick={() => setMore(true)} className="btn-quiet !px-3 -ml-3 mb-3">Password, end date and downloads</button>}
        <button type="submit" disabled={busy} className={`${links.length ? 'btn-line' : 'btn-ink'} w-full`}><Link2 className="w-4 h-4" /> {busy ? 'Making the link…' : links.length ? 'Make another link' : 'Make a link and copy it'}</button>
      </form>
      <p className="mt-3 text-small text-mute">{kind === 'item' ? 'New versions show up on the same link.' : 'Videos you add later show up on the same link.'}</p>
    </Dialog>
  );
};

export default ShareLinksModal;
