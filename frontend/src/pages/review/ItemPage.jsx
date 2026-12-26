import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import { Check, CheckSquare, ChevronDown, ChevronLeft, ChevronRight, Columns2, FolderInput, Link2, MoreHorizontal, Pencil, Search, Share2, Trash2, UploadCloud } from 'lucide-react';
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
import useReviewSync from '../../components/review/useReviewSync';
import VideoSearch from '../../components/review/VideoSearch';
import { keepSame, mergeComments, putComment, withReaction } from '../../components/review/reviewUtils';
import ApprovedMoment from '../../components/review/ApprovedMoment';
import { PanelToggle, Room, RoomBar, RoomLoading, RoomMessage, Stepper, VersionSwitch, usePanel } from '../../components/review/ReviewRoom';
import { LABELS, revisionText } from '../../components/review/workspaceUi';
import Toast from '../../components/common/Toast';
import { DropMenu } from '../../components/ui/menu';
import { Dialog, confirmDialog } from '../../components/ui/dialog';
import { formatStatusBadge } from '../../utils/formatters';
import { MoveModal, NameModal } from './ProjectPage';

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
    <Dialog title="Link to a task" onClose={onClose} footer={current && <button type="button" onClick={() => pick(null)} disabled={busy} className="btn-line">Unlink this task</button>}>
      <p className="text-body text-mute">When the client approves or asks for changes, the task moves with it.</p>
      <input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" className="field mt-4" />
      <div className="mt-2 -mx-2 max-h-[45dvh] overflow-y-auto">
        {tasks === null ? <p className="p-3 text-body text-mute">Loading tasks…</p>
          : list.length === 0 ? <p className="p-3 text-body text-mute">No open task matches.</p>
            : list.map((t) => (
              <button key={t.id} type="button" disabled={busy} onClick={() => pick(t.id)} className={`menu-item min-h-12 ${t.id === current ? 'bg-purple-soft' : ''}`}>
                <span className="min-w-0"><span className="block font-semibold truncate">{t.title}</span>{t.clientName && <span className="block text-small text-mute">{t.clientName}</span>}</span>
              </button>
            ))}
      </div>
    </Dialog>
  );
};

// One video in the review workspace: its versions, the player with
// timecoded comments and drawings, status, task link and client sharing.
// Each video starts fresh, so going to the next one can't show the last one's state.
export const ItemPage = () => {
  const { itemId } = useParams();
  return <VideoPage key={itemId} itemId={itemId} />;
};

const VideoPage = ({ itemId }) => {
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
  const [panel, setPanel] = usePanel();
  const [seenAt, setSeenAt] = useState(null); // from the last visit; stays put while the page is open
  const loadRef = useRef(null);

  useEffect(() => {
    reviewService.people().then((res) => setPeople(res.people || [])).catch(() => setPeople([]));
  }, []);
  const latestRef = useRef(null);
  const timeRef = useRef(0);
  const decisionRef = useRef(null); // last decision seen, to notice an approval as it happens
  const [moment, setMoment] = useState(null);
  const { loaded, sync } = useReviewSync({
    load: () => loadRef.current(),
    fetchChanges: (since) => reviewService.changes(itemId, since),
    apply: (res) => setData((d) => { const comments = mergeComments(d.comments, res.comments, res.removed); return comments === d.comments ? d : { ...d, comments }; })
  });

  const load = useCallback(async () => {
    try {
      const res = await reviewService.getItem(itemId);
      setData((d) => ({ ...res, comments: keepSame(d?.comments, res.comments) }));
      if (!latestRef.current) setSeenAt(res.seenAt);
      loaded(res);
      setError('');
      const ready = res.assets.filter((a) => a.status === 'ready');
      const newest = ready[ready.length - 1]?.id || null;
      const prevLatest = latestRef.current;
      // Follow a new version if you were watching the latest one.
      setActiveId((cur) => (ready.some((a) => a.id === cur) && cur !== prevLatest ? cur : newest));
      latestRef.current = newest;
      const last = ready[ready.length - 1];
      const seen = `${last?.id}:${last?.decision || ''}`;
      if (decisionRef.current === `${last?.id}:` && last?.decision === 'approved') setMoment({ title: `v${last.version} approved`, note: last.decisionBy ? `by ${last.decisionBy.replace(' (client)', '')}` : '' });
      decisionRef.current = seen;
    } catch (err) {
      setError(err.message || 'Could not open this video.');
    }
  }, [itemId, loaded]);
  loadRef.current = load;

  useEffect(() => { load(); }, [load]);
  const live = useLive(() => reviewService.live({ item: itemId }), sync, !!data, itemId);
  // With live updates on, polling is only a safety net.
  usePolling(sync, live ? 30000 : 5000, !!data && !uploading && !dialog && !comparing);

  useEffect(() => { if (data?.item) document.title = `${data.item.name} | Velnox`; }, [data?.item]);

  // Remember how far this person has read, shortly after anything new shows up.
  const total = data?.comments.length;
  useEffect(() => {
    if (total === undefined) return undefined;
    const t = setTimeout(() => { if (document.visibilityState === 'visible') reviewService.seen(itemId).catch(() => {}); }, 1500);
    return () => clearTimeout(t);
  }, [total, itemId]);

  const viewer = useMemo(() => ({
    kind: 'team', id: user?.id, name: user?.name, canResolve: true, allowInternal: true,
    canDelete: (c) => c.authorType === 'team' && (isOwner || c.userId === user?.id)
  }), [user?.id, user?.name, isOwner]);

  if (error && !data) {
    return (
      <Room>
        <RoomBar back="/reviews" backLabel="Back to Reviews" title="Reviews" />
        <RoomMessage title="This video didn’t open">{error}</RoomMessage>
      </Room>
    );
  }
  if (!data) return <Room><RoomLoading label="Opening the video" /></Room>;

  const { item, project, path, task, can, links, storage, revision } = data;
  const assets = data.assets.filter((a) => a.status === 'ready');
  const latest = assets[assets.length - 1];
  const active = assets.find((a) => a.id === activeId) || latest;
  const nextVersion = (data.assets.reduce((m, a) => Math.max(m, a.version), 0) || 0) + 1;
  const parentUrl = path.length ? `/reviews/${project.id}/f/${path[path.length - 1].id}` : `/reviews/${project.id}`;

  const merge = (comment) => setData((d) => ({ ...d, comments: putComment(d.comments, comment) }));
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
    merge({ ...c, resolved });
    try { merge((await reviewService.setResolved(c.id, resolved)).comment); } catch (err) { merge(c); showToast(err.message, 'error'); }
  };
  const onReact = async (c, emoji, on) => {
    merge(withReaction(c, emoji, on, user?.name));
    try { merge((await reviewService.react(c.id, emoji, on)).comment); } catch (err) { merge(c); showToast(err.message, 'error'); }
  };
  const onDelete = async (c) => {
    if (!(await confirmDialog({ title: 'Delete this comment?', body: c.parentId ? 'The reply is deleted for good.' : 'The comment and its replies are deleted for good.', action: 'Delete', danger: true }))) return;
    try {
      await reviewService.deleteComment(c.id);
      setData((d) => ({ ...d, comments: d.comments.filter((x) => x.id !== c.id && x.parentId !== c.id) }));
    } catch (err) { showToast(err.message, 'error'); }
  };
  const deleteVersion = async () => {
    const only = assets.length === 1;
    if (!active || !(await confirmDialog(only
      ? { title: `Delete v${active.version}?`, body: `It is the only version, so “${item.name}” and its comments go too. The owner can bring it back for 7 days.`, action: 'Delete video', danger: true }
      : { title: `Delete v${active.version}?`, body: 'Its comments go too. Other versions stay. The owner can bring it back for 7 days.', action: `Delete v${active.version}`, danger: true }))) return;
    try {
      const res = await reviewService.deleteAsset(active.id);
      showToast(`v${active.version} deleted`, 'success');
      if (res.itemDeleted) { navigate(parentUrl); return; }
      setActiveId(null);
      load();
    } catch (err) { showToast(err.message, 'error'); }
  };
  const deleteItem = async () => {
    if (!(await confirmDialog({ title: `Delete ${item.name}?`, body: 'Every version and every comment on it goes. The owner can bring it back for 7 days.', action: 'Delete video', danger: true }))) return;
    try {
      await reviewService.deleteItem(item.id);
      showToast('Video deleted', 'success');
      navigate(parentUrl);
    } catch (err) { showToast(err.message, 'error'); }
  };

  const canDeleteVersion = active && (isOwner || active.uploadedBy === user?.id);
  const uploadsOff = storage.mode === 'off';

  const canUpload = can.upload && !uploadsOff;
  const usedUp = revision.free !== null && revision.rounds > revision.free;
  const revisions = revisionText(revision);
  const label = LABELS[item.label] || LABELS.none;

  const statusItems = Object.entries(LABELS).map(([k, v]) => ({ label: v.label, checked: item.label === k, onClick: () => update({ label: k }).catch(() => {}) }));
  const statusMenu = (align, className) => (
    <DropMenu label="Status" align={align} width="w-48" className={className} items={statusItems}
      trigger={<button type="button" className="btn-glass btn-sm" aria-label={`Status: ${label.label}. Change`}>{item.label === 'approved' && <Check className="w-4 h-4 text-purple-bright" />}{label.label}<ChevronDown className="w-4 h-4 -mr-1" /></button>} />
  );

  // Above the comments: only what someone must not miss.
  const asideTop = (latest?.decision || usedUp) && (
    <div className="mx-4 mb-2 pb-3 space-y-2 border-b border-line-dark text-body">
      {latest?.decision && (
        <p><strong>{latest.decisionBy?.replace(' (client)', '')}</strong> {latest.decision === 'approved' ? 'approved' : 'asked for changes to'} v{latest.version}{latest.decidedAt ? <span className="text-mute-dark"> {format(new Date(latest.decidedAt), 'd MMM, h:mm a')}</span> : ''}
          {latest.decisionNote && <span className="block text-white/85">“{latest.decisionNote}”</span>}</p>
      )}
      {usedUp && <p>All {revision.free} free revisions are used. {revisions}{revision.fee ? ` at ${revision.fee} each` : ''}: remember to invoice.</p>}
    </div>
  );

  const details = (
    <div className="mx-4 pt-4 pb-4 border-b border-line-dark text-body space-y-3">
      <div className="flex items-center justify-between gap-2">
        {statusMenu('left')}
        {live && <span className="inline-flex items-center gap-1.5 text-small text-mute-dark" title="New comments appear by themselves"><span className="w-1.5 h-1.5 rounded-full bg-purple-bright" /> Live</span>}
      </div>
      {revisions && <p className="text-mute-dark">{revisions}{revision.free !== null && revision.fee ? `. Extra ones cost ${revision.fee}.` : ''}</p>}
      {task ? (
        <Link to={`/tasks?taskId=${task.id}`} className="flex items-center gap-2 min-w-0 min-h-6 hover:underline underline-offset-2"><CheckSquare className="w-4 h-4 shrink-0 text-mute-dark" /><span className="truncate">{task.title}</span><span className="shrink-0 px-2 py-0.5 rounded-full bg-white/10 text-small [&>span]:text-white">{formatStatusBadge(task.status)}</span></Link>
      ) : can.manage && (
        <button type="button" onClick={() => setDialog({ type: 'task' })} className="flex items-center gap-2 min-h-6 font-semibold text-purple-bright hover:text-white"><Link2 className="w-4 h-4" /> Link a task</button>
      )}
      {uploadsOff ? <p className="text-small text-mute-dark">Uploads are off: video storage isn’t set up on this server yet.</p>
        : storage.mode === 'local' && isOwner && <p className="text-small text-mute-dark">Videos added here are kept on this computer, so clients can’t play them.</p>}
    </div>
  );

  const crumbs = [{ name: project.name, to: `/reviews/${project.id}` }, ...path.map((p) => ({ name: p.name, to: `/reviews/${project.id}/f/${p.id}` }))];
  const place = crumbs.map((c, i) => <React.Fragment key={c.to}>{i > 0 && <span aria-hidden="true"> / </span>}<Link to={c.to} className="hover:text-white hover:underline underline-offset-2">{c.name}</Link></React.Fragment>);

  return (
    <>
      <Room>
        <RoomBar back={parentUrl} backLabel={`Back to ${path.length ? path[path.length - 1].name : project.name}`} title={item.name} sub={place}>
          <Stepper at={data.neighbours} onGo={(id) => navigate(`/reviews/item/${id}`)} />
          <VersionSwitch assets={assets} value={active?.id} onChange={(id) => { setComparing(false); setActiveId(id); }} />
          <div className="ml-auto flex items-center gap-1 sm:gap-2 shrink-0">
            {statusMenu('right', 'max-lg:hidden')}
            {can.share && <button type="button" onClick={() => setDialog({ type: 'share' })} className="btn-glass btn-sm max-sm:hidden" disabled={!assets.length}><Share2 className="w-4 h-4" /> Share</button>}
            {canUpload && <button type="button" onClick={() => setUploading(true)} className="btn-ink btn-sm max-sm:hidden"><UploadCloud className="w-4 h-4" /> Upload v{nextVersion}</button>}
            <button type="button" onClick={() => setDialog({ type: 'search' })} aria-label="Search videos" title="Search videos" className="btn-icon max-sm:hidden"><Search className="w-[18px] h-[18px]" /></button>
            <DropMenu label="More for this video" width="w-60" trigger={<button type="button" className="btn-icon" aria-label="More for this video"><MoreHorizontal className="w-5 h-5" /></button>} items={[
              canUpload && { label: `Upload v${nextVersion}`, icon: UploadCloud, onClick: () => setUploading(true) },
              can.share && assets.length > 0 && { label: links.length ? `Share links (${links.length})` : 'Share with a client', icon: Share2, onClick: () => setDialog({ type: 'share' }) },
              task && { label: 'Open the task', hint: task.title, icon: CheckSquare, onClick: () => navigate(`/tasks?taskId=${task.id}`) },
              assets.length > 1 && { label: 'Compare versions', icon: Columns2, onClick: () => setComparing(true) },
              data.neighbours?.prev && { label: 'Previous video', icon: ChevronLeft, onClick: () => navigate(`/reviews/item/${data.neighbours.prev}`) },
              data.neighbours?.next && { label: 'Next video', icon: ChevronRight, onClick: () => navigate(`/reviews/item/${data.neighbours.next}`) },
              { label: 'Search videos', icon: Search, onClick: () => setDialog({ type: 'search' }) },
              can.manage && 'line',
              can.manage && { label: 'Rename', icon: Pencil, onClick: () => setDialog({ type: 'rename' }) },
              can.manage && { label: 'Move to folder', icon: FolderInput, onClick: () => setDialog({ type: 'move' }) },
              can.manage && task && { label: 'Change linked task', icon: Link2, onClick: () => setDialog({ type: 'task' }) },
              (canDeleteVersion || can.delete) && 'line',
              canDeleteVersion && { label: `Delete v${active.version}`, icon: Trash2, danger: true, onClick: deleteVersion },
              can.delete && { label: 'Delete video', icon: Trash2, danger: true, onClick: deleteItem }
            ]} />
            {assets.length > 0 && !comparing && <PanelToggle open={panel} onChange={setPanel} />}
          </div>
        </RoomBar>

        {assets.length === 0 ? (
          <RoomMessage title="Still uploading">This version appears here as soon as it’s ready.</RoomMessage>
        ) : comparing && assets.length > 1 ? (
          <CompareView
            assets={assets}
            initialLeft={assets[assets.length - 2].id}
            initialRight={assets[assets.length - 1].id}
            startMs={timeRef.current} onClose={() => setComparing(false)}
          />
        ) : (
          <ReviewPlayer
            assets={assets}
            activeAssetId={active?.id}
            onSelectAsset={setActiveId}
            comments={data.comments}
            viewer={viewer}
            title={item.name}
            onReact={onReact}
            attach={uploadsOff ? undefined : reviewService.attach}
            seenAt={seenAt}
            onSeen={() => { setSeenAt(new Date().toISOString()); reviewService.seen(item.id).catch(() => {}); }}
            loadCaptions={reviewService.captions}
            onSetCaptions={async (id, file) => { await reviewService.setCaptions(id, file); await load(); }}
            onRemoveCaptions={async (id) => { await reviewService.removeCaptions(id); await load(); }}
            details={details}
            panelOpen={panel}
            onPanel={setPanel}
            onPost={onPost}
            people={people}
            onResolve={onResolve}
            onDelete={onDelete}
            timeRef={timeRef}
            asideTop={asideTop}
            overlay={moment && <ApprovedMoment {...moment} onDone={() => setMoment(null)} />}
          />
        )}
      </Room>
      <Toast />

      {dialog?.type === 'search' && <VideoSearch onClose={() => setDialog(null)} />}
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
    </>
  );
};

export default ItemPage;
