import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  ChevronRight, Share2, UploadCloud, Trash2, CheckCircle2, RotateCcw, Pencil, FolderInput, Link2, CheckSquare, Columns2
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import reviewService from '../../services/reviewService';
import taskService from '../../services/taskService';
import ReviewPlayer from '../../components/review/ReviewPlayer';
import CompareView from '../../components/review/CompareView';
import ShareLinksModal from '../../components/review/ShareLinksModal';
import UploadDraftModal from '../../components/review/UploadDraftModal';
import usePolling from '../../components/review/usePolling';
import useLive from '../../components/review/useLive';
import { LABELS, RevisionBadge } from '../../components/review/workspaceUi';
import { formatStatusBadge } from '../../utils/formatters';
import { Menu, MoveModal, NameModal } from './ProjectPage';

const selectClass =
  'text-[12px] px-2 py-1.5 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

// Link this video to a task (optional): approving it then finishes the task.
const TaskLinkModal = ({ current, onClose, onSave }) => {
  const [tasks, setTasks] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    taskService.getTasks().then((res) => setTasks(res.tasks || [])).catch(() => setTasks([]));
  }, []);
  const list = (tasks || [])
    .filter((t) => t.status !== 'finished' || t.id === current)
    .filter((t) => `${t.title} ${t.clientName || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const pick = async (id) => { setBusy(true); try { await onSave(id); } finally { setBusy(false); } };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
      <div className="bg-card rounded-2xl w-full max-w-md shadow-modal" role="dialog" aria-modal="true" aria-label="Link to a task">
        <div className="px-5 py-3.5 border-b border-line">
          <h3 className="font-display text-[18px] font-semibold text-ink">Link to a task</h3>
          <p className="text-[11.5px] text-mute mt-0.5">Optional. When the client approves or asks for changes, the task moves with it.</p>
        </div>
        <div className="p-3 border-b border-line">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks…" aria-label="Search tasks"
            className="w-full text-[13px] px-2.5 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50" />
        </div>
        <div className="max-h-[45vh] overflow-y-auto divide-y divide-line">
          {tasks === null ? <p className="p-5 text-center text-[12.5px] text-mute">Loading tasks…</p>
            : list.length === 0 ? <p className="p-5 text-center text-[12.5px] text-mute">No open task matches.</p>
              : list.map((t) => (
                <button key={t.id} disabled={busy} onClick={() => pick(t.id)}
                  className={`w-full text-left px-4 py-2.5 hover:bg-paper-2/70 ${t.id === current ? 'bg-signal-50' : ''}`}>
                  <div className="text-[13px] font-medium text-ink truncate">{t.title}</div>
                  <div className="text-[11.5px] text-mute">{t.clientName || 'No client'}</div>
                </button>
              ))}
        </div>
        <div className="px-5 py-3 border-t border-line flex justify-between gap-2">
          {current ? <button onClick={() => pick(null)} disabled={busy} className="btn-line text-signal-600">Unlink task</button> : <span />}
          <button onClick={onClose} className="btn-line">Close</button>
        </div>
      </div>
    </div>
  );
};

// One video in the review workspace: its versions, the player with
// timecoded comments and drawings, status, task link and client sharing.
export const ItemPage = () => {
  const { itemId } = useParams();
  const navigate = useNavigate();
  const { user, isOwner } = useAuth();
  const { showToast } = useNotifications();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [people, setPeople] = useState([]);

  useEffect(() => {
    reviewService.people().then((res) => setPeople(res.people || [])).catch(() => setPeople([]));
  }, []);
  const latestRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await reviewService.getItem(itemId);
      setData(res);
      setError('');
      const ready = res.assets.filter((a) => a.status === 'ready');
      const newest = ready[ready.length - 1]?.id || null;
      const prevLatest = latestRef.current;
      // Follow a new version if you were watching the latest one.
      setActiveId((cur) => (ready.some((a) => a.id === cur) && cur !== prevLatest ? cur : newest));
      latestRef.current = newest;
    } catch (err) {
      setError(err.message || 'Could not open this video.');
    }
  }, [itemId]);

  useEffect(() => { load(); }, [load]);
  const live = useLive(() => reviewService.live({ item: itemId }), load, !!data, itemId);
  // With live updates on, polling is only a safety net.
  usePolling(load, live ? 30000 : 5000, !!data && !uploading && !dialog && !comparing);

  if (error && !data) {
    return (
      <div className="panel p-8 text-center max-w-md mx-auto mt-10">
        <p className="text-[13px] text-ink">{error}</p>
        <Link to="/reviews" className="btn-line mt-4">Back to Reviews</Link>
      </div>
    );
  }
  if (!data) return <div className="eyebrow p-10 text-center">Opening video</div>;

  const { item, project, path, task, can, links, storage, revision } = data;
  const assets = data.assets.filter((a) => a.status === 'ready');
  const latest = assets[assets.length - 1];
  const active = assets.find((a) => a.id === activeId) || latest;
  const nextVersion = (data.assets.reduce((m, a) => Math.max(m, a.version), 0) || 0) + 1;
  const parentUrl = path.length ? `/reviews/${project.id}/f/${path[path.length - 1].id}` : `/reviews/${project.id}`;

  const merge = (comment) => setData((d) => ({ ...d, comments: [...d.comments.filter((c) => c.id !== comment.id), comment] }));
  const update = async (fields, ok) => {
    try {
      await reviewService.updateItem(item.id, fields);
      if (ok) showToast(ok, 'success');
      setDialog(null);
      load();
    } catch (err) {
      showToast(err.message, 'error');
      throw err;
    }
  };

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
    const only = assets.length === 1;
    if (!active || !window.confirm(only
      ? `v${active.version} is the only version. Deleting it removes “${item.name}” completely. Continue?`
      : `Delete v${active.version} and its comments? This cannot be undone.`)) return;
    try {
      const res = await reviewService.deleteAsset(active.id);
      showToast(`v${active.version} deleted`, 'success');
      if (res.itemDeleted) { navigate(parentUrl); return; }
      setActiveId(null);
      load();
    } catch (err) { showToast(err.message, 'error'); }
  };
  const deleteItem = async () => {
    if (!window.confirm(`Delete “${item.name}” and all its versions? This cannot be undone.`)) return;
    try {
      await reviewService.deleteItem(item.id);
      showToast('Video deleted', 'success');
      navigate(parentUrl);
    } catch (err) { showToast(err.message, 'error'); }
  };

  const canDeleteVersion = active && (isOwner || active.uploadedBy === user?.id);
  const uploadsOff = storage.mode === 'off';

  return (
    <div className="space-y-4">
      <nav className="flex items-center flex-wrap gap-1 text-[12px] text-mute" aria-label="Breadcrumb">
        <Link to="/reviews" className="hover:text-ink">Reviews</Link>
        <ChevronRight className="w-3 h-3" />
        <Link to={`/reviews/${project.id}`} className="hover:text-ink">{project.name}</Link>
        {path.map((p) => (
          <React.Fragment key={p.id}>
            <ChevronRight className="w-3 h-3" />
            <Link to={`/reviews/${project.id}/f/${p.id}`} className="hover:text-ink">{p.name}</Link>
          </React.Fragment>
        ))}
        {live && <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-[#1E7A44]" title="Updates appear instantly"><span className="w-1.5 h-1.5 rounded-full bg-[#1E7A44] animate-pulse" />Live</span>}
      </nav>

      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title !text-[24px] sm:!text-[28px] truncate max-w-[80vw]">{item.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-mute">
            <select value={item.label} onChange={(e) => update({ label: e.target.value })} className={selectClass} aria-label="Status">
              {Object.entries(LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <RevisionBadge rounds={revision.rounds} free={revision.free} />
            {revision.free !== null && revision.fee && <span className="text-faint">Extra revisions: {revision.fee}</span>}
            {task ? (
              <Link to={`/tasks?taskId=${task.id}`} className="inline-flex items-center gap-1.5 hover:text-ink">
                <CheckSquare className="w-3.5 h-3.5" /> {task.title} {formatStatusBadge(task.status)}
              </Link>
            ) : can.manage ? (
              <button onClick={() => setDialog({ type: 'task' })} className="inline-flex items-center gap-1 hover:text-ink">
                <Link2 className="w-3.5 h-3.5" /> Link a task
              </button>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {assets.length > 1 && (
            <button onClick={() => setComparing((c) => !c)} className={`btn-line ${comparing ? '!border-ink' : ''}`} aria-pressed={comparing}>
              <Columns2 className="w-3.5 h-3.5" /> {comparing ? 'Back to review' : 'Compare'}
            </button>
          )}
          {can.share && (
            <button onClick={() => setDialog({ type: 'share' })} className="btn-line" disabled={!assets.length}>
              <Share2 className="w-3.5 h-3.5" /> Share{links.length ? <span className="num text-mute ml-0.5">{links.length}</span> : null}
            </button>
          )}
          {can.upload && !uploadsOff && (
            <button onClick={() => setUploading(true)} className="btn-ink">
              <UploadCloud className="w-3.5 h-3.5" /> Upload v{nextVersion}
            </button>
          )}
          <Menu label="Video actions" items={[
            can.manage && { label: 'Rename', icon: Pencil, onClick: () => setDialog({ type: 'rename' }) },
            can.manage && { label: 'Move to folder', icon: FolderInput, onClick: () => setDialog({ type: 'move' }) },
            can.manage && task && { label: 'Change linked task', icon: Link2, onClick: () => setDialog({ type: 'task' }) },
            can.delete && { label: 'Delete video', icon: Trash2, danger: true, onClick: deleteItem }
          ]} />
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

      {revision.free !== null && revision.rounds > revision.free && (
        <div className="rounded-xl px-4 py-2.5 text-[12.5px] bg-signal-50 border border-signal-200 text-signal-800">
          The client has used all {revision.free} free revision{revision.free === 1 ? '' : 's'}. {revision.rounds - revision.free} billable
          revision{revision.rounds - revision.free === 1 ? '' : 's'} so far{revision.fee ? ` at ${revision.fee} each` : ''}: remember to invoice.
        </div>
      )}

      {storage.mode === 'local' && (
        <div className="rounded-xl px-4 py-2.5 text-[12px] bg-[#FCEFD9] border border-[#F1D9A8] text-[#6B4504]">
          Videos uploaded here are saved on this computer only, so the live site and clients can’t play them. Add the R2 keys to
          backend/.env (same as on Vercel) and restart, so uploads go to cloud storage.
        </div>
      )}
      {uploadsOff && (
        <div className="rounded-xl px-4 py-3 text-[12.5px] bg-[#FCEFD9] border border-[#F1D9A8] text-[#6B4504]">
          Uploads are off on this server: video storage (Cloudflare R2) isn’t set up yet.
        </div>
      )}

      {assets.length === 0 ? (
        <div className="panel p-10 text-center text-[13px] text-mute">This version is still uploading. It appears here when it’s done.</div>
      ) : comparing && assets.length > 1 ? (
        <CompareView
          assets={assets}
          initialLeft={assets[assets.length - 2].id}
          initialRight={assets[assets.length - 1].id}
          onClose={() => setComparing(false)}
        />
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
          people={people}
          onResolve={onResolve}
          onDelete={onDelete}
          topRight={canDeleteVersion && (
            <button onClick={deleteVersion} className="p-1.5 rounded-md text-[#FFFDF8]/60 hover:text-white hover:bg-white/10" title={`Delete v${active.version}`} aria-label={`Delete v${active.version}`}>
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        />
      )}

      {dialog?.type === 'share' && (
        <ShareLinksModal target={{ itemId: item.id }} title={item.name} links={links} onClose={() => setDialog(null)} onChanged={load} />
      )}
      {dialog?.type === 'rename' && (
        <NameModal title="Rename video" initial={item.name} action="Rename" onClose={() => setDialog(null)} onSave={(name) => update({ name })} />
      )}
      {dialog?.type === 'move' && (
        <MoveModal title={`Move “${item.name}”`} allFolders={data.allFolders} current={item.folderId} onClose={() => setDialog(null)}
          onMove={(to) => update({ folderId: to }, 'Video moved')} />
      )}
      {dialog?.type === 'task' && (
        <TaskLinkModal current={item.taskId} onClose={() => setDialog(null)}
          onSave={(taskId) => update({ taskId }, taskId ? 'Task linked' : 'Task unlinked')} />
      )}
      {uploading && (
        <UploadDraftModal
          target={{ itemId: item.id }}
          nextVersion={nextVersion}
          where={item.name}
          maxBytes={storage.maxBytes}
          onClose={() => setUploading(false)}
          onUploaded={(asset) => setActiveId(asset.id)}
          onDone={() => { showToast(`v${nextVersion} uploaded`, 'success'); load(); }}
        />
      )}
    </div>
  );
};

export default ItemPage;
