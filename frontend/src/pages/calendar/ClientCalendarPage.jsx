import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import BrandMark from '../../components/common/BrandMark';
import { Dialog } from '../../components/ui/dialog';
import { Field, Problem } from '../../components/common/kit';
import { MonthGrid, MonthSwitch } from '../../components/calendar/MonthGrid';
import { ClientAnswer, PLATFORMS, PlatformIcon, PostStatus, daysOf, isMonth, longDay } from '../../components/calendar/calendarUtils';
import { monthKey, monthLabel } from '../../services/peopleService';
import { clientCalendar } from '../../services/calendarService';
import { safeHref } from '../../components/clients/clientUtils';
import { useTheme } from '../../utils/theme';

const NAME_KEY = 'velnox_review_name'; // the same name as on video reviews
const readName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
const keepName = (n) => { try { localStorage.setItem(NAME_KEY, n); } catch { /* private window */ } };
const waiting = (p) => !p.decision && p.status !== 'posted';

// What a client sees when they open a calendar link: their month, and a way to
// say yes or ask for something else. No account.
export const ClientCalendarPage = () => {
  const { token } = useParams();
  const { scope, night } = useTheme();
  const [params, setParams] = useSearchParams();
  const month = isMonth(params.get('month')) ? params.get('month') : monthKey();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [openId, setOpenId] = useState('');

  const load = useCallback(async () => {
    const days = daysOf(month);
    try { setData({ ...(await clientCalendar.month(token, { from: days[0], to: days[days.length - 1] })), month }); setError(null); } catch (err) { setError(err); }
  }, [token, month]);
  useEffect(() => { load(); }, [load]);

  const shell = (children) => (
    <div className={`${scope} min-h-screen`}>
      <header className="h-14 px-4 sm:px-8 flex items-center gap-2.5 border-b border-line"><BrandMark size={24} tone={night ? 'light' : 'dark'} /><span className="font-semibold text-section tracking-[-0.03em]">{data?.agency || 'Velnox'}</span></header>
      <main className="max-w-[1300px] mx-auto px-4 sm:px-8 py-6 sm:py-8">{children}</main>
    </div>
  );
  if (error?.status === 404) return shell(<div className="py-16 text-center"><h1 className="page-title">This link doesn’t work any more</h1><p className="mt-2 text-read text-mute">{error.message}</p></div>);
  if (!data) return shell(error ? <Problem message={error.message} onRetry={load} /> : <div className="h-96 rounded-2xl bg-mist animate-pulse" role="status" aria-label="Loading" />);

  const inMonth = data.posts.filter((p) => p.publishOn.startsWith(month));
  const left = inMonth.filter(waiting);
  const open = data.posts.find((p) => p.id === openId);
  const answered = (post) => {
    const posts = data.posts.map((p) => (p.id === post.id ? post : p));
    setData({ ...data, posts });
    // On to the next one that waits for them.
    const next = posts.filter((p) => p.publishOn.startsWith(month)).filter(waiting)[0];
    setOpenId(next ? next.id : '');
  };
  return shell(
    <>
      <p className="text-read text-mute">{data.clientName}, content calendar</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthSwitch month={month} onChange={(m) => setParams(m === monthKey() ? {} : { month: m }, { replace: true })} />
        {left.length > 0 && <button type="button" onClick={() => setOpenId(left[0].id)} className="btn-ink">{left.length === 1 ? '1 post waits for you' : `${left.length} posts wait for you`}</button>}
      </div>
      {error && <div className="mt-4"><Problem message={error.message} onRetry={load} /></div>}
      {inMonth.length > 0 && !left.length && <p role="status" className="mt-2 text-body text-ok font-semibold">You’ve answered everything in {monthLabel(month)}.</p>}
      <div className={`mt-5 transition-opacity ${data.month !== month ? 'opacity-50' : ''}`}>
        <MonthGrid month={month} posts={data.posts} empty={<p className="text-body text-mute">Nothing planned this month yet.</p>} card={(p) => (
          <button key={p.id} type="button" onClick={() => setOpenId(p.id)} className={`block w-full text-left rounded-lg border bg-ink-2 px-2.5 py-2 hover:border-purple transition-colors ${waiting(p) ? 'border-purple/60' : 'border-line'}`}>
            <span className="flex items-start gap-1.5 text-small font-semibold text-ink"><span className="mt-0.5 text-mute"><PlatformIcon platform={p.platform} className="w-3.5 h-3.5" /></span><span className="line-clamp-2 break-words min-w-0">{p.title}</span></span>
            <span className="mt-1 block text-tiny">{p.status === 'posted' ? <PostStatus status="posted" /> : p.decision ? <ClientAnswer decision={p.decision} own /> : <span className="font-semibold text-purple-deep">Waits for you</span>}</span>
          </button>
        )} />
      </div>
      {open && <Answer key={`${open.id}-${open.revision}`} post={open} token={token} onClose={() => setOpenId('')} onAnswered={answered} onChanged={load} />}
    </>
  );
};

const Answer = ({ post, token, onClose, onAnswered, onChanged }) => {
  const [name, setName] = useState(readName);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const live = safeHref(post.liveUrl);
  const send = async (decision) => {
    if (name.trim().length < 2) { setError('Enter your name so the team knows who answered.'); return; }
    if (decision === 'changes' && !note.trim()) { setError('Say what should change.'); return; }
    setBusy(decision);
    setError('');
    try {
      const res = await clientCalendar.answer(token, post.id, { decision, name: name.trim(), note: note.trim(), revision: post.revision });
      keepName(name.trim());
      onAnswered(res.post);
    } catch (err) {
      setError(err.message);
      setBusy('');
      if (err.status === 409) onChanged();
    }
  };
  return (
    <Dialog title={post.title} onClose={onClose} width="max-w-lg">
      <p className="-mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-mute"><span className="inline-flex items-center gap-1.5"><PlatformIcon platform={post.platform} /> {PLATFORMS[post.platform]?.[0]}</span><span>{longDay(post.publishOn)}</span></p>
      {post.caption && <p className="mt-4 rounded-xl bg-mist px-4 py-3 text-read whitespace-pre-wrap break-words max-h-[38dvh] overflow-y-auto">{post.caption}</p>}
      {live && <a href={live} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-body font-semibold text-purple-deep underline underline-offset-4"><ExternalLink className="w-4 h-4" aria-hidden="true" /> See the post</a>}
      {post.decision && <p className="mt-4 text-body"><ClientAnswer decision={post.decision} own /> <span className="text-mute">{post.decisionBy}</span>{post.decisionNote && <span className="block mt-1 whitespace-pre-wrap break-words">{post.decisionNote}</span>}</p>}
      {post.status !== 'posted' && (
        <div className="mt-5 space-y-4">
          {error && <p role="alert" className="rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
          <Field id="ca-name" label="Your name"><input id="ca-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="name" className="field" /></Field>
          {asking && <Field id="ca-note" label="What should change?"><textarea id="ca-note" autoFocus rows={4} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className="field" /></Field>}
          <div className="flex flex-wrap justify-end gap-2">
            {asking
              ? <><button type="button" onClick={() => setAsking(false)} className="btn-line">Back</button><button type="button" onClick={() => send('changes')} disabled={!!busy} className="btn-ink">{busy ? 'Sending…' : 'Send'}</button></>
              : <><button type="button" onClick={() => setAsking(true)} className="btn-line">Ask for changes</button>{post.decision !== 'approved' && <button type="button" onClick={() => send('approved')} disabled={!!busy} className="btn-ink">{busy ? 'Sending…' : 'Approve'}</button>}</>}
          </div>
        </div>
      )}
    </Dialog>
  );
};

export default ClientCalendarPage;
