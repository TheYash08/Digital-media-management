import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { 
  DEPARTMENTS, 
  formatStatusBadge
} from '../../utils/formatters';
import { 
  X, 
  Play, 
  Send, 
  Check, 
  AlertCircle, 
  Clock, 
  Calendar, 
  User, 
  ShieldCheck, 
  Paperclip, 
  MessageSquare, 
  FileText, 
  Download, 
  Upload, 
  History,
  CheckCircle2,
  Trash2,
  Link2,
  ExternalLink,
  Eye
} from 'lucide-react';
import RequestChangesModal from './RequestChangesModal';
import TaskTime from './TaskTime';
import taskService from '../../services/taskService';
import reviewService from '../../services/reviewService';
import { Link } from 'react-router-dom';
import { LabelPill } from '../review/workspaceUi';
import fileService, { isProtectedFileUrl } from '../../services/fileService';
import AddFilesModal from '../files/AddFilesModal';
import FilePreviewModal from '../files/FilePreviewModal';
import { FileTile, previewType, linkProvider } from '../files/fileUtils';
import { format, isPast, isToday } from 'date-fns';
import { roleLabel } from '../../utils/roles';

export const TaskDetailModal = ({ 
  isOpen, 
  onClose, 
  task, 
  assignee, 
  manager, 
  onTaskUpdated,
  onTaskDeleted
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
  const [commentInput, setCommentInput] = useState('');
  const [submissionNote, setSubmissionNote] = useState('');
  const [showSubmitPrompt, setShowSubmitPrompt] = useState(false);
  const [showRequestChangesModal, setShowRequestChangesModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addFiles, setAddFiles] = useState(null); // { mode, files }
  const [previewFile, setPreviewFile] = useState(null);
  const [dropActive, setDropActive] = useState(false);
  const [reviewItems, setReviewItems] = useState([]);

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

  const isAssignedEmployee = user?.id === task.assignedTo;
  const canManage = isOwner || isManager;
  // Mirrors the server rule: owners delete any task, managers the ones they created or manage.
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
        showToast('Task marked In Progress', 'success');
        onTaskUpdated(res.task);
      }
    } catch (err) {
      showToast(err.message || 'Failed to start task', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitForApproval = async () => {
    setIsSubmitting(true);
    try {
      const res = await taskService.submitTask(task.id, submissionNote);
      if (res.success) {
        showToast('Work submitted for review', 'success');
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
    if (!window.confirm('Approve this task and mark it as Finished?')) return;
    setIsSubmitting(true);
    try {
      const res = await taskService.approveTask(task.id, 'Work verified and approved.');
      if (res.success) {
        showToast('Task approved and completed', 'success');
        onTaskUpdated(res.task);
      }
    } catch (err) {
      showToast(err.message || 'Failed to approve task', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${task.title}"? This removes its comments, files and history and cannot be undone.`)) return;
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
        showToast('Change request sent to employee', 'warning');
        setShowRequestChangesModal(false);
        onTaskUpdated(res.task);
      }
    } catch (err) {
      showToast(err.message || 'Failed to request changes', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentInput.trim()) return;

    try {
      const res = await taskService.addComment(task.id, commentInput.trim());
      if (res.success) {
        const updatedTask = {
          ...task,
          comments: [...(task.comments || []), res.comment]
        };
        onTaskUpdated(updatedTask);
        setCommentInput('');
        showToast('Comment posted', 'success');
      }
    } catch (err) {
      showToast('Failed to post comment', 'error');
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
    if (!window.confirm(`Remove "${a.name}" from this task? ${isProtectedFileUrl(a.url) ? 'The file is deleted too.' : 'Only the link is removed.'}`)) return;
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

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-ink/40 backdrop-blur-[2px]">
        <div className="bg-card rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-[#E3DCCD] shadow-lg overflow-hidden">
          
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-[#E3DCCD] flex items-center justify-between bg-[#F7F6F3]">
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-semibold text-brand-dark bg-[#F0EADF] px-2 py-0.5 rounded border border-brand-light">
                {dept.label}
              </span>
              <h2 className="text-sm font-bold text-[#17140F] truncate max-w-lg">
                {task.title}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={onClose}
                aria-label="Close"
                className="p-1 rounded text-[#6F6758] hover:text-[#17140F] hover:bg-gray-200/60 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 2-Column Body Content */}
          <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#E3DCCD]">
            
            {/* Left Column (2 Cols): Description, Attachments, Comments */}
            <div className="md:col-span-2 p-5 space-y-5 overflow-y-auto">
              
              {/* Description */}
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#6F6758] mb-1.5">
                  Description & Brief
                </h4>
                <div className="text-xs text-[#17140F] bg-[#F7F6F3] p-3 rounded border border-[#E3DCCD] leading-relaxed whitespace-pre-wrap">
                  {task.description || 'No description provided for this task.'}
                </div>
              </div>

              {/* Tabs for Comments, Attachments, Activity */}
              <div>
                <div className="flex items-center gap-2 border-b border-[#E3DCCD] pb-2 mb-3 text-xs">
                  <button
                    onClick={() => setActiveTab('comments')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded font-medium transition ${
                      activeTab === 'comments'
                        ? 'bg-[#F0EADF] text-brand-dark font-semibold'
                        : 'text-[#6F6758] hover:text-[#17140F]'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Comments ({task.comments?.length ?? task.commentCount ?? 0})</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('attachments')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded font-medium transition ${
                      activeTab === 'attachments'
                        ? 'bg-[#F0EADF] text-brand-dark font-semibold'
                        : 'text-[#6F6758] hover:text-[#17140F]'
                    }`}
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>Files & Attachments ({task.attachments?.length ?? task.attachmentCount ?? 0})</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('history')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded font-medium transition ${
                      activeTab === 'history'
                        ? 'bg-[#F0EADF] text-brand-dark font-semibold'
                        : 'text-[#6F6758] hover:text-[#17140F]'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Audit Log</span>
                  </button>
                </div>

                {/* Tab 1: Comments */}
                {activeTab === 'comments' && (
                  <div className="space-y-3">
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {detailsLoading ? (
                        <p className="text-[12px] text-mute py-6 text-center">Loading comments…</p>
                      ) : (!task.comments || task.comments.length === 0) ? (
                        <p className="text-xs text-[#6F6758] py-3 text-center">No comments yet.</p>
                      ) : (
                        task.comments.map((com) => (
                          <div
                            key={com.id}
                            className={`p-2.5 rounded border text-xs ${
                              com.isChangeRequest
                                ? 'bg-red-50/70 border-red-200 text-red-900'
                                : 'bg-[#F7F6F3] border-[#E3DCCD] text-[#17140F]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <span className="font-semibold">{com.userName} <span className="text-[#6F6758] font-normal">({roleLabel(com.userRole)})</span></span>
                              <span className="text-[10px] text-[#6F6758]">{com.createdAt ? format(new Date(com.createdAt), 'dd MMM, HH:mm') : ''}</span>
                            </div>
                            <p className="leading-relaxed whitespace-pre-wrap">{com.content}</p>
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-2 border-t border-[#E3DCCD]">
                      <input
                        type="text"
                        value={commentInput}
                        onChange={(e) => setCommentInput(e.target.value)}
                        placeholder="Add a comment or update..."
                        className="flex-1 text-xs px-3 py-1.5 bg-card rounded border border-[#E3DCCD] focus:outline-none focus:border-brand-dark text-[#17140F]"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded transition flex items-center gap-1"
                      >
                        <Send className="w-3 h-3" />
                        <span>Send</span>
                      </button>
                    </form>
                  </div>
                )}

                {/* Tab 2: Attachments */}
                {activeTab === 'attachments' && (
                  <div
                    className={`space-y-3 rounded-lg transition ${dropActive ? 'ring-2 ring-signal-500 ring-offset-4 ring-offset-card' : ''}`}
                    onDragOver={(e) => { if (Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); setDropActive(true); } }}
                    onDragLeave={() => setDropActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDropActive(false);
                      const dropped = Array.from(e.dataTransfer.files || []);
                      if (dropped.length) setAddFiles({ mode: 'upload', files: dropped });
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#6F6758]">Briefs, references and drafts. Drop files here.</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => setAddFiles({ mode: 'link', files: [] })}
                          className="flex items-center gap-1 px-2.5 py-1 bg-card border border-[#E3DCCD] hover:border-ink/40 text-[#17140F] text-xs font-medium rounded transition"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>Add link</span>
                        </button>
                        <button
                          onClick={() => setAddFiles({ mode: 'upload', files: [] })}
                          className="flex items-center gap-1 px-2.5 py-1 bg-ink text-[#FFFDF8] hover:bg-ink-2 text-xs font-medium rounded transition"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Upload</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {(!task.attachments || task.attachments.length === 0) ? (
                        <button
                          onClick={() => setAddFiles({ mode: 'upload', files: [] })}
                          className="w-full text-xs text-[#6F6758] py-5 text-center border border-dashed border-line rounded-lg hover:border-ink/40"
                        >
                          No files yet. Upload the draft, or link the Drive / Frame.io folder.
                        </button>
                      ) : (
                        task.attachments.map((a) => {
                          const lib = asLibraryFile(a);
                          const isLink = lib.kind === 'link';
                          const usable = /^(https?:\/\/|\/(?!\/))/i.test(a.url || '');
                          return (
                            <div key={a.id} className="flex items-center gap-2.5 p-2 rounded-lg bg-[#F7F6F3] border border-[#E3DCCD] text-xs">
                              <FileTile file={lib} size="sm" />
                              <div className="min-w-0 flex-1">
                                {usable ? (
                                  <button onClick={() => openAttachment(a)} className="block max-w-full truncate text-left font-medium text-[#17140F] hover:underline underline-offset-2">
                                    {a.name}
                                  </button>
                                ) : (
                                  <p className="font-medium text-[#17140F] truncate">{a.name}</p>
                                )}
                                <span className="text-[10px] text-[#6F6758]">
                                  {isLink && usable ? linkProvider(a.url) : a.size}
                                  {a.uploadedBy && !String(a.uploadedBy).startsWith('user_') ? ` · ${a.uploadedBy}` : ''}
                                  {a.uploadedAt ? ` · ${format(new Date(a.uploadedAt), 'd MMM')}` : ''}
                                </span>
                              </div>
                              {usable && (isLink ? (
                                <button onClick={() => fileService.open(a.url)} className="p-1 text-[#6F6758] hover:text-ink rounded transition" aria-label={`Open ${a.name}`} title="Open">
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <>
                                  {previewType(lib) && (
                                    <button onClick={() => setPreviewFile(lib)} className="p-1 text-[#6F6758] hover:text-ink rounded transition" aria-label={`Preview ${a.name}`} title="Preview">
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    onClick={() => fileService.download(a.url, a.name).catch((err) => showToast(err.message, 'error'))}
                                    className="p-1 text-[#6F6758] hover:text-ink rounded transition" aria-label={`Download ${a.name}`} title="Download"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ))}
                              {canRemoveAttachment(a) && (
                                <button onClick={() => removeAttachment(a)} className="p-1 text-[#6F6758] hover:text-signal-600 rounded transition" aria-label={`Remove ${a.name}`} title="Remove">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* Tab 3: History */}
                {activeTab === 'history' && (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {(!task.activity || task.activity.length === 0) ? (
                      <p className="text-xs text-[#6F6758] py-3 text-center">No activity history recorded.</p>
                    ) : (
                      task.activity.map((act) => (
                        <div key={act.id} className="flex items-start gap-2 text-xs p-2 bg-[#F7F6F3] rounded border border-[#E3DCCD]">
                          <div className="w-1.5 h-1.5 rounded-full bg-brand-dark mt-1.5 flex-shrink-0" />
                          <div className="flex-1">
                            <p className="text-[#17140F] font-medium">{act.message}</p>
                            <span className="text-[10px] text-[#6F6758]">{act.timestamp ? format(new Date(act.timestamp), 'dd MMM yyyy, HH:mm') : ''}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Submission Prompt */}
              {showSubmitPrompt && (
                <div className="p-3 bg-[#F0EADF]/50 border border-brand-light rounded-md space-y-2 text-xs">
                  <h5 className="font-semibold text-brand-dark flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5" />
                    Submit work for review
                  </h5>
                  <textarea
                    rows={2}
                    value={submissionNote}
                    onChange={(e) => setSubmissionNote(e.target.value)}
                    placeholder="Optional submission note (e.g. Exported final cut in 4k)..."
                    className="w-full text-xs p-2 rounded border border-[#E3DCCD] bg-card focus:outline-none focus:border-brand-dark"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setShowSubmitPrompt(false)}
                      className="px-2.5 py-1 text-xs text-[#6F6758] hover:bg-gray-100 rounded"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSubmitForApproval}
                      disabled={isSubmitting}
                      className="px-3 py-1 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded transition"
                    >
                      {isSubmitting ? 'Submitting...' : 'Confirm Submission'}
                    </button>
                  </div>
                </div>
              )}

            </div>

            {/* Right Column (1 Col): TASK INFORMATION */}
            <div className="p-5 bg-[#F7F6F3] space-y-4 text-xs">
              <TaskTime task={task} />
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#6F6758]">
                Task Information
              </h4>

              <div className="space-y-3 divide-y divide-[#E3DCCD]">
                <div className="pt-2 first:pt-0">
                  <span className="text-[#6F6758] text-[11px] block mb-1">Status</span>
                  <div>{formatStatusBadge(task.status)}</div>
                </div>

                {task.urgency === 'high' && (
                  <div className="pt-2">
                    <span className="text-[#6F6758] text-[11px] block mb-1">Priority</span>
                    <span className="inline-flex items-center px-1.5 py-px rounded font-mono text-[9.5px] font-medium uppercase tracking-[0.08em] bg-signal-50 text-signal-700">Urgent</span>
                  </div>
                )}

                <div className="pt-2">
                  <span className="text-[#6F6758] text-[11px] block mb-1">Assigned Employee</span>
                  <div className="flex items-center gap-2 font-medium text-[#17140F]">
                    {assignee?.avatarUrl ? (
                      <img src={assignee.avatarUrl} alt="" className="w-4 h-4 rounded-full object-cover" />
                    ) : (
                      <div className="w-4 h-4 rounded-full bg-brand-light/30 text-brand-dark font-bold text-[9px] flex items-center justify-center">
                        {assignee?.name?.charAt(0) || 'U'}
                      </div>
                    )}
                    <span>{assignee?.name || 'Unassigned'}</span>
                  </div>
                </div>

                <div className="pt-2">
                  <span className="text-[#6F6758] text-[11px] block mb-1">Project Leader</span>
                  <div className="flex items-center gap-1.5 font-medium text-[#17140F]">
                    <ShieldCheck className="w-3.5 h-3.5 text-brand-dark" />
                    <span>{manager?.name || 'Not set'}</span>
                  </div>
                </div>

                <div className="pt-2">
                  <span className="text-[#6F6758] text-[11px] block mb-1">Client</span>
                  <div className="font-medium text-[#17140F]">{task.clientName || 'No client'}</div>
                </div>

                {reviewItems.length > 0 && (
                  <div className="pt-2">
                    <span className="text-[#6F6758] text-[11px] block mb-1">Review videos</span>
                    <ul className="space-y-1.5">
                      {reviewItems.map((it) => (
                        <li key={it.id}>
                          <Link to={`/reviews/item/${it.id}`} onClick={onClose} className="flex items-center gap-2 font-medium text-[#17140F] hover:underline">
                            <span className="truncate">{it.name}</span>
                            <span className="font-mono text-[10px] text-mute shrink-0">v{it.latest?.version || it.versions}</span>
                          </Link>
                          <LabelPill label={it.label} className="mt-0.5" />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pt-2">
                  <span className="text-[#6F6758] text-[11px] block mb-1">Deadline</span>
                  <div className={`font-medium ${isOverdue ? 'text-red-600 font-semibold' : isDueToday ? 'text-amber-700 font-semibold' : 'text-[#17140F]'}`}>
                    {task.deadline ? format(new Date(task.deadline), 'dd MMMM yyyy') : 'No deadline'}
                  </div>
                </div>

              </div>

            </div>

          </div>

          {/* Modal Footer Actions */}
          <div className="px-5 py-3 border-t border-[#E3DCCD] bg-card flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#6F6758]">
              Status: <span className="font-semibold text-[#17140F]">{task.status.replace(/_/g, ' ')}</span>
            </div>

            <div className="flex items-center gap-2">
              {/* Employee Workflow Buttons */}
              {isEmployee && (
                <>
                  {(task.status === 'not_started' || task.status === 'changes_requested') && (
                    <button
                      onClick={handleStartTask}
                      disabled={isSubmitting}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded transition"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{task.status === 'changes_requested' ? 'Resume Work' : 'Start Task'}</span>
                    </button>
                  )}

                  {task.status === 'in_progress' && (
                    <button
                      onClick={() => setShowSubmitPrompt(true)}
                      disabled={isSubmitting}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded transition"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Share for Approval</span>
                    </button>
                  )}

                  {task.status === 'shared_for_approval' && (
                    <span className="text-xs text-amber-800 bg-amber-50 px-2.5 py-1 rounded border border-amber-200">
                      Waiting for review
                    </span>
                  )}

                  {task.status === 'finished' && (
                    <span className="text-xs text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
                      Completed & Approved
                    </span>
                  )}
                </>
              )}

              {canDelete && (
                <button
                  onClick={handleDelete}
                  disabled={isSubmitting}
                  className="mr-auto px-3 py-1.5 bg-card border border-red-300 text-red-700 hover:bg-red-50 text-xs font-medium rounded transition inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Task</span>
                </button>
              )}

              {/* Manager & Owner Controls */}
              {canManage && (
                <>
                  {task.status === 'shared_for_approval' && (
                    <>
                      <button
                        onClick={() => setShowRequestChangesModal(true)}
                        disabled={isSubmitting}
                        className="px-3 py-1.5 bg-card border border-red-300 text-red-700 hover:bg-red-50 text-xs font-medium rounded transition"
                      >
                        Request Changes
                      </button>

                      <button
                        onClick={handleApprove}
                        disabled={isSubmitting}
                        className="px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded transition inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve Task</span>
                      </button>
                    </>
                  )}
                </>
              )}

              <button
                onClick={onClose}
                className="px-3 py-1.5 text-xs text-[#6F6758] bg-[#F7F6F3] hover:bg-gray-200/70 rounded transition"
              >
                Close
              </button>
            </div>
          </div>

        </div>
      </div>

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

      {/* Request Changes Modal */}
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

export default TaskDetailModal;
