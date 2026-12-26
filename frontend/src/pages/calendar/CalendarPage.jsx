import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { formatDistanceToNowStrict } from 'date-fns';
import { Check, CircleCheckBig, Copy, ExternalLink, FileSpreadsheet, Link2, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { Field, Problem } from '../../components/common/kit';
import { Dialog, confirmDialog } from '../../components/ui/dialog';
import { DropZone, MonthGrid, MonthSwitch, draggable } from '../../components/calendar/MonthGrid';
import { ClientAnswer, PLATFORMS, POST_STATUSES, PlatformIcon, PostStatus, daysOf, isMonth } from '../../components/calendar/calendarUtils';
import { monthKey } from '../../services/peopleService';
import { calendarService, calendarUrl } from '../../services/calendarService';
import clientService from '../../services/clientService';
import userService from '../../services/userService';
import { safeHref } from '../../components/clients/clientUtils';
import { getStatusConfig } from '../../utils/formatters';
import { dueAt } from '../../utils/sheet';

const Card = ({ post, showClient, onOpen }) => (
  <button type="button" onClick={() => onOpen(post)} {...draggable(post.id)}
    className="block w-full text-left rounded-lg border border-line bg-ink-2 px-2.5 py-2 cursor-grab active:cursor-grabbing hover:border-purple transition-colors">
    <span className="flex items-start gap-1.5 text-small font-semibold text-ink"><span className="mt-0.5 text-mute"><PlatformIcon platform={post.platform} className="w-3.5 h-3.5" /></span><span className="line-clamp-2 break-words min-w-0">{post.title}</span></span>
    <span className="mt-1 flex flex-wrap items-center gap-x-2.5 text-tiny">
      {showClient && <span className="w-full truncate text-mute">{post.clientName}</span>}
      <PostStatus status={post.status} />{post.status !== 'posted' && <ClientAnswer decision={post.decision} short />}
    </span>
  </button>
);

export const CalendarPage = () => {
  const { user, isOwner } = useAuth();
  const { showToast } = useNotifications();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const month = isMonth(params.get('month')) ? params.get('month') : monthKey();
  const clientId = params.get('clientId') || '';
  const set = (change) => setParams((cur) => { const next = new URLSearchParams(cur); Object.entries(change).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k))); return next; }, { replace: true });

  const [data, setData] = useState({ posts: [], undated: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clients, setClients] = useState([]);
  const [people, setPeople] = useState([]);
  const [open, setOpen] = useState(null); // a post, or { publishOn } for a new one
  const [sharing, setSharing] = useState(false);
  const asked = useRef(0);

  const load = useCallback(async () => {
    asked.current += 1;
    const mine = asked.current;
    const days = daysOf(month);
    try {
      const res = await calendarService.posts({ from: days[0], to: days[days.length - 1], clientId });
      if (mine !== asked.current) return;
      setData({ posts: res.posts, undated: res.undated });
      setError('');
    } catch (err) { if (mine === asked.current) setError(err.message); } finally { if (mine === asked.current) setLoading(false); }
  }, [month, clientId]);
  useEffect(() => { load(); }, [load]);
  // A client may have answered while you were elsewhere.
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [load]);
  useEffect(() => {
    clientService.getClients().then((r) => setClients((r.clients || []).filter((c) => c.status !== 'archived'))).catch(() => {});
    userService.getAssignable(user).then((r) => setPeople(r.users || [])).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => [...data.posts, ...data.undated], [data]);
  const put = (post) => setData((cur) => {
    const rest = { posts: cur.posts.filter((p) => p.id !== post.id), undated: cur.undated.filter((p) => p.id !== post.id) };
    return post.publishOn ? { ...rest, posts: [...rest.posts, post] } : { ...rest, undated: [post, ...rest.undated] };
  });
  const move = async (id, day) => {
    const post = all.find((p) => p.id === id);
    if (!post || post.publishOn === day) return;
    put({ ...post, publishOn: day });
    try { put((await calendarService.update(id, { publishOn: day })).post); } catch (err) { showToast(`Not moved: ${err.message}`, 'error'); load(); }
  };
  const card = (p) => <Card key={p.id} post={p} showClient={!clientId} onOpen={setOpen} />;
  const client = clients.find((c) => c.id === clientId);
  const importUrl = `/calendar/import${clientId ? `?clientId=${clientId}` : ''}`;

  return (
    <div className="max-w-[1500px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <MonthSwitch month={month} onChange={(m) => set({ month: m === monthKey() ? '' : m })} />
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <select value={clientId} onChange={(e) => set({ clientId: e.target.value })} aria-label="Whose calendar" className="field !h-9 !w-auto max-w-[220px] !rounded-full max-sm:flex-1">
            <option value="">All clients</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {clientId && <button type="button" onClick={() => setSharing(true)} className="btn-line btn-sm !h-9"><Link2 className="w-4 h-4" /> Share</button>}
          <button type="button" onClick={() => navigate(importUrl)} className="btn-line btn-sm !h-9" title="Bring in a calendar from Google Sheets, Notion or a CSV file"><FileSpreadsheet className="w-4 h-4" /> Import</button>
          <button type="button" onClick={() => setOpen({ publishOn: '' })} disabled={!clients.length} className="btn-ink btn-sm !h-9"><Plus className="w-4 h-4" /> New post</button>
        </div>
      </div>
      {error && <div className="mt-4"><Problem message={error} onRetry={load} /></div>}
      {!loading && !clients.length && !error && (
        <p className="mt-4 rounded-xl bg-mist px-4 py-3 text-body">Every post belongs to a client. {isOwner ? <Link to="/clients" className="font-semibold text-purple-deep underline underline-offset-4">Add your first client</Link> : 'Ask the owner to add one.'}</p>
      )}

      <DropZone as="section" aria-label="Posts without a date" onDrop={(id) => move(id, null)} className={cn('mt-4 rounded-xl', data.undated.length > 0 && 'border border-dashed border-line-strong p-3')}>
        {data.undated.length > 0 && (
          <>
            <h2 className="text-small text-mute mb-2">{data.undated.length} without a date.<span className="max-md:hidden"> Drag {data.undated.length === 1 ? 'it' : 'one'} onto a day.</span></h2>
            <div className="flex gap-2 overflow-x-auto pb-1">{data.undated.map((p) => <div key={p.id} className="w-56 shrink-0">{card(p)}</div>)}</div>
          </>
        )}
      </DropZone>

      <div className={cn('mt-4 transition-opacity', loading && 'opacity-50')} aria-busy={loading}>
        <MonthGrid month={month} posts={data.posts} card={card} onMove={move} onAdd={clients.length ? (d) => setOpen({ publishOn: d }) : null}
          empty={!loading && <p className="text-body text-mute">Nothing planned this month{client ? ` for ${client.name}` : ''}.</p>} />
      </div>

      {open && <PostDialog key={open.id || 'new'} post={open} clients={clients} people={people} defaultClient={clientId || (clients.length === 1 ? clients[0].id : '')} onClose={() => setOpen(null)} onSaved={put} onGone={load} />}
      {sharing && client && <ShareDialog client={client} onClose={() => setSharing(false)} />}
    </div>
  );
};

const PostDialog = ({ post: first, clients, people, defaultClient, onClose, onSaved, onGone }) => {
  const { showToast } = useNotifications();
  const [post, setPost] = useState(first);
  const isNew = !post.id;
  const [form, setForm] = useState({ clientId: post.clientId || defaultClient, title: post.title || '', caption: post.caption || '', platform: post.platform || 'instagram', status: post.status || 'idea', publishOn: post.publishOn || '', liveUrl: post.liveUrl || '' });
  const [who, setWho] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const wordsChanged = !isNew && post.decision && ['title', 'caption', 'platform'].some((k) => form[k].trim() !== (post[k] || ''));

  const save = async () => {
    const body = { ...form, publishOn: form.publishOn || null };
    const res = await (isNew ? calendarService.add(body) : calendarService.update(post.id, (({ clientId, ...rest }) => rest)(body)));
    onSaved(res.post);
    setPost(res.post);
    return res.post;
  };
  const run = async (what, work) => {
    setBusy(what);
    setError('');
    try { await work(); } catch (err) { setError(err.message); setBusy(''); }
  };
  const submit = (e) => { e.preventDefault(); run('save', async () => { await save(); showToast(isNew ? 'Post added' : 'Post saved', 'success'); onClose(); }); };
  // Unsaved words go along, so the brief is what you see here.
  const makeTask = () => run('task', async () => {
    const saved = await save();
    const day = saved.publishOn && new Date(`${saved.publishOn}T00:00`);
    if (day) day.setDate(day.getDate() - 1); // ready the evening before
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const due = day && day > now ? day : new Date(now.getTime() + 864e5);
    const res = await calendarService.makeTask(saved.id, { assignedTo: who || people[0]?.id, deadline: dueAt(`${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(due.getDate())}`) });
    onSaved(res.post);
    setPost(res.post);
    setForm((f) => ({ ...f, status: res.post.status }));
    setBusy('');
    showToast('Task created', 'success');
  });
  const remove = async () => {
    if (!(await confirmDialog({ title: `Delete “${post.title}”?`, body: `It goes from the calendar for good.${post.taskId ? ' Its task stays.' : ''}`, action: 'Delete post', danger: true }))) return;
    run('delete', async () => { await calendarService.remove(post.id); onGone(); onClose(); });
  };
  const live = safeHref(post.liveUrl);

  return (
    <Dialog title={isNew ? 'New post' : post.clientName} onClose={onClose} width="max-w-xl">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
        {post.decision && (
          <div className="rounded-xl border border-line px-4 py-3 text-body">
            <ClientAnswer decision={post.decision} /> <span className="text-mute">{post.decisionBy}, {formatDistanceToNowStrict(new Date(post.decidedAt), { addSuffix: true })}</span>
            {post.decisionNote && <p className="mt-1 whitespace-pre-wrap break-words">{post.decisionNote}</p>}
          </div>
        )}
        <Field id="cp-title" label="Hook or name"><input id="cp-title" data-autofocus={isNew ? '' : undefined} required maxLength={200} value={form.title} onChange={set('title')} placeholder="3 mistakes everyone makes with cold brew" className="field" /></Field>
        <div className="grid grid-cols-2 gap-4">
          {isNew && <Field id="cp-client" label="Client" className="col-span-2"><select id="cp-client" required value={form.clientId} onChange={set('clientId')} className="field"><option value="">Choose…</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
          <Field id="cp-platform" label="Platform"><select id="cp-platform" value={form.platform} onChange={set('platform')} className="field">{Object.entries(PLATFORMS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field id="cp-date" label="Goes out on"><input id="cp-date" type="date" min="2000-01-01" max="2100-12-31" value={form.publishOn} onChange={set('publishOn')} className="field" /></Field>
          <Field id="cp-status" label="Status"><select id="cp-status" value={form.status} onChange={set('status')} className="field">{Object.entries(POST_STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field id="cp-live" label="Live link" optional><input id="cp-live" value={form.liveUrl} onChange={set('liveUrl')} inputMode="url" maxLength={2000} placeholder="Once it’s posted" className="field" /></Field>
        </div>
        <Field id="cp-caption" label="Caption" optional hint={wordsChanged ? 'Saving new words clears the client’s answer, so they can look again.' : undefined}><textarea id="cp-caption" rows={5} maxLength={5000} value={form.caption} onChange={set('caption')} className="field" /></Field>
        {live && <a href={live} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-body font-semibold text-purple-deep underline underline-offset-4"><ExternalLink className="w-4 h-4" aria-hidden="true" /> See it live</a>}

        {!isNew && (
          <div className="rounded-xl border border-line px-4 py-3 flex flex-wrap items-center gap-2 text-body">
            {post.taskId ? (
              <><CircleCheckBig className="w-4 h-4 text-purple-deep" aria-hidden="true" /><span className="flex-1">Task: {getStatusConfig(post.taskStatus).label.toLowerCase()}</span><Link to={`/tasks?taskId=${post.taskId}`} className="btn-line btn-sm">Open task</Link></>
            ) : (
              <><label htmlFor="cp-who" className="flex-1 min-w-[140px]">Make it a task for</label>
                <select id="cp-who" value={who || people[0]?.id || ''} onChange={(e) => setWho(e.target.value)} className="field !w-auto max-w-[180px] !h-9">{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <button type="button" onClick={makeTask} disabled={!!busy || !people.length} className="btn-line btn-sm !h-9">{busy === 'task' ? 'Making…' : 'Make task'}</button></>
            )}
          </div>
        )}
        <div className="pt-1 flex items-center justify-between gap-2">
          {isNew ? <span /> : <button type="button" onClick={remove} disabled={!!busy} className="btn-quiet !px-3 -ml-3 text-bad"><Trash2 className="w-4 h-4" /> Delete</button>}
          <span className="flex gap-2"><button type="button" onClick={onClose} className="btn-line">Cancel</button><button type="submit" disabled={!!busy} className="btn-ink">{busy === 'save' ? 'Saving…' : isNew ? 'Add post' : 'Save'}</button></span>
        </div>
      </form>
    </Dialog>
  );
};

const ShareDialog = ({ client, onClose }) => {
  const [link, setLink] = useState(undefined);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { calendarService.link(client.id).then((r) => setLink(r.link)).catch((err) => { setError(err.message); setLink(null); }); }, [client.id]);
  const copy = async (l) => {
    try { await navigator.clipboard.writeText(calendarUrl(l.token)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError('Copy it by hand: select the address above.'); }
  };
  const run = async (work) => { setBusy(true); setError(''); try { await work(); } catch (err) { setError(err.message); } setBusy(false); };
  const make = () => run(async () => { const res = await calendarService.makeLink(client.id); setLink(res.link); copy(res.link); });
  const close = async () => {
    if (!(await confirmDialog({ title: 'Turn this link off?', body: 'Whoever has it can’t open the calendar any more. Their answers stay.', action: 'Turn off', danger: true }))) return;
    run(async () => { await calendarService.closeLink(client.id); setLink(null); });
  };
  return (
    <Dialog title={`Share with ${client.name}`} onClose={onClose}>
      <p className="-mt-1 mb-5 text-body text-mute">They see their own calendar and can approve posts or ask for changes, without an account. Ideas and posts without a date stay hidden.</p>
      {error && <p role="alert" className="mb-4 rounded-xl bg-bad-soft px-4 py-3 text-body">{error}</p>}
      {link === undefined ? <div className="h-16 rounded-xl bg-mist animate-pulse" /> : link ? (
        <div className="rounded-xl border border-line-strong p-3 pl-4">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1"><span className="block truncate text-body font-semibold select-all">{calendarUrl(link.token).replace(/^https?:\/\//, '')}</span>
              <span className="text-small text-mute">{link.lastOpenedAt ? `Opened ${formatDistanceToNowStrict(new Date(link.lastOpenedAt), { addSuffix: true })}` : 'Not opened yet'}</span></span>
            <button type="button" onClick={() => copy(link)} className="btn-ink btn-sm">{copied ? <><Check className="w-4 h-4" /> Copied</> : <><Copy className="w-4 h-4" /> Copy</>}</button>
          </div>
          <button type="button" onClick={close} disabled={busy} className="mt-2 text-small font-semibold text-bad min-h-8">Turn off this link</button>
        </div>
      ) : <button type="button" onClick={make} disabled={busy} className="btn-ink w-full"><Link2 className="w-4 h-4" /> {busy ? 'Making the link…' : 'Make a link and copy it'}</button>}
    </Dialog>
  );
};

export default CalendarPage;
