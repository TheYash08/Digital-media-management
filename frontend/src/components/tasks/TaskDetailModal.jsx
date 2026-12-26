import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import { format, isPast, isToday } from 'date-fns';
import { X, Play, Check, Download, Trash2, Link2, ExternalLink, Upload, RotateCcw, ArrowUp, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { DEPARTMENTS, formatRelativeTime } from '../../utils/formatters';
import { roleLabel } from '../../utils/roles';
import taskService from '../../services/taskService';
import reviewService from '../../services/reviewService';
import fileService, { isProtectedFileUrl } from '../../services/fileService';
import RequestChangesModal from './RequestChangesModal';
import TaskPath from './TaskPath';
import Avatar from '../common/Avatar';
import AddFilesModal from '../files/AddFilesModal';
import FilePreviewModal from '../files/FilePreviewModal';
import { FileTile, previewType, linkProvider } from '../files/fileUtils';
import { LabelPill, VideoThumb } from '../review/workspaceUi';
import ApprovedMoment from '../review/ApprovedMoment';
import useLive from '../review/useLive';
import usePolling from '../review/usePolling';
import { DropMenu } from '../ui/menu';
import { SlideTabs } from '../ui/tabs';
import { confirmDialog, useFocusTrap } from '../ui/dialog';

// "Video Editing" -> "Video editing"
const sentence = (s) => s.charAt(0) + s.slice(1).toLowerCase();

// What a live update can change in the panel, besides comments and files.
const SHOWN = ['status', 'title', 'description', 'type', 'deadline', 'urgency', 'assignedTo', 'managerId', 'clientId'];

// One task, open beside the list (docked) or over a page. On phones it is the
// whole screen. The next step is always the one button at the bottom.
export const TaskDetailModal = ({ 
  isOpen, 
  onClose, 
  task, 
  assignee, 
  manager, 
  onTaskUpdated,
  onTaskDeleted,
  docked = false
}) => {
  // Task lists only carry counts, so the comments, files and history are
  // loaded when the task is opened. A task passed in after an edit already
  // has them.
  const taskProp = task;
  const [detail, setDetail] = useState(null);
  const hasArrays = Array.isArray(taskProp?.comments);
  useEffect(() => {
    if (!isOpen || !taskProp?.id || hasArrays) return undefined;
    let alive = true;
    taskService.getTaskById(taskProp.id)
      .then((res) => { if (alive && res.task) setDetail(res.task); })
      .catch(() => {});
    return () => { alive = false; };
  }, [isOpen, taskProp?.id, hasArrays]);
  // eslint-disable-next-line no-param-reassign
  task = hasArrays || !taskProp
    ? taskProp
    : detail && detail.id === taskProp.id
      ? { ...taskProp, comments: detail.comments, attachments: detail.attachments, activity: detail.activity }
      : taskProp;
  const detailsLoading = !hasArrays && !(detail && detail.id === taskProp?.id);

  const { user, isOwner, isManager, isEmployee } = useAuth();
  const { showToast } = useNotifications();
  const [activeTab, setActiveTab] = useState('comments'); // 'comments' | 'attachments' | 'history'
  useEffect(() => { setActiveTab('comments'); setShowSubmitPrompt(false); setApprovedTask(null); setCommentInput(''); }, [taskProp?.id]);
  const [commentInput, setCommentInput] = useState('');
  const [submissionNote, setSubmissionNote] = useState('');
  const [showSubmitPrompt, setShowSubmitPrompt] = useState(false);
  const [showRequestChangesModal, setShowRequestChangesModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addFiles, setAddFiles] = useState(null); // { mode, files }
  const [previewFile, setPreviewFile] = useState(null);
  const [dropActive, setDropActive] = useState(false);
  const [reviewItems, setReviewItems] = useState([]);
  const [approvedTask, setApprovedTask] = useState(null); // the approval moment is showing
  const [pending, setPending] = useState(null);
  const panel = useRef(null);
  const commentForm = useRef(null);
  const sending = useRef(false);
  const current = useRef(null);
  current.current = isOpen && task ? { task, detailsLoading, onTaskUpdated } : null;

  // Someone else commented, or moved the task along: fetch it again. The open
  // connection says when; the slow timer covers a dropped one.
  const refresh = async () => {
    const id = current.current?.task.id;
    if (!id || sending.current) return; // sending asks again when it's done
    try {
      const res = await taskService.getTaskById(id);
      const now = current.current;
      if (!res.task || now?.task.id !== id || now.detailsLoading || sending.current) return;
      const old = now.task;
      const had = new Set((old.comments || []).map((c) => c.id));
      const comments = (res.task.comments || []).map((c) => (had.has(c.id) ? c : { ...c, arrived: true }));
      const added = comments.some((c) => c.arrived);
      const same = !added && comments.length === had.size && SHOWN.every((k) => (old[k] ?? '') === (res.task[k] ?? ''))
        && (old.attachments || []).length === (res.task.attachments || []).length;
      if (same) return;
      // Follow the conversation only when its end is already in view.
      const box = commentForm.current?.getBoundingClientRect();
      const follow = added && box && box.top < window.innerHeight && box.bottom > 0;
      now.onTaskUpdated({ ...res.task, comments }, { quiet: old.status === res.task.status });
      if (follow) requestAnimationFrame(() => commentForm.current?.scrollIntoView({ block: 'nearest' }));
    } catch { /* the next change or tick tries again */ }
  };
  const watching = !!isOpen && !!task?.id;
  const live = useLive(() => taskService.live(task.id), refresh, watching, task?.id || '');
  usePolling(refresh, live ? 60000 : 10000, watching);
  const wide = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
  const modal = !docked || !wide;
  useFocusTrap(panel, isOpen && modal && !!task);

  // Review videos linked to this task (from the Reviews workspace).
  useEffect(() => {
    if (!isOpen || !task?.id) return undefined;
    let alive = true;
    reviewService.taskItems(task.id).then((res) => { if (alive) setReviewItems(res.items || []); }).catch(() => {});
    return () => { alive = false; };
  }, [isOpen, task?.id]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !showRequestChangesModal && !addFiles && !previewFile) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showRequestChangesModal, addFiles, previewFile, onClose]);

  if (!isOpen || !task) return null;

  const canManage = isOwner || isManager;
  const canDelete = !!onTaskDeleted && (isOwner || isManager);
  const dept = DEPARTMENTS[task.type] || { label: 'General Task' };

  const isOverdue = task.deadline && isPast(new Date(task.deadline)) && !isToday(new Date(task.deadline)) && task.status !== 'finished';
  const isDueToday = task.deadline && isToday(new Date(task.deadline)) && task.status !== 'finished';

  // Workflow Handlers
  const handleStartTask = async () => {
    setIsSubmitting(true);
    try {
      const res = await taskService.startTask(task.id);
      if (res.success) {
        showToast('Started', 'success');
        onTaskUpdated(res.task);
      }
    } catch (err) {
      showToast(err.message || 'Could not start the task', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitForApproval = async () => {
    setIsSubmitting(true);
    try {
      const res = await taskService.submitTask(task.id, submissionNote);
      if (res.success) {
        showToast('Shared for approval', 'success');
        setShowSubmitPrompt(false);
        setSubmissionNote('');
        onTaskUpdated(res.task);
      }
    } catch (err) {
      showToast(err.message || 'Failed to submit task', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApprove = async () => {
    if (!(await confirmDialog({ title: 'Approve this task?', body: `“${task.title}” is marked approved and closed. An approved task can’t be sent back for changes.`, action: 'Approve' }))) return;
    setIsSubmitting(true);
    try {
      const res = await taskService.approveTask(task.id, 'Work verified and approved.');
      if (res.success) {
        setApprovedTask(res.task);
        if (docked) onTaskUpdated(res.task);
      }
    } catch (err) {
      showToast(err.message || 'Failed to approve task', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!(await confirmDialog({ title: 'Delete this task?', body: `“${task.title}” goes, with its comments and history. The owner can bring it back for 7 days.`, action: 'Delete task', danger: true }))) return;
    setIsSubmitting(true);
    try {
      const res = await taskService.deleteTask(task.id);
      if (res.success) {
        showToast('Task deleted', 'success');
        onTaskDeleted(task.id);
      }
    } catch (err) {
      showToast(err.message || 'Failed to delete task', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestChangesSubmit = async (reason) => {
    setIsSubmitting(true);
    try {
      const res = await taskService.requestChanges(task.id, reason);
      if (res.success) {
        showToast('Changes asked for', 'success');
        setShowRequestChangesModal(false);
        onTaskUpdated(res.task);
      }
    } catch (err) {
      showToast(err.message || 'Failed to request changes', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // The comment shows at once; if the server says no, it comes back out.
  const handleAddComment = async (e) => {
    e.preventDefault();
    const content = commentInput.trim();
    if (!content) return;
    const before = task.comments || [];
    const draft = { id: `new-${Date.now()}`, content, userName: user?.name, avatarUrl: user?.avatarUrl, userRole: user?.role, createdAt: new Date().toISOString(), fresh: true };
    setCommentInput('');
    setPending(draft);
    sending.current = true;
    try {
      const res = await taskService.addComment(task.id, content);
      if (res.success) onTaskUpdated({ ...task, comments: [...before, res.comment] }, { quiet: true });
    } catch (err) {
      setCommentInput(content);
      showToast(err.message || 'The comment was not sent. Try again.', 'error');
    } finally {
      setPending(null);
      sending.current = false;
      refresh(); // anything that came in while this was going out
    }
  };

  // Attachments that are library files: uploads stream through /api/files,
  // links open where they live.
  const asLibraryFile = (a) => ({
    ...a,
    kind: isProtectedFileUrl(a.url) ? 'upload' : 'link',
    size: 0,
    clientName: task.clientName,
    category: 'other'
  });

  const reloadTask = async () => {
    try {
      const res = await taskService.getTaskById(task.id);
      if (res.task) onTaskUpdated(res.task);
    } catch {
      /* the list refreshes on next load */
    }
  };

  const canRemoveAttachment = (a) => a.fileId && (isOwner || a.uploadedBy === user?.name);

  const removeAttachment = async (a) => {
    if (!(await confirmDialog({ title: `Remove ${a.name}?`, body: isProtectedFileUrl(a.url) ? 'The file is deleted. The owner can bring it back for 7 days.' : 'Only the link is removed. The file stays where it lives.', action: 'Remove', danger: true }))) return;
    try {
      await fileService.deleteFile(a.fileId);
      onTaskUpdated({ ...task, attachments: (task.attachments || []).filter((x) => x.id !== a.id) });
      showToast(`${a.name} removed`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openAttachment = (a) => {
    const f = asLibraryFile(a);
    if (previewType(f)) setPreviewFile(f);
    else fileService.open(a.url, a.name).catch((err) => showToast(err.message, 'error'));
  };

  const comments = [...(task.comments || []), ...(pending ? [pending] : [])];
  const lastAsk = task.status === 'changes_requested' ? [...(task.comments || [])].reverse().find((c) => c.isChangeRequest) : null;
  // Whoever does the work moves it along, including an owner's own task.
  const isMine = isEmployee || task.assignedTo === user?.id;
  const canStart = isMine && (task.status === 'not_started' || task.status === 'changes_requested');
  const canShare = isMine && task.status === 'in_progress';
  const canDecide = canManage && task.status === 'shared_for_approval';
  const copyLink = () => navigator.clipboard.writeText(`${window.location.origin}/tasks?taskId=${task.id}`)
    .then(() => showToast('Link copied', 'success')).catch(() => showToast('Your browser blocked copying.', 'error'));

  const content = (
    <aside
      ref={panel}
      tabIndex={-1}
      role={modal ? 'dialog' : 'complementary'}
      aria-modal={modal || undefined}
      aria-label={`Task: ${task.title}`}
      className={`relative bg-white flex flex-col outline-none animate-slide-in ${docked ? 'max-lg:fixed max-lg:inset-0 max-lg:z-50 lg:w-[460px] xl:w-[500px] lg:h-full lg:border-l lg:border-line shrink-0' : 'w-full sm:w-[500px] h-dvh ml-auto'}`}
    >
      <div className="h-14 shrink-0 pl-5 sm:pl-6 pr-2.5 flex items-center gap-1">
        <span className="text-small text-mute truncate">{task.clientName ? `${task.clientName}, ${dept.label.toLowerCase()}` : sentence(dept.label)}</span>
        <span className="ml-auto" />
        <DropMenu label="More for this task" items={[
          { label: 'Copy link', icon: Link2, onClick: copyLink },
          canDelete && 'line',
          canDelete && { label: 'Delete task', icon: Trash2, danger: true, onClick: handleDelete }
        ]} />
        <button type="button" onClick={onClose} aria-label="Close task" title="Close (Esc)" className="btn-icon"><X className="w-[18px] h-[18px]" /></button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 pb-8">
        <h2 className="text-title font-semibold text-ink tracking-[-0.025em] text-balance break-words">{task.title}</h2>

        <div className="mt-5"><TaskPath status={task.status} /></div>

        {lastAsk && (
          <div className="mt-5 rounded-xl border border-bad/30 px-4 py-3">
            <h3 className="flex items-center gap-1.5 text-body font-semibold text-bad"><RotateCcw className="w-4 h-4" aria-hidden="true" /> What to change</h3>
            <p className="mt-1 text-read text-ink whitespace-pre-wrap break-words">{lastAsk.content}</p>
            <p className="mt-1 text-small text-mute">{lastAsk.userName}, {formatRelativeTime(lastAsk.createdAt)}</p>
          </div>
        )}

        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 text-body">
          <div className="min-w-0">
            <dt className="text-small text-mute mb-1">Assigned to</dt>
            <dd className="flex items-center gap-2"><Avatar name={assignee?.name || '?'} src={assignee?.avatarUrl} size={24} /><span className="truncate">{assignee?.name || 'Nobody yet'}</span></dd>
          </div>
          <div className="min-w-0">
            <dt className="text-small text-mute mb-1">Due</dt>
            <dd className="min-h-6 flex items-center flex-wrap gap-x-2">
              {task.deadline ? format(new Date(task.deadline), 'd MMMM yyyy') : 'No date'}
              {isOverdue && <span className="font-semibold text-bad">Late</span>}
              {isDueToday && <span className="font-semibold text-warn">Today</span>}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-small text-mute mb-1">Project Leader</dt>
            <dd className="flex items-center gap-2">{manager ? <><Avatar name={manager.name} src={manager.avatarUrl} size={24} /><span className="truncate">{manager.name}</span></> : 'Not set'}</dd>
          </div>
          {task.urgency === 'high' && (
            <div><dt className="text-small text-mute mb-1">Priority</dt><dd className="min-h-6 flex items-center"><span className="px-1.5 rounded text-tiny font-semibold bg-ink text-white">Urgent</span></dd></div>
          )}
        </dl>

        {reviewItems.length > 0 && (
          <ul className="mt-6 space-y-2" aria-label="Review videos">
            {reviewItems.map((it) => (
              <li key={it.id}>
                <Link to={`/reviews/item/${it.id}`} className="group flex items-center gap-3 p-2 rounded-xl border border-line hover:border-purple transition-colors">
                  <span className="w-28 shrink-0 rounded-lg overflow-hidden bg-ink"><VideoThumb asset={it.latest} /></span>
                  <span className="min-w-0">
                    <span className="block truncate text-body font-semibold">{it.name}</span>
                    <span className="block text-small text-mute">Version {it.latest?.version || it.versions}{it.openComments ? `, ${it.openComments} open notes` : ''}</span>
                    <LabelPill label={it.label} className="mt-1" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {task.description ? (
          <>
            <h3 className="mt-7 text-read font-semibold">Brief</h3>
            <p className="mt-1 text-read text-ink whitespace-pre-wrap break-words">{task.description}</p>
          </>
        ) : canManage && <AddBrief key={task.id} task={task} onSaved={onTaskUpdated} />}

        <SlideTabs label="Task details" className="mt-6" value={activeTab} onChange={setActiveTab} tabs={[
          { id: 'comments', label: 'Comments', count: comments.length || (task.commentCount ?? 0) },
          { id: 'attachments', label: 'Files', count: task.attachments?.length ?? task.attachmentCount ?? 0 },
          { id: 'history', label: 'History' }
        ]} />

        {activeTab === 'comments' && (
          <div className="pt-4">
            {detailsLoading ? <div className="space-y-3 animate-pulse"><div className="h-10 bg-mist rounded-lg" /><div className="h-10 bg-mist rounded-lg w-3/4" /></div> : (
              <ul className="space-y-4">
                {comments.length === 0 && <li className="text-body text-mute">No comments yet.</li>}
                {comments.map((c) => (
                  <li key={c.id} className={`flex gap-3 ${c.fresh || c.arrived ? 'animate-note-in' : ''}`}>
                    <Avatar name={c.userName.replace(' (client)', '')} src={c.avatarUrl} size={28} className="mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-small text-mute"><span className="text-body font-semibold text-ink">{c.userName.replace(' (client)', '')}</span> {c.userRole === 'client' ? 'Client' : roleLabel(c.userRole)}, {c.fresh ? 'sending…' : formatRelativeTime(c.createdAt)}</p>
                      {c.isChangeRequest && <p className="flex items-center gap-1 text-small font-semibold text-bad"><RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Asked for changes</p>}
                      <p className="text-body text-ink whitespace-pre-wrap break-words">{c.content}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <form ref={commentForm} onSubmit={handleAddComment} className="mt-4 relative">
              <input type="text" value={commentInput} onChange={(e) => setCommentInput(e.target.value)} placeholder="Write a comment" aria-label="Write a comment" className="field !rounded-full !pl-4 !pr-12" />
              <button type="submit" disabled={!commentInput.trim()} aria-label="Send comment" className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 pointer-coarse:w-9 pointer-coarse:h-9 rounded-full bg-purple text-white inline-flex items-center justify-center disabled:bg-mist disabled:text-faint transition-colors"><ArrowUp className="w-4 h-4" /></button>
            </form>
          </div>
        )}

        {activeTab === 'attachments' && (
          <div className={`pt-4 rounded-xl transition ${dropActive ? 'bg-purple-soft ring-2 ring-purple' : ''}`}
            onDragOver={(e) => { if (Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); setDropActive(true); } }}
            onDragLeave={() => setDropActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDropActive(false);
              const dropped = Array.from(e.dataTransfer.files || []);
              if (dropped.length) setAddFiles({ mode: 'upload', files: dropped });
            }}>
            <ul className="space-y-1">
              {(task.attachments || []).map((a) => {
                const lib = asLibraryFile(a);
                const isLink = lib.kind === 'link';
                const usable = /^(https?:\/\/|\/(?!\/))/i.test(a.url || '');
                return (
                  <li key={a.id} className="flex items-center gap-3 -mx-2 px-2 py-1.5 rounded-lg hover:bg-mist">
                    <FileTile file={lib} size="sm" />
                    <button type="button" disabled={!usable} onClick={() => openAttachment(a)} className="min-w-0 flex-1 text-left rounded">
                      <span className="block truncate text-body font-semibold">{a.name}</span>
                      <span className="block truncate text-small text-mute">
                        {[isLink && usable ? linkProvider(a.url) : a.size, a.uploadedBy && !String(a.uploadedBy).startsWith('user_') ? a.uploadedBy : null, a.uploadedAt ? format(new Date(a.uploadedAt), 'd MMM') : null].filter(Boolean).join(', ')}
                      </span>
                    </button>
                    <DropMenu label={`More for ${a.name}`} items={[
                      usable && (isLink
                        ? { label: 'Open', icon: ExternalLink, onClick: () => fileService.open(a.url) }
                        : { label: 'Download', icon: Download, onClick: () => fileService.download(a.url, a.name).catch((err) => showToast(err.message, 'error')) }),
                      canRemoveAttachment(a) && { label: 'Remove', icon: Trash2, danger: true, onClick: () => removeAttachment(a) }
                    ]} />
                  </li>
                );
              })}
            </ul>
            {!task.attachments?.length && !detailsLoading && <p className="text-body text-mute">No files yet. Drop them here, or add one below.</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => setAddFiles({ mode: 'upload', files: [] })} className="btn-line btn-sm"><Upload className="w-3.5 h-3.5" /> Upload</button>
              <button type="button" onClick={() => setAddFiles({ mode: 'link', files: [] })} className="btn-quiet btn-sm"><Link2 className="w-3.5 h-3.5" /> Add a link</button>
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <ol className="pt-4 space-y-3">
            {!task.activity?.length && <li className="text-body text-mute">Nothing has happened yet.</li>}
            {(task.activity || []).map((act) => (
              <li key={act.id} className="text-body text-ink">
                {act.message}
                <span className="block text-small text-mute">{act.timestamp ? format(new Date(act.timestamp), 'd MMM yyyy, h:mm a') : ''}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {(canStart || canShare || canDecide || (isEmployee && task.status === 'shared_for_approval')) && (
        <div className="shrink-0 border-t border-line px-5 sm:px-6 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {showSubmitPrompt && canShare ? (
            <form onSubmit={(e) => { e.preventDefault(); handleSubmitForApproval(); }} className="animate-note-in">
              <label htmlFor="submit-note" className="block text-body font-semibold mb-1.5">Anything to point out? <span className="font-normal text-mute">Optional</span></label>
              <textarea id="submit-note" rows={2} autoFocus value={submissionNote} onChange={(e) => setSubmissionNote(e.target.value)} placeholder="Final cut is in the 4K folder." className="field resize-none" />
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => setShowSubmitPrompt(false)} className="btn-line">Cancel</button>
                <button type="submit" disabled={isSubmitting} className="btn-ink flex-1">{isSubmitting ? 'Sharing…' : 'Share for approval'}</button>
              </div>
            </form>
          ) : (
            <div className="flex gap-2">
              {canStart && (
                <button type="button" onClick={handleStartTask} disabled={isSubmitting} className="btn-ink flex-1">
                  <Play className="w-4 h-4 fill-current" /> {task.status === 'changes_requested' ? 'Start on the changes' : 'Start this task'}
                </button>
              )}
              {canShare && <button type="button" onClick={() => setShowSubmitPrompt(true)} disabled={isSubmitting} className="btn-ink flex-1">Share for approval</button>}
              {canDecide && (
                <>
                  <button type="button" onClick={() => setShowRequestChangesModal(true)} disabled={isSubmitting} className="btn-line flex-1">Ask for changes</button>
                  <button type="button" onClick={handleApprove} disabled={isSubmitting} className="btn-ink flex-1"><Check className="w-4 h-4" /> Approve</button>
                </>
              )}
              {isEmployee && task.status === 'shared_for_approval' && <p className="py-2 text-body text-mute">Shared. You’ll hear when it’s approved or needs changes.</p>}
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {approvedTask && (
          <ApprovedMoment title="Approved" note={task.title} onDone={() => { const done = approvedTask; setApprovedTask(null); if (!docked) onTaskUpdated(done); }} />
        )}
      </AnimatePresence>
    </aside>
  );

  return (
    <>
      {docked ? content : (
        <div className="fixed inset-0 z-50 bg-black/60 animate-fade-in" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>{content}</div>
      )}

      {addFiles && (
        <AddFilesModal
          taskId={task.id}
          taskTitle={task.title}
          initialMode={addFiles.mode}
          initialFiles={addFiles.files}
          onClose={() => setAddFiles(null)}
          onAdded={(added) => { reloadTask(); showToast(added.length === 1 ? `${added[0].name} added` : `${added.length} files added`, 'success'); }}
        />
      )}

      {previewFile && <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />}

      <RequestChangesModal
        isOpen={showRequestChangesModal}
        onClose={() => setShowRequestChangesModal(false)}
        onSubmit={handleRequestChangesSubmit}
        taskTitle={task.title}
        isLoading={isSubmitting}
      />
    </>
  );
};

// For a task that was given out without a brief.
const AddBrief = ({ task, onSaved }) => {
  const { showToast } = useNotifications();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="mt-6 inline-flex items-center gap-1 pointer-coarse:min-h-11 rounded text-body font-semibold text-purple-deep hover:underline"><Plus className="w-4 h-4" aria-hidden="true" /> Add brief</button>;
  }
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await taskService.updateTask(task.id, { description: text.trim() });
      showToast('Brief added', 'success');
      onSaved(res.task);
    } catch (err) {
      showToast(err.message || 'The brief was not saved. Try again.', 'error');
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="mt-7">
      <label htmlFor="add-brief" className="block text-read font-semibold">Brief</label>
      <textarea id="add-brief" rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="What to make, how long, and where the footage is." className="field !h-auto mt-1.5 py-2 resize-y" />
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn-line btn-sm">Cancel</button>
        <button type="submit" disabled={busy || !text.trim()} className="btn-ink btn-sm">{busy ? 'Saving…' : 'Save brief'}</button>
      </div>
    </form>
  );
};

export default TaskDetailModal;
