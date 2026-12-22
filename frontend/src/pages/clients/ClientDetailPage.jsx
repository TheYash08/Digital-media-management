import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Trash2, Plus, Mail, Phone, Globe, User, ExternalLink, AlertCircle, FileText, Upload, Loader2, Wand2 } from 'lucide-react';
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
import { ClientStatusBadge, SOCIAL_PLATFORMS, socialHref, safeHref, RetainerStrip, retainerState } from '../../components/clients/clientUtils';
import NewTaskMenu from '../../components/tasks/NewTaskMenu';
import Avatar from '../../components/common/Avatar';
import AddFilesModal from '../../components/files/AddFilesModal';
import ClientBilling from '../../components/clients/ClientBilling';
import { FileTile, categoryLabel, linkProvider, extOf } from '../../components/files/fileUtils';

const TABS = [
  { id: 'open', label: 'Open', match: (t) => t.status !== 'finished' },
  { id: 'shared_for_approval', label: 'Awaiting Review', match: (t) => t.status === 'shared_for_approval' },
  { id: 'finished', label: 'Delivered', match: (t) => t.status === 'finished' },
  { id: 'all', label: 'All', match: () => true }
];

const DetailRow = ({ icon: Icon, label, children }) => (
  <div className="flex items-start gap-2 py-1.5">
    <Icon className="w-3.5 h-3.5 text-[#6F6758] mt-0.5 flex-shrink-0" />
    <div className="min-w-0">
      <div className="text-[10px] text-[#A29A89] uppercase tracking-wide">{label}</div>
      <div className="text-xs text-[#17140F] break-words">{children}</div>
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

  // A script PDF dropped (or picked) on the client page goes straight to the task
  // preview: saved to the client's files first when storage is on, otherwise
  // handed over in memory so its text can still be read.
  const [isDragging, setIsDragging] = useState(false);
  const takeScriptPdf = async (file) => {
    if (!file) return;
    if (file.type && file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      // Not a script: file it with the client instead.
      setAddFiles({ mode: 'upload', files: [file] });
      return;
    }
    if (uploadsEnabled && file.size <= 4 * 1024 * 1024) {
      setIsUploading(true);
      try {
        const res = await fileService.upload(file, { clientId: id });
        navigate(`/tasks/bulk?clientId=${id}&fileId=${res.file.id}&fileName=${encodeURIComponent(res.file.name)}`);
      } catch (err) {
        toastRef.current(err.message || 'Upload failed', 'error');
        setIsUploading(false);
      }
      return;
    }
    navigate(`/tasks/bulk?clientId=${id}&method=pdf`, { state: { pdfFile: file } });
  };
  const [addFiles, setAddFiles] = useState(null); // { mode, files }
  const onDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    // One PDF = a script to turn into tasks. Several files = just file them.
    if (dropped.length > 1) setAddFiles({ mode: 'upload', files: dropped });
    else takeScriptPdf(dropped[0]);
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

  if (isLoading) return <div className="text-xs text-[#6F6758] p-6 text-center">Loading client...</div>;
  if (notFound || !client) {
    return (
      <div className="bg-card border border-[#E3DCCD] rounded-md p-8 text-center">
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
    <div className="space-y-5">
      <Link to="/clients" className="inline-flex items-center gap-1 text-[12px] text-mute hover:text-ink">
        <ArrowLeft className="w-3.5 h-3.5" /> All clients
      </Link>

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow mb-2 flex items-center gap-2">Client <ClientStatusBadge status={client.status} /></div>
          <h1 className="page-title truncate">{client.name}</h1>
          <p className="text-[13px] text-mute mt-2">{client.industry || 'No industry set'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {client.status !== 'archived' ? (
            <NewTaskMenu onSingle={() => setShowCreateTask(true)} clientId={client.id} />
          ) : (
            <span className="text-[12px] text-mute self-center">Reactivate this client to add work</span>
          )}
          <button onClick={() => setShowEdit(true)} className="btn-line">
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
          <button onClick={() => setConfirmDelete(true)} className="btn-line !text-signal-700 hover:!border-signal-500" aria-label="Delete client">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="panel overflow-hidden grid grid-cols-2 sm:flex">
        {[
          ['Open', client.stats.active, 'text-ink'],
          ['Awaiting review', client.stats.inReview, 'text-[#8A5A08]'],
          ['Delivered', client.stats.finished, 'text-[#22663E]'],
          ['Overdue', client.stats.overdue, client.stats.overdue ? 'text-signal-600' : 'text-mute'],
          ['Next due', client.stats.nextDeadline ? format(new Date(client.stats.nextDeadline), 'd MMM') : '—', 'text-ink']
        ].map(([label, value, tone]) => (
          <div key={label} className="sm:flex-1 px-4 py-3 border-line border-b sm:border-b-0 even:border-l sm:even:border-l-0 sm:border-r sm:last:border-r-0 last:odd:col-span-2 last:border-b-0">
            <div className="eyebrow">{label}</div>
            <div className={`font-display text-[26px] leading-none mt-2 font-semibold num ${tone}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="space-y-4">
          <section className="panel p-5">
            <h2 className="font-display text-[16px] font-semibold text-ink mb-3">Client details</h2>
            <DetailRow icon={User} label="Contact">{client.contactName || '—'}</DetailRow>
            <DetailRow icon={Mail} label="Email">
              {client.contactEmail ? <a className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink" href={`mailto:${client.contactEmail}`}>{client.contactEmail}</a> : '—'}
            </DetailRow>
            <DetailRow icon={Phone} label="Phone">
              {client.contactPhone ? <a className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink" href={`tel:${client.contactPhone.replace(/[^\d+]/g, '')}`}>{client.contactPhone}</a> : '—'}
            </DetailRow>
            <DetailRow icon={Globe} label="Website">
              {website ? <a className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink" href={website} target="_blank" rel="noopener noreferrer">{client.website.replace(/^https?:\/\//, '')}</a> : '—'}
            </DetailRow>
          </section>

          <section className="panel p-5">
            <h2 className="font-display text-[16px] font-semibold text-ink mb-3">Social platforms</h2>
            {socials.length === 0 ? (
              <p className="text-[11px] text-[#A29A89]">None added yet. Use Edit to add them.</p>
            ) : (
              <ul className="space-y-1.5">
                {socials.map(({ key, label, icon: Icon }) => {
                  const href = socialHref(key, client.socials[key]);
                  return (
                    <li key={key} className="flex items-center gap-2 text-xs">
                      <Icon className="w-3.5 h-3.5 text-[#6F6758]" />
                      <span className="text-[#6F6758] w-20 flex-shrink-0">{label}</span>
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer" className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink truncate inline-flex items-center gap-1">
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

          <section className="panel p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="font-display text-[16px] font-semibold text-ink">Files &amp; scripts</h2>
              <div className="flex items-center gap-1">
                {client.status !== 'archived' && (
                  <button onClick={() => setAddFiles({ mode: 'upload', files: [] })} className="text-[11.5px] font-medium px-2 py-1 rounded-md border border-line hover:border-ink/40 text-ink">
                    Add files
                  </button>
                )}
                <Link to={`/files?client=${client.id}`} className="text-[11.5px] font-medium px-2 py-1 rounded-md text-mute hover:text-ink">
                  All →
                </Link>
              </div>
            </div>
            {client.status !== 'archived' && (
              <label
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={onDrop}
                className={`mb-3 flex flex-col items-center justify-center gap-1 text-center px-3 py-5 rounded-xl border-2 border-dashed cursor-pointer transition-colors ${
                  isDragging ? 'border-signal-500 bg-signal-50' : 'border-line-strong hover:border-ink/40 bg-paper-2/50'
                }`}
              >
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  aria-label="Drop or choose the client's script PDF"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; takeScriptPdf(f); }}
                />
                {isUploading ? <Loader2 className="w-5 h-5 animate-spin text-mute" /> : <Upload className="w-5 h-5 text-mute" />}
                <span className="text-[12.5px] font-medium text-ink">{isUploading ? 'Saving the PDF…' : "Drop the client's script PDF"}</span>
                <span className="text-[11px] text-mute">Each script becomes a task you can check before creating. Other files (logos, footage, briefs) are filed here.</span>
              </label>
            )}
            {files.length === 0 ? null : (
              <ul className="space-y-1.5">
                {files.slice(0, 6).map((file) => {
                  const isLink = file.kind === 'link';
                  const isPdf = !isLink && extOf(file.name) === 'pdf';
                  return (
                    <li key={file.id} className="p-2 rounded-lg border border-[#EEE9DE]">
                      <button onClick={() => openFile(file)} className="flex items-center gap-2.5 text-left w-full group">
                        <FileTile file={file} size="sm" />
                        <span className="min-w-0">
                          <span className="block text-xs font-medium text-[#17140F] group-hover:underline underline-offset-2 truncate">{file.name}</span>
                          <span className="block text-[10px] text-[#A29A89] truncate">
                            {[categoryLabel(file.category), isLink ? linkProvider(file.url) : formatFileSize(file.size), file.uploadedByName, format(new Date(file.uploadedAt), 'dd MMM')].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </button>
                      <div className="flex items-center gap-3 mt-1.5 pl-[42px] text-[11px]">
                        {client.status !== 'archived' && isPdf && (
                          <Link
                            to={`/tasks/bulk?clientId=${client.id}&fileId=${file.id}&fileName=${encodeURIComponent(file.name)}`}
                            className="inline-flex items-center gap-1 font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink"
                          >
                            <Wand2 className="w-3 h-3" /> Create tasks
                          </Link>
                        )}
                        <button onClick={() => openFile(file)} className="text-[#6F6758] hover:text-ink">Open</button>
                        {file.canEdit !== false && (fileToDelete === file.id ? (
                          <>
                            <button onClick={() => handleDeleteFile(file)} className="font-semibold text-red-600 hover:underline">Confirm delete</button>
                            <button onClick={() => setFileToDelete(null)} className="text-[#6F6758]">Cancel</button>
                          </>
                        ) : (
                          <button onClick={() => setFileToDelete(file.id)} className="text-[#6F6758] hover:text-red-600">Delete</button>
                        ))}
                      </div>
                    </li>
                  );
                })}
                {files.length > 6 && (
                  <li>
                    <Link to={`/files?client=${client.id}`} className="block text-center text-[11.5px] font-medium text-ink py-1.5 hover:underline">
                      See all {files.length} files
                    </Link>
                  </li>
                )}
              </ul>
            )}
            {addFiles && (
              <AddFilesModal
                initialMode={addFiles.mode}
                initialFiles={addFiles.files}
                clients={[{ id: client.id, name: client.name }]}
                defaultClientId={client.id}
                onClose={() => setAddFiles(null)}
                onAdded={(added) => { toastRef.current(added.length === 1 ? `${added[0].name} added` : `${added.length} files added`, 'success'); load(); }}
              />
            )}
          </section>

          {client.notes && (
            <section className="panel p-5">
              <h2 className="font-display text-[16px] font-semibold text-ink mb-3">Notes</h2>
              <p className="text-xs text-[#3D372D] whitespace-pre-wrap leading-relaxed">{client.notes}</p>
            </section>
          )}
        </div>

        <div className="lg:col-span-2 space-y-4 order-first lg:order-none">
          <section className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold">Retainer · {format(new Date(), 'MMMM')}</h2>
                <p className="text-[12px] text-mute">
                  {client.monthlyTarget
                    ? `${client.monthlyTarget} pieces a month. The red line is where you should be by today.`
                    : 'Set how many pieces you owe this client each month, and see at a glance if you are falling behind.'}
                </p>
              </div>
              {(() => {
                const r = retainerState(client.month);
                if (!client.monthlyTarget) {
                  return <button onClick={() => setShowEdit(true)} className="btn-line">Set monthly retainer</button>;
                }
                if (r?.unbriefed > 0 && client.status !== 'archived') {
                  return (
                    <Link to={`/tasks/bulk?clientId=${client.id}&count=${r.unbriefed}`} className="btn-ink">
                      Brief the remaining {r.unbriefed}
                    </Link>
                  );
                }
                return null;
              })()}
            </div>
            {client.monthlyTarget > 0 && <RetainerStrip month={client.month} />}
          </section>

          <ClientBilling clientId={client.id} toast={(msg, kind) => toastRef.current(msg, kind)} />

          <section className="panel p-5">
            <h2 className="font-display text-[16px] font-semibold text-ink mb-3">Who's working on {client.name}</h2>
            {client.team.length === 0 ? (
              <p className="text-[11px] text-[#A29A89]">No one yet. Tasks you create for this client will show their assignees here.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {client.team.map((m) => (
                  <div key={m.id} className="flex items-center gap-2.5 p-2 rounded border border-[#EEE9DE]">
                    <Avatar name={m.name} src={m.avatarUrl} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#17140F] truncate">{m.name}</div>
                      <div className="text-[11px] text-[#6F6758] truncate">{m.title || DEPARTMENTS[m.department]?.label || ''}</div>
                    </div>
                    <div className="text-right text-[11px]">
                      <div className="font-semibold text-brand-dark">{m.activeTasks} active</div>
                      <div className="text-[#A29A89]">{m.totalTasks} total</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-card rounded-md border border-[#E3DCCD] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
              <h2 className="font-display text-[16px] font-semibold text-ink">Work for {client.name}</h2>
              <Link to={`/tasks?clientId=${client.id}`} className="text-[11px] text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">Open in Tasks</Link>
            </div>
            <div className="flex gap-1 px-4 pt-2 border-b border-[#E3DCCD] overflow-x-auto">
              {TABS.map((t) => {
                const count = tasks.filter(t.match).length;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`px-2.5 py-2 text-xs font-medium border-b-2 -mb-px whitespace-nowrap ${tab === t.id ? 'border-brand-dark text-brand-dark' : 'border-transparent text-[#6F6758] hover:text-[#17140F]'}`}
                  >
                    {t.label} <span className="ml-1 text-[10px] text-[#A29A89]">{count}</span>
                  </button>
                );
              })}
            </div>
            {shown.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#A29A89]">No tasks here.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[12.5px]">
                  <thead className="bg-[#F7F6F3] text-[11px] font-semibold text-[#6F6758] uppercase tracking-wider">
                    <tr>
                      <th className="py-2 px-4 min-w-[220px]">Task</th>
                      <th className="py-2 px-3">Assignee</th>
                      <th className="py-2 px-3">Priority</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEE9DE]">
                    {shown.map((t) => {
                      const due = t.deadline ? new Date(t.deadline) : null;
                      const late = due && t.status !== 'finished' && isPast(due) && !isToday(due);
                      return (
                        <tr key={t.id} onClick={() => setSelectedTask(t)} className="hover:bg-[#F8F5EE] cursor-pointer">
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-[#17140F]">{t.title}</div>
                            <div className="text-[11px] text-[#6F6758]">{DEPARTMENTS[t.type]?.label}</div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{userById(t.assignedTo)?.name || '—'}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{formatUrgencyDot(t.urgency)}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{formatStatusBadge(t.status)}</td>
                          <td className={`py-2.5 px-3 whitespace-nowrap ${late ? 'text-red-600 font-semibold' : 'text-[#6F6758]'}`}>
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
          <div className="bg-card rounded-md max-w-sm w-full p-5 border border-[#E3DCCD] shadow-lg">
            <h3 className="text-sm font-bold text-[#17140F]">Delete {client.name}?</h3>
            <p className="text-xs text-[#6F6758] mt-2 leading-relaxed">
              The client, its details{files.length ? ` and its ${files.length} uploaded file${files.length === 1 ? '' : 's'}` : ''} will be removed for good.
              {tasks.length > 0 && (
                <span className="block mt-2 text-amber-800">
                  <AlertCircle className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />
                  Its {tasks.length} task{tasks.length === 1 ? '' : 's'} will stay, without a client. To keep the history, set the status to Archived instead.
                </span>
              )}
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 text-xs text-[#6F6758] bg-[#F7F6F3] hover:bg-gray-200/70 rounded">Cancel</button>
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
