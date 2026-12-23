import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ListOrdered, ClipboardPaste, FileText, Trash2, Upload, AlertCircle, Loader2, ChevronDown } from 'lucide-react';
import api from '../../services/api';
import { Card, Field } from '../../components/common/kit';
import SlideTabs from '../../components/ui/tabs';
import Avatar from '../../components/common/Avatar';
import { addDays, format } from 'date-fns';
import taskService from '../../services/taskService';
import userService from '../../services/userService';
import clientService from '../../services/clientService';
import fileService, { MAX_UPLOAD_BYTES, formatFileSize } from '../../services/fileService';
import { extractPdfLines, splitScripts, SPLIT_METHOD_LABELS } from '../../utils/pdfScripts';
import { useNotifications } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';

const MAX_ROWS = 50;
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
  const { user } = useAuth();
  const toastRef = useRef(showToast);
  toastRef.current = showToast;

  const [employees, setEmployees] = useState([]);
  const [clients, setClients] = useState([]);
  const [uploadsEnabled, setUploadsEnabled] = useState(false);
  const [maxUpload, setMaxUpload] = useState(MAX_UPLOAD_BYTES);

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
    userService.getAssignable(user).then((r) => setEmployees(r.users || [])).catch(() => {});
    // Open-task counts, so work goes to whoever has room.
    api.get('/users/team').then((r) => {
      const m = {};
      (r.all || []).forEach((e) => { m[e.id] = { active: e.taskStats?.active || 0, overdue: e.taskStats?.overdue || 0 }; });
      setLoad(m);
    }).catch(() => {});
    clientService.getClients().then((r) => {
      const list = (r.clients || []).filter((c) => c.status !== 'archived');
      setClients(list);
      // Coming from a client: suggest "<Client> Reel" as the base title.
      const preset = list.find((c) => c.id === searchParams.get('clientId'));
      if (preset) setBaseTitle((t) => t || `${preset.name} Reel`);
    }).catch(() => {});
    fileService.status().then((r) => { setUploadsEnabled(!!r.uploads); if (r.maxBytes) setMaxUpload(r.maxBytes); }).catch(() => setUploadsEnabled(false));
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
    if (!base) { setError('Give them a name first, like “Kesar reel”.'); return; }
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

  const canAttach = pdf && uploadsEnabled && (pdf.fileId || (pdf.file && pdf.file.size <= maxUpload));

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
    { id: 'numbered', label: 'Numbered', icon: ListOrdered },
    { id: 'paste', label: 'Paste a list', icon: ClipboardPaste },
    { id: 'pdf', label: 'Script PDF', icon: FileText }
  ];
  const sortedEmployees = [...employees].sort((a, b) => !!a.isSelf - !!b.isSelf || (load[a.id]?.active || 0) - (load[b.id]?.active || 0));
  const howMany = Math.min(Math.max(1, Number(count) || 0), MAX_ROWS);
  const from = Math.max(1, Number(startAt) || 1);
  const spread = { 0: 'all due the same day', 1: 'one due every day', 2: 'one every 2 days', 3: 'one every 3 days', 7: 'one a week' }[spacingDays];
  const kind = { video_editing: 'Video editing', graphic_design: 'Graphic design', motion_graphics: 'Motion graphics' }[type];

  return (
    <div className="pb-32 max-w-4xl mx-auto space-y-4">
      <header className="pb-2">
        <Link to={clientId ? `/clients/${clientId}` : '/tasks'} className="inline-flex items-center min-h-8 text-body text-mute hover:text-ink">{clientId ? clients.find((c) => c.id === clientId)?.name || 'Client' : 'Tasks'}</Link>
        <h1 className="page-title">Several tasks at once</h1>
      </header>

      <Card title="What are the tasks?">
        <SlideTabs look="pill" label="How to add them" tabs={tabs} value={method} onChange={setMethod} className="mb-5 max-w-full" />
        {method === 'numbered' && (
          <form onSubmit={(e) => { e.preventDefault(); addNumbered(); }} className="grid grid-cols-2 sm:grid-cols-[1fr_104px_104px_auto] gap-3 sm:gap-4 items-end">
            <Field id="bk-base" label="Name" className="col-span-2 sm:col-span-1"><input id="bk-base" value={baseTitle} onChange={(e) => setBaseTitle(e.target.value)} placeholder="Kesar reel" className="field" /></Field>
            <Field id="bk-count" label="How many"><input id="bk-count" type="number" min={1} max={MAX_ROWS} value={count} onChange={(e) => setCount(e.target.value)} className="field num" /></Field>
            <Field id="bk-start" label="Start at"><input id="bk-start" type="number" min={1} value={startAt} onChange={(e) => setStartAt(e.target.value)} className="field num" /></Field>
            <button type="submit" className="btn-line col-span-2 sm:col-span-1">Add {howMany}</button>
            {baseTitle.trim() && <p className="col-span-2 sm:col-span-4 text-body text-mute">Makes {baseTitle.trim()} #{from}{howMany > 1 && `, ${baseTitle.trim()} #${from + 1}`}{howMany > 2 && ' and so on'}.</p>}
          </form>
        )}
        {method === 'paste' && (
          <div>
            <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={6} placeholder={'One task per line, from Excel, Sheets or WhatsApp\nStudy abroad myths reel\nLoan approval explainer'} className="field" aria-label="Paste task names, one per line" />
            <div className="mt-3 flex items-center justify-between"><span className="num text-body text-mute">{pasteText.split(/\r?\n/).filter((l) => l.trim()).length} lines</span><button type="button" onClick={addPasted} className="btn-line">Add them</button></div>
          </div>
        )}
        {method === 'pdf' && (
          <div className="space-y-3">
            <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" onChange={onPickPdf} className="hidden" aria-label="Choose script PDF" />
            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isReading} className="w-full rounded-2xl border-2 border-dashed border-line-strong hover:border-purple px-6 py-8 text-center transition-colors disabled:opacity-60">
              {isReading ? <Loader2 className="w-6 h-6 mx-auto animate-spin text-purple-deep" /> : <Upload className="w-6 h-6 mx-auto text-purple-deep" aria-hidden="true" />}
              <span className="mt-2 block text-read font-semibold">{isReading ? 'Reading the PDF…' : pdf ? `${pdf.name}${pdf.size ? `, ${formatFileSize(pdf.size)}` : ''}` : 'Choose their script PDF'}</span>
              <span className="mt-0.5 block text-body text-mute max-w-[56ch] mx-auto">{pdf ? 'Choose another one' : 'Each heading like “Reel 1” or “Script 2” starts a task, with the text under it as the brief. With no headings, each page is a task.'}</span>
            </button>
            {pdfNote && <p role="status" className="rounded-xl bg-purple-soft px-4 py-3 text-body">{pdfNote}</p>}
            {pdf && (
              <label className={`flex items-start gap-3 text-body ${canAttach ? '' : 'text-mute'}`}>
                <input type="checkbox" checked={attachPdf && !!canAttach} disabled={!canAttach} onChange={(e) => setAttachPdf(e.target.checked)} className="mt-0.5 w-[18px] h-[18px] accent-purple" />
                <span>Attach the PDF to every task{clientId ? ' and keep it in the client’s files' : ''}
                  {!uploadsEnabled && <span className="block text-small">File storage is off on this server, so only the text is saved.</span>}
                  {uploadsEnabled && pdf.file && pdf.file.size > maxUpload && <span className="block text-small">This PDF is over {formatFileSize(maxUpload)}, so only the text is saved.</span>}
                </span>
              </label>
            )}
          </div>
        )}
      </Card>

      <Card title="Who and when?">
        <fieldset>
          <legend className="text-body text-mute mb-2.5">Pick one person, or several to share the work evenly.</legend>
          <div className="flex flex-wrap gap-2">
            {sortedEmployees.map((emp) => {
              const on = assignees.includes(emp.id);
              const l = load[emp.id];
              return (
                <button key={emp.id} type="button" onClick={() => toggleAssignee(emp.id)} aria-pressed={on}
                  className={`inline-flex items-center gap-2 h-10 pointer-coarse:h-11 pl-1.5 pr-3.5 rounded-full border text-body transition-colors ${on ? 'bg-purple border-purple text-white' : 'border-line-strong hover:border-purple-bright'}`}>
                  <Avatar name={emp.name} src={emp.avatarUrl} size={28} /><span className="font-semibold">{emp.name}</span>
                  {l && <span className={`num text-small ${on ? 'text-white/80' : 'text-mute'}`}>{l.active ? `${l.active} open` : 'free'}</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="mt-5 grid sm:grid-cols-2 gap-4">
          <Field id="bk-client" label="Client"><select id="bk-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className="field"><option value="">No client, internal work</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field id="bk-due" label="First one is due"><input id="bk-due" type="datetime-local" value={firstDeadline} onChange={(e) => setFirstDeadline(e.target.value)} className="field" /></Field>
        </div>
        <button type="button" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore} className="mt-3 -ml-2 px-2 min-h-10 rounded-lg inline-flex items-center gap-2 text-body text-left hover:bg-mist">
          <ChevronDown className={`w-4 h-4 text-mute transition-transform ${showMore ? '' : '-rotate-90'}`} aria-hidden="true" /><span><span className="font-semibold">More options</span> <span className="text-mute">{kind}, {urgency === 'high' ? 'urgent' : 'normal priority'}, {spread}</span></span>
        </button>
        {showMore && (
          <div className="mt-3 grid sm:grid-cols-3 gap-4">
            <Field id="bk-type" label="Kind of work"><select id="bk-type" value={type} onChange={(e) => setType(e.target.value)} className="field"><option value="video_editing">Video editing</option><option value="graphic_design">Graphic design</option><option value="motion_graphics">Motion graphics</option></select></Field>
            <Field id="bk-urgency" label="Priority"><select id="bk-urgency" value={urgency} onChange={(e) => setUrgency(e.target.value)} className="field"><option value="medium">Normal</option><option value="high">Urgent</option></select></Field>
            <Field id="bk-spread" label="Due dates"><select id="bk-spread" value={spacingDays} onChange={(e) => setSpacingDays(Number(e.target.value))} className="field"><option value={0}>Same day for all</option><option value={1}>One every day</option><option value={2}>One every 2 days</option><option value={3}>One every 3 days</option><option value={7}>One a week</option></select></Field>
          </div>
        )}
      </Card>

      <Card title={rows.length ? `Check the ${rows.length === 1 ? 'task' : `${rows.length} tasks`}` : 'Check the list'} action={rows.length > 0 && <button type="button" onClick={() => { setRows([]); setError(''); }} className="btn-quiet btn-sm">Clear</button>}>
        {!rows.length ? <p className="text-body text-mute">Tasks you add show up here, so you can fix names, briefs, people and dates before making them.</p> : (
          <ol className="divide-y divide-line -my-4">
            {rows.map((row, i) => (
              <li key={row.key} className="py-4 flex gap-3">
                <span className="num w-6 pt-2.5 text-body text-mute">{i + 1}</span>
                <div className="flex-1 min-w-0 grid gap-2 md:grid-cols-[1fr_170px_200px]">
                  <input value={row.title} onChange={(e) => updateRow(row.key, { title: e.target.value })} aria-label={`Name of task ${i + 1}`} aria-invalid={!row.title.trim()} className={`field font-semibold ${!row.title.trim() ? '!border-bad' : ''}`} />
                  <select value={row.assignedTo} onChange={(e) => updateRow(row.key, { assignedTo: e.target.value, touchedAssignee: true })} aria-label={`Who does task ${i + 1}`} className="field"><option value="">Who?</option>{employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name}</option>)}</select>
                  <input type="datetime-local" value={row.deadline} onChange={(e) => updateRow(row.key, { deadline: e.target.value, touchedDeadline: true })} aria-label={`When task ${i + 1} is due`} className="field" />
                  {expandedKey === row.key
                    ? <textarea value={row.description} onChange={(e) => updateRow(row.key, { description: e.target.value })} rows={4} autoFocus onBlur={() => setExpandedKey(null)} aria-label={`Brief for task ${i + 1}`} className="field md:col-span-3" />
                    : <button type="button" onClick={() => setExpandedKey(row.key)} className="md:col-span-3 text-left text-body text-mute hover:text-ink line-clamp-2 px-3 py-1">{row.description || 'Add a brief'}</button>}
                </div>
                <button type="button" onClick={() => removeRow(row.key)} aria-label={`Remove task ${i + 1}`} className="btn-icon"><Trash2 className="w-4 h-4" /></button>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <div className="fixed bottom-[calc(60px+env(safe-area-inset-bottom))] lg:bottom-0 left-0 lg:left-[216px] right-0 bg-ink-2/95 backdrop-blur-sm border-t border-line px-4 lg:px-10 py-3 z-30">
        <div className="flex items-center justify-between gap-4 max-w-4xl mx-auto">
          <div className="min-w-0 text-body text-mute" role={error ? 'alert' : undefined}>
            {error ? <span className="text-bad inline-flex items-start gap-2"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />{error}</span>
              : rows.length ? <span className="line-clamp-2"><strong className="text-ink">{rows.length} task{rows.length === 1 ? '' : 's'}</strong>{Object.keys(summary.per).length > 0 && `, ${Object.entries(summary.per).map(([id, n]) => `${n} for ${employeeName(id).split(' ')[0]}`).join(', ')}`}{summary.first && `, due ${format(new Date(summary.first), 'd MMM')}${summary.last !== summary.first ? ` to ${format(new Date(summary.last), 'd MMM')}` : ''}`}</span>
                : `Up to ${MAX_ROWS} at a time.`}
          </div>
          <button type="button" onClick={handleCreate} disabled={isCreating || rows.length === 0} className="btn-ink shrink-0">{isCreating && <Loader2 className="w-4 h-4 animate-spin" />}{isCreating ? 'Making them…' : `Create ${rows.length || ''} task${rows.length === 1 ? '' : 's'}`}</button>
        </div>
      </div>
    </div>
  );
};

export default BulkCreatePage;
