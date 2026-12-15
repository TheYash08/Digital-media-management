import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import { ArrowLeft, Share2, UploadCloud, Trash2, CheckCircle2, RotateCcw, Film } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import reviewService from '../../services/reviewService';
import { formatStatusBadge } from '../../utils/formatters';
import ReviewPlayer from '../../components/review/ReviewPlayer';
import ShareLinksModal from '../../components/review/ShareLinksModal';
import UploadDraftModal from '../../components/review/UploadDraftModal';
import usePolling from '../../components/review/usePolling';

// The team's review screen for one task: every draft version, the client's
// and team's timecoded comments, and the links shared with the client.
export const ReviewPage = () => {
  const { taskId } = useParams();
  const { user, isOwner } = useAuth();
  const { showToast } = useNotifications();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [uploading, setUploading] = useState(null); // { file }
  const latestRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await reviewService.getTask(taskId);
      setData(res);
      setError('');
      const ready = res.assets.filter((a) => a.status === 'ready');
      const newest = ready[ready.length - 1]?.id || null;
      const prevLatest = latestRef.current;
      // Follow a new version if you were watching the latest one.
      setActiveId((cur) => (ready.some((a) => a.id === cur) && cur !== prevLatest ? cur : newest));
      latestRef.current = newest;
    } catch (err) {
      setError(err.message || 'Could not load the review.');
    }
  }, [taskId]);

  useEffect(() => { load(); }, [load]);
  usePolling(load, 5000, !!data && !uploading);

  if (error && !data) {
    return (
      <div className="panel p-8 text-center max-w-md mx-auto mt-10">
        <p className="text-[13px] text-ink">{error}</p>
        <Link to="/tasks" className="btn-line mt-4">Back to tasks</Link>
      </div>
    );
  }
  if (!data) return <div className="eyebrow p-10 text-center">Loading review</div>;

  const { task, can, links, storage } = data;
  const assets = data.assets.filter((a) => a.status === 'ready');
  const latest = assets[assets.length - 1];
  const active = assets.find((a) => a.id === activeId) || latest;
  const nextVersion = (data.assets.reduce((m, a) => Math.max(m, a.version), 0) || 0) + 1;

  const merge = (comment) => setData((d) => ({ ...d, comments: [...d.comments.filter((c) => c.id !== comment.id), comment] }));

  const onPost = async (payload) => {
    const res = await reviewService.addComment(payload.assetId, payload);
    merge(res.comment);
    return res.comment;
  };
  const onResolve = async (c, resolved) => {
    try { merge((await reviewService.setResolved(c.id, resolved)).comment); } catch (err) { showToast(err.message, 'error'); }
  };
  const onDelete = async (c) => {
    if (!window.confirm('Delete this comment?')) return;
    try {
      await reviewService.deleteComment(c.id);
      setData((d) => ({ ...d, comments: d.comments.filter((x) => x.id !== c.id && x.parentId !== c.id) }));
    } catch (err) { showToast(err.message, 'error'); }
  };
  const deleteVersion = async () => {
    if (!active || !window.confirm(`Delete v${active.version} and its comments? This cannot be undone.`)) return;
    try {
      await reviewService.deleteAsset(active.id);
      showToast(`v${active.version} deleted`, 'success');
      setActiveId(null);
      load();
    } catch (err) { showToast(err.message, 'error'); }
  };

  const canDeleteVersion = active && (isOwner || active.uploadedBy === user?.id);
  const uploadsOff = storage.mode === 'off';

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="min-w-0">
          <Link to={`/tasks?taskId=${task.id}`} className="inline-flex items-center gap-1 text-[12px] text-mute hover:text-ink mb-2">
            <ArrowLeft className="w-3.5 h-3.5" /> Task
          </Link>
          <div className="eyebrow mb-1.5">Review{task.clientName ? <> &nbsp;/&nbsp; {task.clientName}</> : null}</div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="page-title !text-[24px] sm:!text-[28px] truncate max-w-[70vw]">{task.title}</h1>
            {formatStatusBadge(task.status)}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {can.share && (
            <button onClick={() => setSharing(true)} className="btn-line" disabled={!assets.length} title={assets.length ? '' : 'Upload a draft first'}>
              <Share2 className="w-3.5 h-3.5" /> Share with client{links.length ? <span className="num text-mute ml-0.5">{links.length}</span> : null}
            </button>
          )}
          {can.upload && !uploadsOff && (
            <button onClick={() => setUploading({ file: null })} className="btn-ink">
              <UploadCloud className="w-3.5 h-3.5" /> Upload v{nextVersion}
            </button>
          )}
        </div>
      </div>

      {latest?.decision && (
        <div className={`flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-[12.5px] border ${latest.decision === 'approved' ? 'bg-[#E3F2E8] border-[#B9DEC6] text-[#1E5E36]' : 'bg-signal-50 border-signal-200 text-signal-800'}`}>
          {latest.decision === 'approved' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <RotateCcw className="w-4 h-4 shrink-0" />}
          <span>
            <strong>{latest.decisionBy}</strong> {latest.decision === 'approved' ? 'approved' : 'asked for changes on'} v{latest.version}
            {latest.decidedAt ? ` · ${format(new Date(latest.decidedAt), 'd MMM, h:mm a')}` : ''}
            {latest.decisionNote ? <> · “{latest.decisionNote}”</> : null}
          </span>
        </div>
      )}

      {uploadsOff && (
        <div className="rounded-xl px-4 py-3 text-[12.5px] bg-[#FCEFD9] border border-[#F1D9A8] text-[#6B4504]">
          Video review uploads aren't switched on for this server yet. They need a Cloudflare R2 bucket (see the setup notes).
        </div>
      )}

      {assets.length === 0 ? (
        <button
          type="button"
          disabled={!can.upload || uploadsOff}
          onClick={() => setUploading({ file: null })}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); if (can.upload && !uploadsOff) setUploading({ file: e.dataTransfer.files?.[0] || null }); }}
          className="w-full panel border-dashed border-2 py-16 text-center hover:border-ink/40 disabled:hover:border-line disabled:cursor-default"
        >
          <Film className="w-7 h-7 mx-auto text-faint" />
          <p className="mt-3 font-display text-[18px] font-semibold text-ink">No drafts yet</p>
          <p className="mt-1 text-[12.5px] text-mute max-w-sm mx-auto">
            {can.upload ? 'Drop the first cut here. Then share a link and the client can comment right on the timeline.' : 'The editor hasn’t uploaded a draft yet.'}
          </p>
        </button>
      ) : (
        <ReviewPlayer
          assets={assets}
          activeAssetId={active?.id}
          onSelectAsset={setActiveId}
          comments={data.comments}
          viewer={{
            kind: 'team', name: user?.name, canResolve: true, allowInternal: true,
            canDelete: (c) => c.authorType === 'team' && (isOwner || c.userId === user?.id)
          }}
          onPost={onPost}
          onResolve={onResolve}
          onDelete={onDelete}
          topRight={canDeleteVersion && (
            <button onClick={deleteVersion} className="p-1.5 rounded-md text-[#FFFDF8]/60 hover:text-white hover:bg-white/10" title={`Delete v${active.version}`} aria-label={`Delete v${active.version}`}>
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        />
      )}

      {sharing && (
        <ShareLinksModal taskId={task.id} taskTitle={task.title} links={links} onClose={() => setSharing(false)} onChanged={load} />
      )}
      {uploading && (
        <UploadDraftModal
          taskId={task.id}
          nextVersion={nextVersion}
          maxBytes={storage.maxBytes}
          initialFile={uploading.file}
          onClose={() => setUploading(null)}
          onUploaded={(asset) => {
            setUploading(null);
            showToast(`v${asset.version} uploaded`, 'success');
            setActiveId(asset.id);
            load();
          }}
        />
      )}
    </div>
  );
};

export default ReviewPage;
