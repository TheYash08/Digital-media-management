import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { 
  DEPARTMENTS, 
  formatStatusBadge, 
  formatUrgencyDot 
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
  Trash2
} from 'lucide-react';
import RequestChangesModal from './RequestChangesModal';
import taskService from '../../services/taskService';
import fileService, { isProtectedFileUrl } from '../../services/fileService';
import { format, isPast, isToday } from 'date-fns';

export const TaskDetailModal = ({ 
  isOpen, 
  onClose, 
  task, 
  assignee, 
  manager, 
  onTaskUpdated,
  onTaskDeleted
}) => {
  const { user, isOwner, isManager, isEmployee } = useAuth();
  const { showToast } = useNotifications();
  const [activeTab, setActiveTab] = useState('comments'); // 'comments' | 'attachments' | 'history'
  const [commentInput, setCommentInput] = useState('');
  const [submissionNote, setSubmissionNote] = useState('');
  const [showSubmitPrompt, setShowSubmitPrompt] = useState(false);
  const [showRequestChangesModal, setShowRequestChangesModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !showRequestChangesModal) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showRequestChangesModal, onClose]);

  if (!isOpen || !task) return null;

  const isAssignedEmployee = user?.id === task.assignedTo;
  const canManage = isOwner || isManager;
  // Mirrors the server rule: owners delete any task, managers the ones they created or manage.
  const canDelete = !!onTaskDeleted && (isOwner || (isManager && (task.createdBy === user?.id || task.managerId === user?.id)));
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
        showToast('Work submitted for manager review', 'success');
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

  const handleSimulateFileUpload = async () => {
    const fileName = prompt('Enter attachment file name:', `Deliverable_${Date.now().toString().slice(-4)}.mp4`);
    if (!fileName) return;

    try {
      const res = await taskService.addAttachment(task.id, {
        name: fileName,
        size: '14.5 MB',
        type: 'video/mp4',
        url: '#'
      });
      if (res.success) {
        const updatedTask = {
          ...task,
          attachments: [...(task.attachments || []), res.attachment]
        };
        onTaskUpdated(updatedTask);
        showToast('Attachment uploaded successfully', 'success');
      }
    } catch (err) {
      showToast('Failed to upload attachment', 'error');
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/30 backdrop-blur-[2px]">
        <div className="bg-white rounded-md max-w-4xl w-full max-h-[92vh] flex flex-col border border-[#E5E7EB] shadow-lg overflow-hidden">
          
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between bg-[#F7F7F8]">
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-semibold text-brand-dark bg-[#F3E8FF] px-2 py-0.5 rounded border border-brand-light">
                {dept.label}
              </span>
              <h2 className="text-sm font-bold text-[#111111] truncate max-w-lg">
                {task.title}
              </h2>
            </div>

            <button
              onClick={onClose}
              className="p-1 rounded text-[#6B7280] hover:text-[#111111] hover:bg-gray-200/60 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 2-Column Body Content */}
          <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#E5E7EB]">
            
            {/* Left Column (2 Cols): Description, Attachments, Comments */}
            <div className="md:col-span-2 p-5 space-y-5 overflow-y-auto">
              
              {/* Description */}
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1.5">
                  Description & Brief
                </h4>
                <div className="text-xs text-[#111111] bg-[#F7F7F8] p-3 rounded border border-[#E5E7EB] leading-relaxed whitespace-pre-wrap">
                  {task.description || 'No description provided for this task.'}
                </div>
              </div>

              {/* Tabs for Comments, Attachments, Activity */}
              <div>
                <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-2 mb-3 text-xs">
                  <button
                    onClick={() => setActiveTab('comments')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded font-medium transition ${
                      activeTab === 'comments'
                        ? 'bg-[#F3E8FF] text-brand-dark font-semibold'
                        : 'text-[#6B7280] hover:text-[#111111]'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Comments ({task.comments?.length || 0})</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('attachments')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded font-medium transition ${
                      activeTab === 'attachments'
                        ? 'bg-[#F3E8FF] text-brand-dark font-semibold'
                        : 'text-[#6B7280] hover:text-[#111111]'
                    }`}
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>Files & Attachments ({task.attachments?.length || 0})</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('history')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded font-medium transition ${
                      activeTab === 'history'
                        ? 'bg-[#F3E8FF] text-brand-dark font-semibold'
                        : 'text-[#6B7280] hover:text-[#111111]'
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
                      {(!task.comments || task.comments.length === 0) ? (
                        <p className="text-xs text-[#6B7280] py-3 text-center">No comments yet.</p>
                      ) : (
                        task.comments.map((com) => (
                          <div
                            key={com.id}
                            className={`p-2.5 rounded border text-xs ${
                              com.isChangeRequest
                                ? 'bg-red-50/70 border-red-200 text-red-900'
                                : 'bg-[#F7F7F8] border-[#E5E7EB] text-[#111111]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <span className="font-semibold">{com.userName} <span className="text-[#6B7280] font-normal">({com.userRole})</span></span>
                              <span className="text-[10px] text-[#6B7280]">{com.createdAt ? format(new Date(com.createdAt), 'dd MMM, HH:mm') : ''}</span>
                            </div>
                            <p className="leading-relaxed whitespace-pre-wrap">{com.content}</p>
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-2 border-t border-[#E5E7EB]">
                      <input
                        type="text"
                        value={commentInput}
                        onChange={(e) => setCommentInput(e.target.value)}
                        placeholder="Add a comment or update..."
                        className="flex-1 text-xs px-3 py-1.5 bg-white rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark text-[#111111]"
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
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#6B7280]">Deliverables, media files, and briefs</span>
                      <button
                        onClick={handleSimulateFileUpload}
                        className="flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E5E7EB] hover:bg-gray-50 text-[#111111] text-xs font-medium rounded transition"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Upload File</span>
                      </button>
                    </div>

                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {(!task.attachments || task.attachments.length === 0) ? (
                        <p className="text-xs text-[#6B7280] py-3 text-center">No files attached.</p>
                      ) : (
                        task.attachments.map((file) => (
                          <div key={file.id} className="flex items-center justify-between p-2 rounded bg-[#F7F7F8] border border-[#E5E7EB] text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="w-3.5 h-3.5 text-brand-dark flex-shrink-0" />
                              <div className="min-w-0">
                                <p className="font-medium text-[#111111] truncate">{file.name}</p>
                                <span className="text-[10px] text-[#6B7280]">{file.size}</span>
                              </div>
                            </div>
                            <a
                              href={/^(https?:\/\/|\/(?!\/)|#)/i.test(file.url || '') ? file.url : '#'}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => {
                                // Uploaded files need the user's sign-in, so fetch them instead of linking.
                                if (!isProtectedFileUrl(file.url)) return;
                                e.preventDefault();
                                fileService.open(file.url, file.name).catch((err) => showToast(err.message, 'error'));
                              }}
                              className="p-1 text-[#6B7280] hover:text-brand-dark rounded transition"
                              title="Download"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Tab 3: History */}
                {activeTab === 'history' && (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {(!task.activity || task.activity.length === 0) ? (
                      <p className="text-xs text-[#6B7280] py-3 text-center">No activity history recorded.</p>
                    ) : (
                      task.activity.map((act) => (
                        <div key={act.id} className="flex items-start gap-2 text-xs p-2 bg-[#F7F7F8] rounded border border-[#E5E7EB]">
                          <div className="w-1.5 h-1.5 rounded-full bg-brand-dark mt-1.5 flex-shrink-0" />
                          <div className="flex-1">
                            <p className="text-[#111111] font-medium">{act.message}</p>
                            <span className="text-[10px] text-[#6B7280]">{act.timestamp ? format(new Date(act.timestamp), 'dd MMM yyyy, HH:mm') : ''}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Submission Prompt */}
              {showSubmitPrompt && (
                <div className="p-3 bg-[#F3E8FF]/50 border border-brand-light rounded-md space-y-2 text-xs">
                  <h5 className="font-semibold text-brand-dark flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5" />
                    Submit work for Manager Review
                  </h5>
                  <textarea
                    rows={2}
                    value={submissionNote}
                    onChange={(e) => setSubmissionNote(e.target.value)}
                    placeholder="Optional submission note (e.g. Exported final cut in 4k)..."
                    className="w-full text-xs p-2 rounded border border-[#E5E7EB] bg-white focus:outline-none focus:border-brand-dark"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setShowSubmitPrompt(false)}
                      className="px-2.5 py-1 text-xs text-[#6B7280] hover:bg-gray-100 rounded"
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
            <div className="p-5 bg-[#F7F7F8] space-y-4 text-xs">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Task Information
              </h4>

              <div className="space-y-3 divide-y divide-[#E5E7EB]">
                <div className="pt-2 first:pt-0">
                  <span className="text-[#6B7280] text-[11px] block mb-1">Status</span>
                  <div>{formatStatusBadge(task.status)}</div>
                </div>

                <div className="pt-2">
                  <span className="text-[#6B7280] text-[11px] block mb-1">Priority / Urgency</span>
                  <div>{formatUrgencyDot(task.urgency)}</div>
                </div>

                <div className="pt-2">
                  <span className="text-[#6B7280] text-[11px] block mb-1">Assigned Employee</span>
                  <div className="flex items-center gap-2 font-medium text-[#111111]">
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
                  <span className="text-[#6B7280] text-[11px] block mb-1">Assigned Manager</span>
                  <div className="flex items-center gap-1.5 font-medium text-[#111111]">
                    <ShieldCheck className="w-3.5 h-3.5 text-brand-dark" />
                    <span>{manager?.name || 'Not set'}</span>
                  </div>
                </div>

                <div className="pt-2">
                  <span className="text-[#6B7280] text-[11px] block mb-1">Client</span>
                  <div className="font-medium text-[#111111]">{task.clientName || 'No client'}</div>
                </div>

                <div className="pt-2">
                  <span className="text-[#6B7280] text-[11px] block mb-1">Deadline</span>
                  <div className={`font-medium ${isOverdue ? 'text-red-600 font-semibold' : isDueToday ? 'text-amber-700 font-semibold' : 'text-[#111111]'}`}>
                    {task.deadline ? format(new Date(task.deadline), 'dd MMMM yyyy') : 'No deadline'}
                  </div>
                </div>

                <div className="pt-2">
                  <span className="text-[#6B7280] text-[11px] block mb-1">Created At</span>
                  <div className="text-[#6B7280]">
                    {task.createdAt ? format(new Date(task.createdAt), 'dd MMM yyyy, HH:mm') : '—'}
                  </div>
                </div>
              </div>

            </div>

          </div>

          {/* Modal Footer Actions */}
          <div className="px-5 py-3 border-t border-[#E5E7EB] bg-white flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#6B7280]">
              Status: <span className="font-semibold text-[#111111]">{task.status.replace(/_/g, ' ')}</span>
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
                      Pending Manager Review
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
                  className="mr-auto px-3 py-1.5 bg-white border border-red-300 text-red-700 hover:bg-red-50 text-xs font-medium rounded transition inline-flex items-center gap-1 disabled:opacity-50"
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
                        className="px-3 py-1.5 bg-white border border-red-300 text-red-700 hover:bg-red-50 text-xs font-medium rounded transition"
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
                className="px-3 py-1.5 text-xs text-[#6B7280] bg-[#F7F7F8] hover:bg-gray-200/70 rounded transition"
              >
                Close
              </button>
            </div>
          </div>

        </div>
      </div>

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
