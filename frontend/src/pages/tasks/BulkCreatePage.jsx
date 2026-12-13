import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ListOrdered, ClipboardPaste, FileText, Trash2, Upload, AlertCircle, Paperclip, Loader2, ChevronDown } from 'lucide-react';
import api from '../../services/api';
import PageHeader from '../../components/common/PageHeader';
import Avatar from '../../components/common/Avatar';
import { addDays, format } from 'date-fns';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import clientService from '../../services/clientService';
import fileService, { MAX_UPLOAD_BYTES, formatFileSize } from '../../services/fileService';
import { extractPdfLines, splitScripts, SPLIT_METHOD_LABELS } from '../../utils/pdfScripts';
import { useNotifications } from '../../context/NotificationContext';

const MAX_ROWS = 50;
const inputClass = 'w-full text-[12.5px] px-2.5 py-[7px] rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';
const labelClass = 'block eyebrow mb-1.5';

let rowSeq = 0;
const newRow = (title, description = '') => ({ key: ++rowSeq, title, description, assignedTo: '', deadline: '', touchedAssignee: false, touchedDeadline: false });

// datetime-local value for 6 pm, `days` from today.
const defaultFirstDeadline = () => {
  const d = addDays(new Date(), 3);
  d.setHours(18, 0, 0, 0);
  return format(d, "yyyy-MM-dd'T'HH:mm");
};

export const BulkCreatePage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { showToast } = useNotifications();
  const toastRef = useRef(showToast);
  toastRef.current = showToast;

  const [employees, setEmployees] = useState([]);
  const [clients, setClients] = useState([]);
  const [uploadsEnabled, setUploadsEnabled] = useState(false);

  // Shared settings
  const [clientId, setClientId] = useState(searchParams.get('clientId') || '');
  const [type, setType] = useState('video_editing');
  const [urgency, setUrgency] = useState('medium');
  const [assignees, setAssignees] = useState([]);
  const [firstDeadline, setFirstDeadline] = useState(defaultFirstDeadline);
  const [spacingDays, setSpacingDays] = useState(1);

  // Rows and how to fill them
  const [rows, setRows] = useState([]);
  const [method, setMethod] = useState(
    searchParams.get('fileId') || searchParams.get('method') === 'pdf' ? 'pdf'
      : searchParams.get('method') === 'paste' ? 'paste' : 'numbered'
  );
  const [baseTitle, setBaseTitle] = useState('');
  // ?count=N comes from a client's retainer ("brief the remaining N").
  const [count, setCount] = useState(() => {
    const n = Number(searchParams.get('count'));
    return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_ROWS) : 5;
  });
  const [showMore, setShowMore] = useState(false);
  const [load, setLoad] = useState({});
  const [startAt, setStartAt] = useState(1);
  const [pasteText, setPasteText] = useState('');

  // PDF import
  const [pdf, setPdf] = useState(null); // { name, size, file?: File, fileId?: string }
  const [pdfNote, setPdfNote] = useState('');
  const [isReading, setIsReading] = useState(false);
  const [attachPdf, setAttachPdf] = useState(true);
  const fileInputRef = useRef(null);

  const [expandedKey, setExpandedKey] = useState(null);
  const [error, setError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    userService.getUsers({ role: 'employee' }).then((r) => setEmployees(r.users || [])).catch(() => {});
    // Open-task counts, so work goes to whoever has room.
    api.get('/users/team').then((r) => {
      const m = {};
      (r.employees || []).forEach((e) => { m[e.id] = { active: e.taskStats?.active || 0, overdue: e.taskStats?.overdue || 0 }; });
      setLoad(m);
    }).catch(() => {});
    clientService.getClients().then((r) => {
      const list = (r.clients || []).filter((c) => c.status !== 'archived');
      setClients(list);
      // Coming from a client: suggest "<Client> Reel" as the base title.
      const preset = list.find((c) => c.id === searchParams.get('clientId'));
      if (preset) setBaseTitle((t) => t || `${preset.name} Reel`);
    }).catch(() => {});
    fileService.status().then((r) => setUploadsEnabled(!!r.uploads)).catch(() => setUploadsEnabled(false));
  }, []);

  // Coming from a client's file: read that PDF straight away. The ref makes sure it
  // happens once, even when React runs mount effects twice (development mode).
  const importedFileRef = useRef(false);
  useEffect(() => {
    const fileId = searchParams.get('fileId');
    const handedOver = location.state?.pdfFile;
    if (importedFileRef.current) return;
    // A PDF dropped on a client page when file storage is off: read it from memory.
    if (!fileId && handedOver instanceof Blob) {
      importedFileRef.current = true;
      readPdf(handedOver, { name: handedOver.name || 'Client script.pdf', size: handedOver.size, file: handedOver });
      return;
    }
    if (!fileId) return;
    importedFileRef.current = true;
    (async () => {
      setIsReading(true);
      try {
        const blob = await fileService.fetchBlob(`/api/files/${fileId}`);
        const name = searchParams.get('fileName') || 'Client script.pdf';
        await readPdf(blob, { name, size: blob.size, fileId });
      } catch (err) {
        setPdfNote(err.message || 'Could not open that file.');
      } finally {
        setIsReading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fill in assignee and deadline for rows the user hasn't changed by hand.
  const applyDefaults = (list) =>
    list.map((row, i) => {
      const next = { ...row };
      if (!row.touchedAssignee) next.assignedTo = assignees.length ? assignees[i % assignees.length] : '';
      if (!row.touchedDeadline && firstDeadline) {
        next.deadline = format(addDays(new Date(firstDeadline), i * Math.max(0, Number(spacingDays) || 0)), "yyyy-MM-dd'T'HH:mm");
      }
      return next;
    });

  useEffect(() => {
    setRows((current) => applyDefaults(current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignees, firstDeadline, spacingDays]);

  const addRows = (newRows) => {
    setError('');
    setRows((current) => {
      const room = MAX_ROWS - current.length;
      if (newRows.length > room) setError(`Only ${MAX_ROWS} tasks can be created at once; the extra ones were left out.`);
      return applyDefaults([...current, ...newRows.slice(0, Math.max(0, room))]);
    });
  };

  const addNumbered = () => {
    const base = baseTitle.trim();
    const n = Math.min(Math.max(1, Number(count) || 0), MAX_ROWS);
    const start = Math.max(1, Number(startAt) || 1);
    if (!base) { setError('Type a base title first, e.g. "Avanse Reel".'); return; }
    addRows(Array.from({ length: n }, (_, i) => newRow(`${base} #${start + i}`)));
    setStartAt(start + n);
  };

  const addPasted = () => {
    const titles = pasteText.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d{1,3}[.)])\s*/, '').trim()).filter(Boolean);
    if (!titles.length) { setError('Paste at least one line. Each line becomes a task.'); return; }
    addRows(titles.map((t) => newRow(t.slice(0, 200))));
    setPasteText('');
  };

  const readPdf = async (source, meta) => {
    setIsReading(true);
    setPdfNote('');
    setError('');
    try {
      const pages = await extractPdfLines(source);
      const { method: how, scripts } = splitScripts(pages);
      if (!scripts.length) {
        setPdfNote('No text could be read from this PDF. It may be a scan (pictures of pages). Use numbered titles or paste a list instead.');
        return;
      }
      setPdf(meta);
      setPdfNote(`${SPLIT_METHOD_LABELS[how]} Found ${scripts.length} script${scripts.length === 1 ? '' : 's'} in ${pages.length} page${pages.length === 1 ? '' : 's'}.`);
      addRows(scripts.map((s) => newRow(s.title, s.description)));
    } catch (err) {
      setPdfNote(`Could not read this PDF: ${err.message || 'unknown error'}`);
    } finally {
      setIsReading(false);
    }
  };

  const onPickPdf = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && file.type !== 'application/pdf') { setPdfNote('Choose a PDF file.'); return; }
    await readPdf(file, { name: file.name, size: file.size, file });
  };

  // Any change to the rows makes an earlier "row N needs..." message out of date.
  const updateRow = (key, patch) => { setError(''); setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r))); };
  const removeRow = (key) => { setError(''); setRows((list) => applyDefaults(list.filter((r) => r.key !== key))); };

  const toggleAssignee = (id) => {
    setError('');
    setAssignees((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  };

  const employeeName = (id) => employees.find((e) => e.id === id)?.name || '—';

  const summary = useMemo(() => {
    const per = {};
    rows.forEach((r) => { if (r.assignedTo) per[r.assignedTo] = (per[r.assignedTo] || 0) + 1; });
    const dates = rows.map((r) => r.deadline).filter(Boolean).sort();
    return { per, first: dates[0], last: dates[dates.length - 1] };
  }, [rows]);

  const canAttach = pdf && uploadsEnabled && (pdf.fileId || (pdf.file && pdf.file.size <= MAX_UPLOAD_BYTES));

  const handleCreate = async () => {
    setError('');
    const problem = rows.findIndex((r) => !r.title.trim() || !r.assignedTo || !r.deadline);
    if (!rows.length) { setError('Add some tasks first.'); return; }
    if (problem >= 0) { setError(`Row ${problem + 1} needs a title, an assignee and a due date.`); return; }

    setIsCreating(true);
    try {
      let attachFileId;
      if (pdf && attachPdf && canAttach) {
        if (pdf.fileId) {
          attachFileId = pdf.fileId;
        } else {
          const uploaded = await fileService.upload(pdf.file, { clientId: clientId || undefined });
          attachFileId = uploaded.file.id;
          setPdf((p) => ({ ...p, fileId: attachFileId }));
        }
      }
      const res = await taskService.createTasksBulk(
        rows.map((r) => ({
          title: r.title.trim(),
          description: r.description,
          type,
          urgency,
          assignedTo: r.assignedTo,
          deadline: new Date(r.deadline).toISOString(),
          clientId: clientId || null
        })),
        { attachFileId }
      );
      toastRef.current(res.message || 'Tasks created', 'success');
      window.dispatchEvent(new CustomEvent('task-created'));
      navigate(clientId ? `/clients/${clientId}` : '/tasks');
    } catch (err) {
      setError(err.message || 'Could not create the tasks.');
    } finally {
      setIsCreating(false);
    }
  };

  const tabs = [
    { id: 'numbered', label: 'Numbered titles', icon: ListOrdered },
    { id: 'paste', label: 'Paste a list', icon: ClipboardPaste },
    { id: 'pdf', label: 'Import script PDF', icon: FileText }
  ];

  const sortedEmployees = [...employees].sort((a, b) => (load[a.id]?.active || 0) - (load[b.id]?.active || 0));
  const stepTitle = 'font-display text-[16px] font-semibold text-ink';

  return (
    <div className="space-y-5 pb-28">
      <Link to={clientId ? `/clients/${clientId}` : '/tasks'} className="inline-flex items-center gap-1 text-[12px] text-mute hover:text-ink">
        <ArrowLeft className="w-3.5 h-3.5" /> Back
      </Link>
      <PageHeader
        eyebrow="New tasks"
        title="Several tasks at once"
        note={`Type a name and a number, paste a list, or drop in the client's script PDF. Check the list, then create them all (up to ${MAX_ROWS}).`}
      />

      {/* 1. What */}
      <section className="panel overflow-hidden">
        <div className="px-5 pt-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className={stepTitle}><span className="num text-faint mr-2">01</span>What are the tasks?</h2>
          <div className="inline-flex p-0.5 rounded-lg bg-paper-2 border border-line" role="tablist">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                role="tab"
                aria-selected={method === id}
                onClick={() => setMethod(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] rounded-md whitespace-nowrap transition-colors ${method === id ? 'bg-card text-ink shadow-xs font-medium' : 'text-mute hover:text-ink'}`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>
        <div className="p-5">
          {method === 'numbered' && (
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_100px_100px_auto] gap-2 items-end">
              <div>
                <label className={labelClass}>Base title</label>
                <input value={baseTitle} onChange={(e) => setBaseTitle(e.target.value)} placeholder="e.g. Avanse Reel" className={inputClass} aria-label="Base title" />
              </div>
              <div>
                <label className={labelClass}>How many</label>
                <input type="number" min={1} max={MAX_ROWS} value={count} onChange={(e) => setCount(e.target.value)} className={inputClass} aria-label="How many" />
              </div>
              <div>
                <label className={labelClass}>Start at #</label>
                <input type="number" min={1} value={startAt} onChange={(e) => setStartAt(e.target.value)} className={inputClass} aria-label="Start number" />
              </div>
              <button onClick={addNumbered} className="px-3 py-1.5 bg-ink hover:bg-ink-2 text-card text-[12.5px] font-medium rounded-lg h-[34px]">
                Add {Math.min(Math.max(1, Number(count) || 0), MAX_ROWS)} tasks
              </button>
              {baseTitle.trim() && (
                <p className="sm:col-span-4 text-[11px] text-[#6F6758]">
                  Gives: {baseTitle.trim()} #{Math.max(1, Number(startAt) || 1)}, {baseTitle.trim()} #{Math.max(1, Number(startAt) || 1) + 1}, …
                </p>
              )}
            </div>
          )}

          {method === 'paste' && (
            <div className="space-y-2">
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={6}
                placeholder={'One task per line, e.g. copied from Excel, Google Sheets or WhatsApp:\nStudy abroad myths reel\nLoan approval explainer\nStudent testimonial - Priya'}
                className={inputClass}
                aria-label="Paste task titles"
              />
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#6F6758]">{pasteText.split(/\r?\n/).filter((l) => l.trim()).length} lines</span>
                <button onClick={addPasted} className="px-3 py-1.5 bg-ink hover:bg-ink-2 text-card text-[12.5px] font-medium rounded-lg">Add as tasks</button>
              </div>
            </div>
          )}

          {method === 'pdf' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" onChange={onPickPdf} className="hidden" aria-label="Choose script PDF" />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isReading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-ink hover:bg-ink-2 text-card text-[12.5px] font-medium rounded-lg disabled:opacity-60"
                >
                  {isReading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {isReading ? 'Reading PDF…' : 'Choose script PDF'}
                </button>
                {pdf && <span className="text-xs text-[#3D372D]"><FileText className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />{pdf.name} {pdf.size ? `(${formatFileSize(pdf.size)})` : ''}</span>}
              </div>
              <p className="text-[11px] text-[#6F6758]">
                The PDF is read in your browser. Headings like "Reel 1" or "Script 2" (or numbered sections) start a new task; the text under each becomes its brief. Without headings, each page becomes a task.
              </p>
              {pdfNote && <div className="p-2.5 rounded bg-[#F8F4EC] border border-[#E3DCCD] text-[#17140F] text-xs">{pdfNote}</div>}
              {pdf && (
                <label className={`flex items-start gap-2 text-xs ${canAttach ? 'text-[#17140F]' : 'text-[#A29A89]'}`}>
                  <input type="checkbox" checked={attachPdf && !!canAttach} disabled={!canAttach} onChange={(e) => setAttachPdf(e.target.checked)} className="mt-0.5" />
                  <span>
                    <Paperclip className="inline w-3.5 h-3.5 mr-0.5 -mt-0.5" />
                    Attach the original PDF to every task{clientId ? ' and save it to the client’s files' : ''}
                    {!uploadsEnabled && <span className="block text-[11px]">File storage isn't switched on for this server, so only the script text is saved.</span>}
                    {uploadsEnabled && pdf.file && pdf.file.size > MAX_UPLOAD_BYTES && <span className="block text-[11px]">This PDF is over 4 MB, so only the script text is saved.</span>}
                  </span>
                </label>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 2. Who and when */}
      <section className="panel p-5 space-y-4">
        <h2 className={stepTitle}><span className="num text-faint mr-2">02</span>Who does them, and by when?</h2>
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-2">
            <label className={`${labelClass} whitespace-nowrap`}>Assign to</label>
            <span className="text-[11px] text-mute">Pick one person, or several to share the work evenly. Number = open tasks now.</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {sortedEmployees.map((emp) => {
              const on = assignees.includes(emp.id);
              const l = load[emp.id];
              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => toggleAssignee(emp.id)}
                  aria-pressed={on}
                  className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border text-[12px] transition ${on ? 'bg-ink text-card border-ink' : 'bg-card text-ink-3 border-line hover:border-ink/40'}`}
                >
                  <Avatar name={emp.name} src={emp.avatarUrl} size={20} />
                  {emp.name}
                  {l && (
                    <span className={`num text-[10px] px-1 rounded ${on ? 'bg-card/15' : l.overdue ? 'bg-signal-100 text-signal-700' : 'bg-paper-2 text-mute'}`} title={`${l.active} open${l.overdue ? `, ${l.overdue} late` : ''}`}>
                      {l.active}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Client</label>
            <select value={clientId} onChange={(e) => setClientId(e.target.value)} className={inputClass} aria-label="Client">
              <option value="">No client (internal work)</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass}>First due date</label>
            <input type="datetime-local" value={firstDeadline} onChange={(e) => setFirstDeadline(e.target.value)} className={inputClass} aria-label="First due date" />
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            className="inline-flex items-center gap-1 text-[12px] text-mute hover:text-ink"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMore ? 'rotate-180' : ''}`} />
            More options
            <span className="text-faint">· {type.replace('_', ' ')}, {urgency} priority, {spacingDays === 0 ? 'all due the same day' : spacingDays === 7 ? 'one a week' : `one every ${spacingDays} day${spacingDays === 1 ? '' : 's'}`}</span>
          </button>
          {showMore && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 p-3 rounded-lg bg-paper-2/70 border border-dashed border-line-strong">
              <div>
                <label className={labelClass}>Task type</label>
                <select value={type} onChange={(e) => setType(e.target.value)} className={inputClass} aria-label="Task type">
                  <option value="video_editing">Video Editing</option>
                  <option value="graphic_design">Graphic Design</option>
                  <option value="motion_graphics">Motion Graphics</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Priority</label>
                <select value={urgency} onChange={(e) => setUrgency(e.target.value)} className={inputClass} aria-label="Priority">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Spread due dates</label>
                <select value={spacingDays} onChange={(e) => setSpacingDays(Number(e.target.value))} className={inputClass} aria-label="Days between due dates">
                  <option value={0}>Same day for all</option>
                  <option value={1}>One every day</option>
                  <option value={2}>One every 2 days</option>
                  <option value={3}>One every 3 days</option>
                  <option value={7}>One a week</option>
                </select>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. Review */}
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-line">
          <h2 className={stepTitle}><span className="num text-faint mr-2">03</span>Check the list <span className="num text-[12px] text-mute font-normal">({rows.length}/{MAX_ROWS})</span></h2>
          {rows.length > 0 && (
            <button onClick={() => { setRows([]); setError(''); }} className="text-[11px] text-red-600 hover:underline">Clear all</button>
          )}
        </div>
        {rows.length === 0 ? (
          <div className="p-10 text-center"><div className="font-display text-[16px] font-semibold">Nothing in the list yet.</div><p className="text-[12px] text-mute mt-1">Add tasks in step 01 and they'll appear here to check and edit.</p></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F6F3] text-[11px] font-semibold text-[#6F6758] uppercase tracking-wider text-left">
                <tr>
                  <th className="py-2 px-3 w-8">#</th>
                  <th className="py-2 px-3 min-w-[240px]">Title &amp; brief</th>
                  <th className="py-2 px-3 min-w-[160px]">Assignee</th>
                  <th className="py-2 px-3 min-w-[190px]">Due</th>
                  <th className="py-2 px-3 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEE9DE]">
                {rows.map((row, i) => (
                  <tr key={row.key} className="align-top">
                    <td className="py-2 px-3 text-[#A29A89]">{i + 1}</td>
                    <td className="py-2 px-3">
                      <input
                        value={row.title}
                        onChange={(e) => updateRow(row.key, { title: e.target.value })}
                        aria-label={`Title for task ${i + 1}`}
                        className={`${inputClass} ${!row.title.trim() ? 'border-red-300' : ''}`}
                      />
                      {expandedKey === row.key ? (
                        <textarea
                          value={row.description}
                          onChange={(e) => updateRow(row.key, { description: e.target.value })}
                          rows={4}
                          autoFocus
                          onBlur={() => setExpandedKey(null)}
                          aria-label={`Brief for task ${i + 1}`}
                          className={`${inputClass} mt-1`}
                        />
                      ) : (
                        <button onClick={() => setExpandedKey(row.key)} className="mt-1 block w-full text-left text-[11px] text-[#6F6758] hover:text-brand-dark line-clamp-2">
                          {row.description || '+ Add a brief'}
                        </button>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={row.assignedTo}
                        onChange={(e) => updateRow(row.key, { assignedTo: e.target.value, touchedAssignee: true })}
                        aria-label={`Assignee for task ${i + 1}`}
                        className={`${inputClass} ${!row.assignedTo ? 'border-red-300' : ''}`}
                      >
                        <option value="">Choose…</option>
                        {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name}</option>)}
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="datetime-local"
                        value={row.deadline}
                        onChange={(e) => updateRow(row.key, { deadline: e.target.value, touchedDeadline: true })}
                        aria-label={`Due date for task ${i + 1}`}
                        className={inputClass}
                      />
                    </td>
                    <td className="py-2 px-3">
                      <button onClick={() => removeRow(row.key)} aria-label={`Remove task ${i + 1}`} className="p-1 text-[#A29A89] hover:text-red-600">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Sticky footer */}
      <div className="fixed bottom-14 lg:bottom-0 left-0 lg:left-[232px] right-0 bg-card/95 backdrop-blur border-t border-line px-4 lg:px-10 py-3 z-30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 max-w-6xl mx-auto">
          <div className="text-[11px] text-[#6F6758] min-w-0">
            {error ? (
              <span className="text-red-700 inline-flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />{error}</span>
            ) : rows.length ? (
              <span>
                <strong className="text-[#17140F]">{rows.length} task{rows.length === 1 ? '' : 's'}</strong>
                {Object.keys(summary.per).length > 0 && <> · {Object.entries(summary.per).map(([id, n]) => `${employeeName(id)} ${n}`).join(', ')}</>}
                {summary.first && <> · due {format(new Date(summary.first), 'dd MMM')}{summary.last !== summary.first ? ` → ${format(new Date(summary.last), 'dd MMM')}` : ''}</>}
              </span>
            ) : 'Add tasks to get started.'}
          </div>
          <button
            onClick={handleCreate}
            disabled={isCreating || rows.length === 0}
            className="btn-ink !bg-signal-500 hover:!bg-signal-600 !px-5"
          >
            {isCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isCreating ? 'Creating…' : `Create ${rows.length || ''} task${rows.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default BulkCreatePage;
