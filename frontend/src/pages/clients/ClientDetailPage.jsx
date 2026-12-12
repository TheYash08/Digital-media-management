import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Trash2, Plus, Mail, Phone, Globe, User, ExternalLink, AlertCircle, Layers, FileText, Upload, Loader2, Wand2 } from 'lucide-react';
import fileService, { formatFileSize } from '../../services/fileService';
import { format, isPast, isToday } from 'date-fns';
import clientService from '../../services/clientService';
import userService from '../../services/userService';
import { useNotifications } from '../../context/NotificationContext';
import { formatStatusBadge, formatUrgencyDot, DEPARTMENTS } from '../../utils/formatters';
import EmptyState from '../../components/common/EmptyState';
import TaskDetailModal from '../../components/tasks/TaskDetailModal';
import TaskCreateModal from '../../components/tasks/TaskCreateModal';
import ClientFormModal from '../../components/clients/ClientFormModal';
import { ClientStatusBadge, SOCIAL_PLATFORMS, socialHref, safeHref } from '../../components/clients/clientUtils';

const TABS = [
  { id: 'open', label: 'Open', match: (t) => t.status !== 'finished' },
  { id: 'shared_for_approval', label: 'Awaiting Review', match: (t) => t.status === 'shared_for_approval' },
  { id: 'finished', label: 'Delivered', match: (t) => t.status === 'finished' },
  { id: 'all', label: 'All', match: () => true }
];

const DetailRow = ({ icon: Icon, label, children }) => (
  <div className="flex items-start gap-2 py-1.5">
    <Icon className="w-3.5 h-3.5 text-[#6B7280] mt-0.5 flex-shrink-0" />
    <div className="min-w-0">
      <div className="text-[10px] text-[#9CA3AF] uppercase tracking-wide">{label}</div>
      <div className="text-xs text-[#111111] break-words">{children}</div>
    </div>
  </div>
);

export const ClientDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useNotifications();
  // showToast changes on every render; keep the latest in a ref so load() stays stable.
  const toastRef = useRef(showToast);
  toastRef.current = showToast;
  const [client, setClient] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState('open');
  const [showEdit, setShowEdit] = useState(false);
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [files, setFiles] = useState([]);
  const [uploadsEnabled, setUploadsEnabled] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [fileToDelete, setFileToDelete] = useState(null);
  const fileInputRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const [clientRes, usersRes, filesRes, statusRes] = await Promise.all([
        clientService.getClient(id),
        userService.getUsers(),
        fileService.listClientFiles(id).catch(() => ({ files: [] })),
        fileService.status().catch(() => ({ uploads: false }))
      ]);
      setClient(clientRes.client);
      setTasks(clientRes.tasks || []);
      setUsers(usersRes.users || []);
      setFiles(filesRes.files || []);
      setUploadsEnabled(!!statusRes.uploads);
      setNotFound(false);
    } catch (err) {
      if (err.status === 404) setNotFound(true);
      else toastRef.current(err.message || 'Could not load the client', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const res = await clientService.deleteClient(id);
      showToast(res.message || 'Client deleted', 'success');
      navigate('/clients');
    } catch (err) {
      showToast(err.message || 'Could not delete the client', 'error');
      setIsDeleting(false);
    }
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploading(true);
    try {
      const res = await fileService.upload(file, { clientId: id });
      toastRef.current(res.message || 'File uploaded', 'success');
      load();
    } catch (err) {
      toastRef.current(err.message || 'Upload failed', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteFile = async (file) => {
    try {
      const res = await fileService.deleteFile(file.id);
      toastRef.current(res.message || 'File deleted', 'success');
      setFileToDelete(null);
      load();
    } catch (err) {
      toastRef.current(err.message || 'Could not delete the file', 'error');
    }
  };

  const openFile = (file) => fileService.open(file.url, file.name).catch((err) => toastRef.current(err.message, 'error'));

  if (isLoading) return <div className="text-xs text-[#6B7280] p-6 text-center">Loading client...</div>;
  if (notFound || !client) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-md p-8 text-center">
        <EmptyState title="Client not found" description="It may have been deleted." actionLabel="Back to Clients" onAction={() => navigate('/clients')} />
      </div>
    );
  }

  const activeTab = TABS.find((t) => t.id === tab) || TABS[0];
  const shown = tasks.filter(activeTab.match);
  const userById = (uid) => users.find((u) => u.id === uid);
  const website = safeHref(client.website);
  const socials = SOCIAL_PLATFORMS.filter((p) => client.socials?.[p.key]);

  return (
    <div className="space-y-4">
      <Link to="/clients" className="inline-flex items-center gap-1 text-xs text-[#6B7280] hover:text-brand-dark">
        <ArrowLeft className="w-3.5 h-3.5" /> All clients
      </Link>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-md bg-[#F3E8FF] text-brand-dark flex items-center justify-center font-bold">
            {client.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-[#111111] truncate">{client.name}</h1>
              <ClientStatusBadge status={client.status} />
            </div>
            <p className="text-xs text-[#6B7280] mt-0.5">{client.industry || 'No industry set'}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowCreateTask(true)}
            disabled={client.status === 'archived'}
            title={client.status === 'archived' ? 'Reactivate this client to add work' : undefined}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" /> New Task
          </button>
          {client.status !== 'archived' && (
            <Link to={`/tasks/bulk?clientId=${client.id}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E5E7EB] hover:border-brand-dark text-xs font-medium rounded">
              <Layers className="w-3.5 h-3.5" /> Bulk Tasks
            </Link>
          )}
          <button onClick={() => setShowEdit(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E5E7EB] hover:bg-gray-50 text-xs font-medium rounded">
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
          <button onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-300 text-red-700 hover:bg-red-50 text-xs font-medium rounded">
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          ['Active', client.stats.active, 'text-brand-dark'],
          ['Awaiting Review', client.stats.inReview, 'text-[#D97706]'],
          ['Delivered', client.stats.finished, 'text-[#059669]'],
          ['Overdue', client.stats.overdue, client.stats.overdue ? 'text-[#DC2626]' : 'text-[#6B7280]'],
          ['Next Due', client.stats.nextDeadline ? format(new Date(client.stats.nextDeadline), 'dd MMM') : '—', 'text-[#111111]']
        ].map(([label, value, tone]) => (
          <div key={label} className="bg-white p-3 rounded-md border border-[#E5E7EB]">
            <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-0.5">{label}</div>
            <div className={`text-xl font-bold ${tone}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="space-y-4">
          <section className="bg-white rounded-md border border-[#E5E7EB] p-4">
            <h2 className="text-xs font-semibold text-[#111111] mb-2">Client details</h2>
            <DetailRow icon={User} label="Contact">{client.contactName || '—'}</DetailRow>
            <DetailRow icon={Mail} label="Email">
              {client.contactEmail ? <a className="text-brand-dark hover:underline" href={`mailto:${client.contactEmail}`}>{client.contactEmail}</a> : '—'}
            </DetailRow>
            <DetailRow icon={Phone} label="Phone">
              {client.contactPhone ? <a className="text-brand-dark hover:underline" href={`tel:${client.contactPhone.replace(/[^\d+]/g, '')}`}>{client.contactPhone}</a> : '—'}
            </DetailRow>
            <DetailRow icon={Globe} label="Website">
              {website ? <a className="text-brand-dark hover:underline" href={website} target="_blank" rel="noopener noreferrer">{client.website.replace(/^https?:\/\//, '')}</a> : '—'}
            </DetailRow>
          </section>

          <section className="bg-white rounded-md border border-[#E5E7EB] p-4">
            <h2 className="text-xs font-semibold text-[#111111] mb-2">Social platforms</h2>
            {socials.length === 0 ? (
              <p className="text-[11px] text-[#9CA3AF]">None added yet. Use Edit to add them.</p>
            ) : (
              <ul className="space-y-1.5">
                {socials.map(({ key, label, icon: Icon }) => {
                  const href = socialHref(key, client.socials[key]);
                  return (
                    <li key={key} className="flex items-center gap-2 text-xs">
                      <Icon className="w-3.5 h-3.5 text-[#6B7280]" />
                      <span className="text-[#6B7280] w-20 flex-shrink-0">{label}</span>
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand-dark hover:underline truncate inline-flex items-center gap-1">
                          {client.socials[key].replace(/^https?:\/\/(www\.)?/, '')}
                          <ExternalLink className="w-3 h-3 flex-shrink-0" />
                        </a>
                      ) : (
                        <span className="truncate">{client.socials[key]}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="bg-white rounded-md border border-[#E5E7EB] p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold text-[#111111]">Files &amp; scripts</h2>
              {uploadsEnabled && (
                <>
                  <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" onChange={handleUpload} className="hidden" aria-label="Upload PDF" />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-dark hover:underline disabled:opacity-60"
                  >
                    {isUploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                    {isUploading ? 'Uploading…' : 'Upload PDF'}
                  </button>
                </>
              )}
            </div>
            {!uploadsEnabled && (
              <p className="text-[11px] text-[#9CA3AF] mb-2">File storage isn't switched on for this server yet. You can still import a script PDF from Bulk Tasks; its text is saved in the tasks.</p>
            )}
            {files.length === 0 ? (
              uploadsEnabled && <p className="text-[11px] text-[#9CA3AF]">No files yet. Upload the client's script PDF (up to 4 MB) to keep it here and turn it into tasks.</p>
            ) : (
              <ul className="space-y-2">
                {files.map((file) => (
                  <li key={file.id} className="p-2 rounded border border-[#F3F4F6]">
                    <button onClick={() => openFile(file)} className="flex items-start gap-2 text-left w-full group">
                      <FileText className="w-4 h-4 text-brand-dark mt-0.5 flex-shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-[#111111] group-hover:text-brand-dark truncate">{file.name}</span>
                        <span className="block text-[10px] text-[#9CA3AF]">
                          {formatFileSize(file.size)} · {file.uploadedByName || 'Unknown'} · {format(new Date(file.uploadedAt), 'dd MMM yyyy')}
                        </span>
                      </span>
                    </button>
                    <div className="flex items-center gap-3 mt-1.5 pl-6 text-[11px]">
                      {client.status !== 'archived' && (
                        <Link
                          to={`/tasks/bulk?clientId=${client.id}&fileId=${file.id}&fileName=${encodeURIComponent(file.name)}`}
                          className="inline-flex items-center gap-1 font-medium text-brand-dark hover:underline"
                        >
                          <Wand2 className="w-3 h-3" /> Create tasks
                        </Link>
                      )}
                      <button onClick={() => openFile(file)} className="text-[#6B7280] hover:text-brand-dark">Open</button>
                      {fileToDelete === file.id ? (
                        <>
                          <button onClick={() => handleDeleteFile(file)} className="font-semibold text-red-600 hover:underline">Confirm delete</button>
                          <button onClick={() => setFileToDelete(null)} className="text-[#6B7280]">Cancel</button>
                        </>
                      ) : (
                        <button onClick={() => setFileToDelete(file.id)} className="text-[#6B7280] hover:text-red-600">Delete</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {client.notes && (
            <section className="bg-white rounded-md border border-[#E5E7EB] p-4">
              <h2 className="text-xs font-semibold text-[#111111] mb-2">Notes</h2>
              <p className="text-xs text-[#374151] whitespace-pre-wrap leading-relaxed">{client.notes}</p>
            </section>
          )}
        </div>

        <div className="lg:col-span-2 space-y-4">
          <section className="bg-white rounded-md border border-[#E5E7EB] p-4">
            <h2 className="text-xs font-semibold text-[#111111] mb-3">Who's working on {client.name}</h2>
            {client.team.length === 0 ? (
              <p className="text-[11px] text-[#9CA3AF]">No one yet. Tasks you create for this client will show their assignees here.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {client.team.map((m) => (
                  <div key={m.id} className="flex items-center gap-2.5 p-2 rounded border border-[#F3F4F6]">
                    <img
                      src={m.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(m.name)}&background=EDE9FE&color=4C1D95`}
                      alt=""
                      className="w-8 h-8 rounded-full object-cover bg-[#EDE9FE]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#111111] truncate">{m.name}</div>
                      <div className="text-[11px] text-[#6B7280] truncate">{m.title || DEPARTMENTS[m.department]?.label || ''}</div>
                    </div>
                    <div className="text-right text-[11px]">
                      <div className="font-semibold text-brand-dark">{m.activeTasks} active</div>
                      <div className="text-[#9CA3AF]">{m.totalTasks} total</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white rounded-md border border-[#E5E7EB] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
              <h2 className="text-xs font-semibold text-[#111111]">Work for {client.name}</h2>
              <Link to={`/tasks?clientId=${client.id}`} className="text-[11px] text-brand-dark hover:underline">Open in Tasks</Link>
            </div>
            <div className="flex gap-1 px-4 pt-2 border-b border-[#E5E7EB] overflow-x-auto">
              {TABS.map((t) => {
                const count = tasks.filter(t.match).length;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`px-2.5 py-2 text-xs font-medium border-b-2 -mb-px whitespace-nowrap ${tab === t.id ? 'border-brand-dark text-brand-dark' : 'border-transparent text-[#6B7280] hover:text-[#111111]'}`}
                  >
                    {t.label} <span className="ml-1 text-[10px] text-[#9CA3AF]">{count}</span>
                  </button>
                );
              })}
            </div>
            {shown.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#9CA3AF]">No tasks here.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F7F8] text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">
                    <tr>
                      <th className="py-2 px-4">Task</th>
                      <th className="py-2 px-3">Assignee</th>
                      <th className="py-2 px-3">Priority</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {shown.map((t) => {
                      const due = t.deadline ? new Date(t.deadline) : null;
                      const late = due && t.status !== 'finished' && isPast(due) && !isToday(due);
                      return (
                        <tr key={t.id} onClick={() => setSelectedTask(t)} className="hover:bg-[#F9FAFB] cursor-pointer">
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-[#111111]">{t.title}</div>
                            <div className="text-[11px] text-[#6B7280]">{DEPARTMENTS[t.type]?.label}</div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{userById(t.assignedTo)?.name || '—'}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{formatUrgencyDot(t.urgency)}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{formatStatusBadge(t.status)}</td>
                          <td className={`py-2.5 px-3 whitespace-nowrap ${late ? 'text-red-600 font-semibold' : 'text-[#6B7280]'}`}>
                            {due ? format(due, 'dd MMM yyyy') : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>

      {showEdit && <ClientFormModal client={client} onClose={() => setShowEdit(false)} onSaved={load} />}

      <TaskCreateModal
        isOpen={showCreateTask}
        onClose={() => setShowCreateTask(false)}
        onTaskCreated={load}
        defaultClientId={client.id}
      />

      {selectedTask && (
        <TaskDetailModal
          isOpen={!!selectedTask}
          onClose={() => setSelectedTask(null)}
          task={selectedTask}
          assignee={userById(selectedTask.assignedTo)}
          manager={userById(selectedTask.managerId)}
          onTaskUpdated={(updated) => { setSelectedTask(updated); load(); }}
          onTaskDeleted={() => { setSelectedTask(null); load(); }}
        />
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/30 backdrop-blur-[2px]">
          <div className="bg-white rounded-md max-w-sm w-full p-5 border border-[#E5E7EB] shadow-lg">
            <h3 className="text-sm font-bold text-[#111111]">Delete {client.name}?</h3>
            <p className="text-xs text-[#6B7280] mt-2 leading-relaxed">
              The client, its details{files.length ? ` and its ${files.length} uploaded file${files.length === 1 ? '' : 's'}` : ''} will be removed for good.
              {tasks.length > 0 && (
                <span className="block mt-2 text-amber-800">
                  <AlertCircle className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />
                  Its {tasks.length} task{tasks.length === 1 ? '' : 's'} will stay, without a client. To keep the history, set the status to Archived instead.
                </span>
              )}
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 text-xs text-[#6B7280] bg-[#F7F7F8] hover:bg-gray-200/70 rounded">Cancel</button>
              <button onClick={handleDelete} disabled={isDeleting} className="px-3 py-1.5 text-xs font-medium bg-red-600 hover:bg-red-700 text-white rounded disabled:opacity-60">
                {isDeleting ? 'Deleting...' : 'Delete Client'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClientDetailPage;
