import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { Archive, Building2, CalendarDays, ExternalLink, Globe, Loader2, Mail, Pencil, Phone, Plus, Trash2, Undo2, Upload, User, Wand2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import fileService, { formatFileSize } from '../../services/fileService';
import clientService from '../../services/clientService';
import userService from '../../services/userService';
import { useNotifications } from '../../context/NotificationContext';
import { DEPARTMENTS, StatusMark, formatUrgencyDot, getStatusConfig } from '../../utils/formatters';
import { dueOf } from '../../components/tasks/taskGroups';
import EmptyState from '../../components/common/EmptyState';
import Avatar from '../../components/common/Avatar';
import { Card, Tag, Waiting } from '../../components/common/kit';
import { DropMenu } from '../../components/ui/menu';
import { confirmDialog } from '../../components/ui/dialog';
import SlideTabs from '../../components/ui/tabs';
import { CARD_GRID } from '../../components/media/cards';
import TaskDetailModal from '../../components/tasks/TaskDetailModal';
import TaskCreateModal from '../../components/tasks/TaskCreateModal';
import NewTaskMenu from '../../components/tasks/NewTaskMenu';
import ClientFormModal from '../../components/clients/ClientFormModal';
import ClientBilling from '../../components/clients/ClientBilling';
import { ClientMark, MonthStrip, SOCIAL_PLATFORMS, retainerState, safeHref, socialHref } from '../../components/clients/clientUtils';
import { coversOf } from '../../components/clients/clientCovers';
import AddFilesModal from '../../components/files/AddFilesModal';
import FileThumb from '../../components/files/FileThumb';
import { extOf, linkProvider } from '../../components/files/fileUtils';

const TABS = ['overview', 'work', 'files', 'billing'];
const WORK = [
  { id: 'open', label: 'Open', match: (t) => t.status !== 'finished' },
  { id: 'approve', label: 'Needs approval', match: (t) => t.status === 'shared_for_approval' },
  { id: 'done', label: 'Approved', match: (t) => t.status === 'finished' },
  { id: 'all', label: 'All', match: () => true }
];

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
  // The tab is in the address, so Back and shared links work.
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'overview';
  const setTab = (t) => setParams(t === 'overview' ? {} : { tab: t }, { replace: true });
  const [work, setWork] = useState('open');
  const [showEdit, setShowEdit] = useState(false);
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [files, setFiles] = useState([]);
  const [uploadsEnabled, setUploadsEnabled] = useState(false);
  const [maxUpload, setMaxUpload] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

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
      setMaxUpload(statusRes.maxBytes || 0);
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
    const n = tasks.length;
    const ok = await confirmDialog({
      title: `Delete ${client.name}?`,
      body: `The client, its content calendar, its billing and its sheets in Tasks are deleted for good.${files.length ? ` Its ${files.length} file${files.length === 1 ? ' stays' : 's stay'} in Recently deleted for 7 days.` : ''}${n ? ` Its ${n} task${n === 1 ? ' stays' : 's stay'}, without a client.` : ''} To keep everything, archive it instead.`,
      action: 'Delete client', danger: true
    });
    if (!ok) return;
    try { const res = await clientService.deleteClient(id); showToast(res.message || 'Client deleted', 'success'); navigate('/clients'); } catch (err) { showToast(err.message || 'The client was not deleted', 'error'); }
  };
  const setStatus = async (status, undo = true) => {
    const before = client.status;
    try {
      await clientService.updateClient(id, { status });
      showToast(status === 'archived' ? 'Client archived' : 'Client is active', 'success', undo ? { label: 'Undo', onClick: () => setStatus(before, false) } : null);
      load();
    } catch (err) { showToast(err.message, 'error'); }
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
    if (uploadsEnabled && file.size <= maxUpload) {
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
    if (!(await confirmDialog({ title: `Delete ${file.name}?`, body: file.kind === 'link' ? 'The link is removed for everyone. The file it points to is not touched.' : 'The file goes for everyone. The owner can bring it back for 7 days.', action: 'Delete', danger: true }))) return;
    try { const res = await fileService.deleteFile(file.id); toastRef.current(res.message || 'File deleted', 'success'); load(); } catch (err) { toastRef.current(err.message || 'The file was not deleted', 'error'); }
  };

  const openFile = (file) => fileService.open(file.url, file.name).catch((err) => toastRef.current(err.message, 'error'));

  if (isLoading) return <Waiting rows={3} />;
  if (notFound || !client) return <EmptyState icon={Building2} title="This client isn’t here" description="It may have been deleted." actionLabel={null} />;

  const archived = client.status === 'archived';
  const r = retainerState(client.month);
  const person = (uid) => users.find((u) => u.id === uid);
  const cover = coversOf(files.map((f) => ({ ...f, clientId: client.id }))).get(client.id);
  const website = safeHref(client.website);
  const socials = SOCIAL_PLATFORMS.filter((p) => client.socials?.[p.key]);
  const open = tasks.filter((t) => t.status !== 'finished').sort((a, b) => new Date(a.deadline || 8.64e15) - new Date(b.deadline || 8.64e15));
  const contact = [
    client.contactName && [User, client.contactName],
    client.contactEmail && [Mail, client.contactEmail, `mailto:${client.contactEmail}`],
    client.contactPhone && [Phone, client.contactPhone, `tel:${client.contactPhone.replace(/[^\d+]/g, '')}`],
    client.website && [Globe, client.website.replace(/^https?:\/\//, ''), website, true],
    ...socials.map(({ key, icon }) => [icon, client.socials[key].replace(/^https?:\/\/(www\.)?/, ''), socialHref(key, client.socials[key]), true])
  ].filter(Boolean);

  return (
    <div>
      <nav aria-label="You are here" className="flex items-center gap-1.5 text-body text-mute mb-3">
        <Link to="/clients" className="hover:text-ink inline-flex items-center min-h-8">Clients</Link>
      </nav>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <ClientMark client={client} size={64} image={cover && <FileThumb file={cover} fit="object-cover" className="!absolute inset-0" />} />
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="page-title break-words">{client.name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-body text-mute">{client.industry}{client.status !== 'active' && <Tag tone={archived ? 'plain' : 'warn'}>{archived ? 'Archived' : 'Paused'}</Tag>}</p>
        </div>
        <div className="flex items-center gap-1 max-sm:w-full">
          {archived ? <button type="button" onClick={() => setStatus('active')} className="btn-ink"><Undo2 className="w-4 h-4" /> Bring back</button> : <><Link to={`/calendar?clientId=${client.id}`} className="btn-line mr-1"><CalendarDays className="w-4 h-4" /> Calendar</Link><NewTaskMenu onSingle={() => setShowCreateTask(true)} clientId={client.id} /></>}
          <DropMenu label={`More for ${client.name}`} width="w-48" className="max-sm:ml-auto" items={[
            { label: 'Edit details', icon: Pencil, onClick: () => setShowEdit(true) },
            !archived && { label: 'Archive', icon: Archive, onClick: () => setStatus('archived') },
            'line', { label: 'Delete client', icon: Trash2, danger: true, onClick: handleDelete }
          ]} />
        </div>
      </header>

      <SlideTabs label={client.name} className="mt-5 mb-5" value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'work', label: 'Work', count: open.length },
        { id: 'files', label: 'Files', count: files.length }, { id: 'billing', label: 'Billing' }
      ]} />

      {tab === 'overview' && (
        <div className="grid lg:grid-cols-[1.6fr_1fr] gap-4 items-start">
          <div className="space-y-4 min-w-0">
            <Card>
              {r ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-body font-normal tracking-normal text-mute">Delivered in {format(new Date(), 'MMMM')}</h2>
                      <p className="mt-1 num text-[40px] leading-[46px] font-semibold tracking-[-0.035em]">{r.delivered} <span className="text-mute">of {r.target}</span></p>
                    </div>
                    {r.unbriefed > 0 && !archived && <Link to={`/tasks/bulk?clientId=${client.id}&count=${r.unbriefed}`} className="btn-line">Brief {r.unbriefed === 1 ? 'the last one' : `the other ${r.unbriefed}`}</Link>}
                  </div>
                  <div className="mt-4"><MonthStrip month={client.month} bare /></div>
                  <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-body text-mute">
                    {[['bg-purple-bright', 'delivered', r.delivered], ['bg-purple/45', 'in the works', r.open], ['bg-ink/10', 'not briefed yet', r.unbriefed]].map(([dot, label, n]) => <li key={label} className="inline-flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-[3px] ${dot}`} aria-hidden="true" /><span><span className="num font-semibold text-ink">{n}</span> {label}</span></li>)}
                  </ul>
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-body text-mute max-w-[46ch]"><span className="block text-read font-semibold text-ink">No monthly target</span>Set how many pieces you owe them a month, and you’ll see if you’re falling behind.</p>
                  <button type="button" onClick={() => setShowEdit(true)} className="btn-line">Set a target</button>
                </div>
              )}
            </Card>
            <Card title="Next up" action={open.length > 5 && <button type="button" onClick={() => setTab('work')} className="btn-quiet btn-sm">All {open.length}</button>}>
              {open.length ? <TaskList tasks={open.slice(0, 5)} person={person} onOpen={setSelectedTask} /> : <p className="text-body text-mute">No open work. New tasks for {client.name} show up here.</p>}
            </Card>
          </div>
          <div className="space-y-4 min-w-0">
            <Card title="Contact" action={<button type="button" onClick={() => setShowEdit(true)} className="btn-quiet btn-sm -mr-2">Edit</button>}>
              {contact.length ? (
                <ul className="-my-1.5">
                  {contact.map(([Icon, text, href, out], i) => (
                    <li key={i} className="flex items-center gap-3 min-h-9 text-body"><Icon className="w-4 h-4 text-mute shrink-0" aria-hidden="true" />
                      {href ? <a href={href} {...(out ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="truncate text-ink hover:text-purple-deep hover:underline underline-offset-2">{text}</a> : <span className="truncate">{text}</span>}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-body text-mute">Add who to call, their email and social accounts.</p>}
            </Card>
            <Card title="Working on it">
              {client.team.length ? (
                <ul className="-my-1">
                  {client.team.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 py-1.5"><Avatar name={m.name} src={m.avatarUrl} size={32} />
                      <span className="min-w-0 flex-1"><span className="block truncate text-body font-semibold">{m.name}</span><span className="block truncate text-small text-mute">{m.title || DEPARTMENTS[m.department]?.label || ''}</span></span>
                      <span className="num text-small text-mute whitespace-nowrap">{m.activeTasks} open of {m.totalTasks}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-body text-mute">Nobody yet. People show up when you give them a task.</p>}
            </Card>
            {client.notes && <Card title="Notes"><p className="text-read whitespace-pre-wrap break-words">{client.notes}</p></Card>}
          </div>
        </div>
      )}

      {tab === 'work' && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <SlideTabs look="pill" label="Show" value={work} onChange={setWork} tabs={WORK.map((t) => ({ ...t, count: tasks.filter(t.match).length }))} />
            <Link to={`/tasks?clientId=${client.id}`} className="btn-quiet btn-sm">Open in Tasks</Link>
          </div>
          {(() => {
            const shown = (work === 'open' ? open : tasks).filter(WORK.find((t) => t.id === work).match);
            return shown.length ? <TaskList tasks={shown} person={person} onOpen={setSelectedTask} /> : <p className="py-12 text-center text-body text-mute">Nothing here.</p>;
          })()}
        </Card>
      )}

      {tab === 'files' && (
        <div className="space-y-4">
          {!archived && (
            <label onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }} onDragLeave={() => setIsDragging(false)} onDrop={onDrop}
              className={cn('flex flex-col items-center justify-center gap-1 text-center px-6 py-9 rounded-2xl border-2 border-dashed cursor-pointer transition-colors focus-within:border-purple', isDragging ? 'border-purple bg-purple-soft' : 'border-line-strong hover:border-purple bg-ink-2')}>
              <input type="file" accept="application/pdf,.pdf" className="sr-only" aria-label="Choose the client’s script PDF" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; takeScriptPdf(f); }} />
              {isUploading ? <Loader2 className="w-6 h-6 animate-spin text-purple-deep" /> : <Upload className="w-6 h-6 text-purple-deep" aria-hidden="true" />}
              <span className="mt-2 text-read font-semibold">{isUploading ? 'Saving the PDF…' : 'Drop their script PDF here'}</span>
              <span className="text-body text-mute max-w-[52ch]">Each script in it becomes a task, which you check first. Other files are saved with the client.</span>
            </label>
          )}
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-section font-semibold">{files.length ? 'Newest files' : 'No files yet'}</h2>
            <div className="flex items-center gap-2">
              {files.length > 0 && <Link to={`/files?client=${client.id}`} className="btn-quiet btn-sm">All files and folders</Link>}
              {!archived && <button type="button" onClick={() => setAddFiles({ mode: 'upload', files: [] })} className="btn-line btn-sm"><Plus className="w-4 h-4" /> Add files</button>}
            </div>
          </div>
          {files.length > 0 && (
            <ul className={CARD_GRID}>
              {files.slice(0, 12).map((f) => (
                <li key={f.id} className="group relative rounded-xl bg-ink-3 hover:bg-ink-4 p-1.5 transition-colors">
                  <button type="button" onClick={() => openFile(f)} className="block w-full text-left rounded-lg">
                    <FileThumb file={f} className="aspect-square rounded-lg" />
                    <span className="block px-2 pt-2.5 truncate text-body font-semibold text-ink">{f.name}</span>
                    <span className="flex items-center h-9 pointer-coarse:h-10 pl-2 pr-10 text-small text-mute"><span className="truncate">{f.kind === 'link' ? linkProvider(f.url) : formatFileSize(f.size)}, {format(new Date(f.uploadedAt), 'd MMM')}</span></span>
                  </button>
                  <DropMenu label={`More for ${f.name}`} side="top" width="w-48" className="!absolute right-1 bottom-1" items={[
                    !archived && extOf(f.name) === 'pdf' && f.kind !== 'link' && { label: 'Make tasks from it', icon: Wand2, onClick: () => navigate(`/tasks/bulk?clientId=${client.id}&fileId=${f.id}&fileName=${encodeURIComponent(f.name)}`) },
                    { label: 'Open', icon: ExternalLink, onClick: () => openFile(f) },
                    f.canEdit !== false && { label: 'Delete', icon: Trash2, danger: true, onClick: () => handleDeleteFile(f) }
                  ]} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === 'billing' && <ClientBilling clientId={client.id} toast={(msg, kind) => toastRef.current(msg, kind)} />}

      {addFiles && (
        <AddFilesModal initialMode={addFiles.mode} initialFiles={addFiles.files} clients={[{ id: client.id, name: client.name }]} defaultClientId={client.id} onClose={() => setAddFiles(null)}
          onAdded={(added) => { toastRef.current(added.length === 1 ? `${added[0].name} added` : `${added.length} files added`, 'success'); load(); }} />
      )}
      {showEdit && <ClientFormModal client={client} onClose={() => setShowEdit(false)} onSaved={load} />}
      <TaskCreateModal isOpen={showCreateTask} onClose={() => setShowCreateTask(false)} onTaskCreated={load} defaultClientId={client.id} />
      {selectedTask && (
        <TaskDetailModal isOpen onClose={() => setSelectedTask(null)} task={selectedTask} assignee={person(selectedTask.assignedTo)} manager={person(selectedTask.managerId)}
          onTaskUpdated={(updated) => { setSelectedTask(updated); load(); }} onTaskDeleted={() => { setSelectedTask(null); load(); }} />
      )}
    </div>
  );
};

const TaskList = ({ tasks, person, onOpen }) => (
  <ul className="-my-1.5">
    {tasks.map((t) => {
      const due = dueOf(t);
      const who = person(t.assignedTo);
      const status = getStatusConfig(t.status);
      return (
        <li key={t.id}>
          <button type="button" onClick={() => onOpen(t)} className="w-full text-left flex items-center gap-3 min-h-14 -mx-2 px-2 w-[calc(100%+16px)] rounded-lg hover:bg-mist transition-colors">
            <StatusMark status={t.status} size={18} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2"><span className="truncate text-body font-semibold">{t.title}</span>{formatUrgencyDot(t.urgency)}</span>
              <span className={`block truncate text-small ${status.badgeClass}`}>{status.label}</span>
            </span>
            <span title={who?.name}><Avatar name={who?.name || '?'} src={who?.avatarUrl} size={26} /><span className="sr-only">{who?.name || 'Nobody yet'}</span></span>
            <span className={`num w-20 text-right text-small ${due.late ? 'text-bad font-semibold' : 'text-mute'}`}>{due.text}</span>
          </button>
        </li>
      );
    })}
  </ul>
);

export default ClientDetailPage;
