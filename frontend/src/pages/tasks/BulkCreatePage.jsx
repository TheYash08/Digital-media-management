import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ListOrdered, ClipboardPaste, FileText, Trash2, Upload, AlertCircle, Users, CalendarRange, Paperclip, Loader2 } from 'lucide-react';
import { addDays, format } from 'date-fns';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import clientService from '../../services/clientService';
import fileService, { MAX_UPLOAD_BYTES, formatFileSize } from '../../services/fileService';
import { extractPdfLines, splitScripts, SPLIT_METHOD_LABELS } from '../../utils/pdfScripts';
import { useNotifications } from '../../context/NotificationContext';

const MAX_ROWS = 50;
const inputClass = 'w-full text-xs px-2.5 py-1.5 rounded border border-[#E5E7EB] focus:outline-none focus:border-brand-dark bg-white text-[#111111]';
const labelClass = 'block text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider mb-1';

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
  const [method, setMethod] = useState(searchParams.get('fileId') ? 'pdf' : 'numbered');
  const [baseTitle, setBaseTitle] = useState('');
  const [count, setCount] = useState(5);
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
    clientService.getClients().then((r) => setClients((r.clients || []).filter((c) => c.status !== 'archived'))).catch(() => {});
    fileService.status().then((r) => setUploadsEnabled(!!r.uploads)).catch(() => setUploadsEnabled(false));
  }, []);

  // Coming from a client's file: read that PDF straight away. The ref makes sure it
  // happens once, even when React runs mount effects twice (development mode).
  const importedFileRef = useRef(false);
  useEffect(() => {
    const fileId = searchParams.get('fileId');
    if (!fileId || importedFileRef.current) return;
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

  return (
    <div className="space-y-4 pb-24">
      <Link to={clientId ? `/clients/${clientId}` : '/tasks'} className="inline-flex items-center gap-1 text-xs text-[#6B7280] hover:text-brand-dark">
        <ArrowLeft className="w-3.5 h-3.5" /> Back
      </Link>
      <div className="border-b border-[#E5E7EB] pb-4">
        <h1 className="text-xl font-bold text-[#111111]">Bulk Create Tasks</h1>
        <p className="text-xs text-[#6B7280] mt-0.5">Set things once, add many tasks, check them, then create them all in one go (up to {MAX_ROWS}).</p>
      </div>

      {/* 1. Shared settings */}
      <section className="bg-white rounded-md border border-[#E5E7EB] p-4 space-y-4">
        <h2 className="text-xs font-semibold text-[#111111]">1. Settings for every task</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>Client</label>
            <select value={clientId} onChange={(e) => setClientId(e.target.value)} className={inputClass} aria-label="Client">
              <option value="">No client (internal work)</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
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
        </div>

        <div>
          <label className={labelClass}><Users className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />Assign to</label>
          <p className="text-[11px] text-[#6B7280] mb-2">Pick one person for all tasks, or several to share them out evenly.</p>
          <div className="flex flex-wrap gap-1.5">
            {employees.map((emp) => {
              const on = assignees.includes(emp.id);
              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => toggleAssignee(emp.id)}
                  aria-pressed={on}
                  className={`px-2.5 py-1 rounded-full border text-xs transition ${on ? 'bg-brand-dark text-white border-brand-dark' : 'bg-white text-[#374151] border-[#E5E7EB] hover:border-brand-dark'}`}
                >
                  {emp.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}><CalendarRange className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />First due date</label>
            <input type="datetime-local" value={firstDeadline} onChange={(e) => setFirstDeadline(e.target.value)} className={inputClass} aria-label="First due date" />
          </div>
          <div>
            <label className={labelClass}>Then one every</label>
            <select value={spacingDays} onChange={(e) => setSpacingDays(Number(e.target.value))} className={inputClass} aria-label="Days between due dates">
              <option value={0}>Same day for all</option>
              <option value={1}>1 day</option>
              <option value={2}>2 days</option>
              <option value={3}>3 days</option>
              <option value={7}>Week</option>
            </select>
          </div>
        </div>
      </section>

      {/* 2. Add tasks */}
      <section className="bg-white rounded-md border border-[#E5E7EB] overflow-hidden">
        <div className="flex gap-1 px-4 pt-3 border-b border-[#E5E7EB] overflow-x-auto">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setMethod(id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium border-b-2 -mb-px whitespace-nowrap ${method === id ? 'border-brand-dark text-brand-dark' : 'border-transparent text-[#6B7280] hover:text-[#111111]'}`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
        <div className="p-4">
          <h2 className="text-xs font-semibold text-[#111111] mb-3">2. Add tasks</h2>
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
              <button onClick={addNumbered} className="px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded h-[30px]">
                Add {Math.min(Math.max(1, Number(count) || 0), MAX_ROWS)} tasks
              </button>
              {baseTitle.trim() && (
                <p className="sm:col-span-4 text-[11px] text-[#6B7280]">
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
                <span className="text-[11px] text-[#6B7280]">{pasteText.split(/\r?\n/).filter((l) => l.trim()).length} lines</span>
                <button onClick={addPasted} className="px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded">Add as tasks</button>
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded disabled:opacity-60"
                >
                  {isReading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {isReading ? 'Reading PDF…' : 'Choose script PDF'}
                </button>
                {pdf && <span className="text-xs text-[#374151]"><FileText className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />{pdf.name} {pdf.size ? `(${formatFileSize(pdf.size)})` : ''}</span>}
              </div>
              <p className="text-[11px] text-[#6B7280]">
                The PDF is read in your browser. Headings like "Reel 1" or "Script 2" (or numbered sections) start a new task; the text under each becomes its brief. Without headings, each page becomes a task.
              </p>
              {pdfNote && <div className="p-2.5 rounded bg-[#F5F3FF] border border-[#DDD6FE] text-[#4C1D95] text-xs">{pdfNote}</div>}
              {pdf && (
                <label className={`flex items-start gap-2 text-xs ${canAttach ? 'text-[#111111]' : 'text-[#9CA3AF]'}`}>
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

      {/* 3. Review */}
      <section className="bg-white rounded-md border border-[#E5E7EB] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#E5E7EB]">
          <h2 className="text-xs font-semibold text-[#111111]">3. Check the tasks ({rows.length}/{MAX_ROWS})</h2>
          {rows.length > 0 && (
            <button onClick={() => { setRows([]); setError(''); }} className="text-[11px] text-red-600 hover:underline">Clear all</button>
          )}
        </div>
        {rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#9CA3AF]">No tasks yet. Add some above.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F7F7F8] text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider text-left">
                <tr>
                  <th className="py-2 px-3 w-8">#</th>
                  <th className="py-2 px-3 min-w-[240px]">Title &amp; brief</th>
                  <th className="py-2 px-3 min-w-[160px]">Assignee</th>
                  <th className="py-2 px-3 min-w-[190px]">Due</th>
                  <th className="py-2 px-3 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {rows.map((row, i) => (
                  <tr key={row.key} className="align-top">
                    <td className="py-2 px-3 text-[#9CA3AF]">{i + 1}</td>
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
                        <button onClick={() => setExpandedKey(row.key)} className="mt-1 block w-full text-left text-[11px] text-[#6B7280] hover:text-brand-dark line-clamp-2">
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
                      <button onClick={() => removeRow(row.key)} aria-label={`Remove task ${i + 1}`} className="p-1 text-[#9CA3AF] hover:text-red-600">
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
      <div className="fixed bottom-14 lg:bottom-0 left-0 lg:left-[230px] right-0 bg-white border-t border-[#E5E7EB] px-4 py-3 z-30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 max-w-6xl mx-auto">
          <div className="text-[11px] text-[#6B7280] min-w-0">
            {error ? (
              <span className="text-red-700 inline-flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />{error}</span>
            ) : rows.length ? (
              <span>
                <strong className="text-[#111111]">{rows.length} task{rows.length === 1 ? '' : 's'}</strong>
                {Object.keys(summary.per).length > 0 && <> · {Object.entries(summary.per).map(([id, n]) => `${employeeName(id)} ${n}`).join(', ')}</>}
                {summary.first && <> · due {format(new Date(summary.first), 'dd MMM')}{summary.last !== summary.first ? ` → ${format(new Date(summary.last), 'dd MMM')}` : ''}</>}
              </span>
            ) : 'Add tasks to get started.'}
          </div>
          <button
            onClick={handleCreate}
            disabled={isCreating || rows.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-brand-dark hover:bg-brand-darker text-white text-xs font-semibold rounded disabled:opacity-50"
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
