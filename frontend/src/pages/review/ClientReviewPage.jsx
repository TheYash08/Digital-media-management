import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Columns2, Lock, MessageSquare } from 'lucide-react';
import { guestService, guestSession } from '../../services/reviewService';
import ReviewPlayer from '../../components/review/ReviewPlayer';
import CompareView from '../../components/review/CompareView';
import usePolling from '../../components/review/usePolling';
import useLive from '../../components/review/useLive';
import BrandMark from '../../components/common/BrandMark';
import { VideoThumb } from '../../components/review/workspaceUi';
import useReviewSync from '../../components/review/useReviewSync';
import { keepSame, mergeComments, putComment, remember, remembered, withReaction } from '../../components/review/reviewUtils';
import ApprovedMoment from '../../components/review/ApprovedMoment';
import { PanelToggle, Room, RoomBar, RoomLoading, RoomMessage, Stepper, VersionSwitch, usePanel } from '../../components/review/ReviewRoom';
import { Dialog } from '../../components/ui/dialog';

const NAME_KEY = 'velnox_review_name';
const readName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
// What asking for changes means under the client's plan, shown before they do it.
const revisionNotice = (rev) => {
  if (!rev || rev.free === null) return null;
  const { round, billable, lastFree } = rev.next;
  if (billable) {
    return { tone: 'bill', text: `This would be revision ${round}. Your plan includes ${rev.free} free revision${rev.free === 1 ? '' : 's'} per video, so this one is billed${rev.fee ? ` at ${rev.fee}` : ''}. Put all your notes in this round.` };
  }
  if (lastFree) {
    return { tone: 'last', text: `This is your last free revision (${round} of ${rev.free}). After this, changes are billed${rev.fee ? ` at ${rev.fee} each` : ''}, so include every note now.` };
  }
  return { tone: 'ok', text: `Revision ${round} of ${rev.free} included in your plan.` };
};
const STATE = { approved: 'Approved', in_progress: 'Changes on the way', needs_review: 'Ready for you' };

// The videos in a shared folder or project.
const Contents = ({ contents, onOpen }) => {
  const groups = new Map();
  contents.items.forEach((it) => {
    const k = it.folderPath || '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  });
  return (
    <main className="w-full max-w-[1240px] mx-auto px-4 sm:px-8 py-8 sm:py-12">
      <h1 className="text-title tracking-[-0.03em]">{contents.title}</h1>
      <p className="mt-1.5 text-read text-mute-dark max-w-lg">Open a video to watch it, comment on any frame, and approve it or ask for changes.</p>
      {contents.items.length === 0 ? (
        <p className="mt-10 text-read text-mute-dark">No videos have been added here yet.</p>
      ) : [...groups.entries()].map(([folder, list]) => (
        <section key={folder || 'root'} className="mt-9">
          {folder && <h2 className="mb-3 text-section">{folder}</h2>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-7">
            {list.map((it) => (
              <button key={it.id} type="button" onClick={() => onOpen(it.id)} className="group text-left rounded-xl">
                <VideoThumb asset={it.latest} className="rounded-xl ring-1 ring-line-dark group-hover:ring-purple-bright" />
                <span className="block mt-3 text-read font-semibold truncate">{it.name}</span>
                <span className="mt-0.5 flex items-center gap-3 text-small text-mute-dark">
                  {STATE[it.label]}
                  {it.openComments > 0 && <span className="inline-flex items-center gap-1"><MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />{it.openComments}<span className="sr-only"> open comments</span></span>}
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
};

// What a client sees when they open a review link: no account, just their name.
export const ClientReviewPage = () => {
  const { token } = useParams();
  const [params, setParams] = useSearchParams();
  const openItem = params.get('v') || null; // a video opened from a shared folder
  const [contents, setContents] = useState(null);
  const [info, setInfo] = useState(null);
  const [fatal, setFatal] = useState('');
  const [entered, setEntered] = useState(!!guestSession.get(token));
  const [name, setName] = useState(readName());
  const [password, setPassword] = useState('');
  const [gateError, setGateError] = useState('');
  const [joining, setJoining] = useState(false);
  const [data, setData] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [deciding, setDeciding] = useState(null); // 'approved' | 'changes_requested'
  const [note, setNote] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [sending, setSending] = useState(false);
  const [moment, setMoment] = useState(null);
  const [comparing, setComparing] = useState(false);
  const latestRef = useRef(null);
  const wantedRef = useRef(openItem);
  wantedRef.current = openItem;
  const timeRef = useRef(0);
  const [panel, setPanel] = usePanel();
  // Clients have no account, so what they have read is remembered in their browser.
  const [seenAt, setSeenAt] = useState(null);
  const loadRef = useRef(null);
  const { loaded, sync } = useReviewSync({
    load: () => loadRef.current(),
    fetchChanges: (since) => guestService.changes(token, openItem, since),
    apply: (res) => setData((d) => { if (!d) return d; const comments = mergeComments(d.comments, res.comments, res.removed); return comments === d.comments ? d : { ...d, comments }; })
  });

  useEffect(() => {
    guestService.info(token)
      .then((res) => setInfo(res.review))
      .catch((err) => setFatal(err.message || 'This review link is not valid.'));
  }, [token]);

  const isList = info && info.kind !== 'item';

  const load = useCallback(async () => {
    if (!info) return;
    try {
      if (info.kind !== 'item' && !openItem) {
        setContents(await guestService.contents(token));
        setData(null);
        return;
      }
      const res = await guestService.review(token, info.kind === 'item' ? null : openItem);
      if (openItem !== wantedRef.current) return; // they went to another video meanwhile
      setData((d) => ({ ...res, comments: keepSame(d?.comments, res.comments) }));
      if (!latestRef.current) setSeenAt(remembered(`velnox_seen:${res.item.id}`, null));
      loaded(res);
      const newest = res.assets[res.assets.length - 1]?.id || null;
      const prevLatest = latestRef.current;
      // Follow a new version if they were watching the latest one.
      setActiveId((cur) => (res.assets.some((a) => a.id === cur) && cur !== prevLatest ? cur : newest));
      latestRef.current = newest;
    } catch (err) {
      if (err.status === 401) { guestSession.clear(token); setEntered(false); return; }
      if (err.status === 404 && openItem) { setParams({}); return; }
      if (err.status === 404 || err.status === 410) setFatal(err.message);
    }
  }, [token, info, openItem, setParams, loaded]);
  loadRef.current = load;

  useEffect(() => { if (entered) { setData(null); latestRef.current = null; load(); } }, [entered, load]);
  const live = useLive(() => guestService.live(token), isList && !openItem ? load : sync, entered && !!info && !comparing, `${token}:${openItem || ''}`);
  usePolling(isList && !openItem ? load : sync, live ? 30000 : isList && !openItem ? 15000 : 5000, entered && (!!data || !!contents) && !comparing);

  // The other videos they were sent, for going to the next one.
  const wantList = !!(entered && openItem && data && !contents);
  useEffect(() => { if (wantList) guestService.contents(token).then(setContents).catch(() => {}); }, [wantList, token]);
  const place = useMemo(() => {
    const ids = (openItem && contents?.items.map((i) => i.id)) || [];
    const i = ids.indexOf(openItem);
    return i < 0 ? null : { position: i + 1, total: ids.length, prev: ids[i - 1], next: ids[i + 1] };
  }, [contents, openItem]);

  const total = data?.comments.length;
  const itemId = data?.item.id;
  useEffect(() => {
    if (total === undefined || !itemId) return undefined;
    const t = setTimeout(() => remember(`velnox_seen:${itemId}`, new Date().toISOString()), 1500);
    return () => clearTimeout(t);
  }, [total, itemId]);
  const viewer = useMemo(() => ({ kind: 'guest', name: entered ? readName() : '', canResolve: false, allowInternal: false }), [entered]);

  useEffect(() => {
    document.title = data?.item ? `Review: ${data.item.name}` : info ? `Review: ${info.title}` : 'Review | Velnox';
  }, [info, data]);

  const join = async (e) => {
    e.preventDefault();
    setGateError('');
    if (name.trim().length < 2) { setGateError('Enter your name so the team knows who left the notes.'); return; }
    setJoining(true);
    try {
      const res = await guestService.startSession(token, { name: name.trim(), password: password || undefined });
      guestSession.set(token, res.session);
      try { localStorage.setItem(NAME_KEY, res.name); } catch { /* private mode */ }
      setEntered(true);
    } catch (err) {
      setGateError(err.message);
    } finally {
      setJoining(false);
    }
  };

  const decide = async () => {
    const latest = data.assets[data.assets.length - 1];
    setDecisionError('');
    setSending(true);
    try {
      await guestService.decide(token, { assetId: latest.id, decision: deciding, note: note.trim() || undefined });
      setDeciding(null);
      setNote('');
      if (deciding === 'approved') setMoment({ title: `v${latest.version} approved`, note: 'Thank you. The team has been told.' });
      load();
    } catch (err) {
      setDecisionError(err.message);
    } finally {
      setSending(false);
    }
  };

  const mark = <span className="pl-2 flex items-center" title="Velnox"><BrandMark size={24} tone="light" /></span>;

  if (fatal) return <Room><RoomBar mark={mark} title="Velnox" /><RoomMessage title="This link doesn’t open">{fatal}</RoomMessage></Room>;
  if (!info) return <Room><RoomLoading label="Opening the review" /></Room>;

  if (!entered) {
    return (
      <Room>
        <RoomBar mark={mark} title="Velnox" />
        <main className="flex-1 flex items-center justify-center px-5 py-10">
          <form onSubmit={join} className="w-full max-w-sm">
            <h1 className="text-[34px] leading-[36px] tracking-[-0.04em] text-balance break-words">{info.title} <span className="dim">is ready for you to watch.</span></h1>
            <p className="mt-4 text-read text-mute-dark">Pause where something should change and leave a comment on that frame. Then approve it or ask for changes. No account needed.</p>
            <label htmlFor="cr-name" className="block mt-7 mb-1.5 text-body font-semibold">Your name</label>
            <input id="cr-name" value={name} onChange={(e) => setName(e.target.value)} className="field !h-12" autoFocus={!name} maxLength={60} autoComplete="name" aria-describedby={gateError ? 'cr-error' : undefined} />
            {info.needsPassword && (
              <>
                <label htmlFor="cr-pass" className="flex items-center gap-1.5 mt-4 mb-1.5 text-body font-semibold"><Lock className="w-3.5 h-3.5" /> Password for this link</label>
                <input id="cr-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="field !h-12" autoFocus={!!name} autoComplete="off" />
              </>
            )}
            {gateError && <p id="cr-error" className="mt-3 text-body" role="alert">{gateError}</p>}
            <button type="submit" disabled={joining} className="btn-ink w-full !h-12 mt-5">{joining ? 'Opening…' : 'Watch the video'}</button>
          </form>
        </main>
      </Room>
    );
  }

  if (isList && !openItem) {
    if (!contents) return <Room><RoomLoading label="Loading the videos" /></Room>;
    return (
      <Room>
        <RoomBar mark={mark} title={contents.clientName || info.clientName || 'Velnox'} />
        <Contents contents={contents} onOpen={(id) => setParams({ v: id })} />
      </Room>
    );
  }

  if (!data) return <Room><RoomLoading label="Loading the video" /></Room>;

  const latest = data.assets[data.assets.length - 1];
  const notice = revisionNotice(data.revision);
  const mine = latest ? data.comments.filter((c) => c.assetId === latest.id && !c.parentId && !c.resolved).length : 0;
  const ask = (what) => { setDecisionError(''); setDeciding(what); };
  const decideButtons = (cls) => (
    <>
      <button type="button" onClick={() => ask('changes_requested')} className={`btn-glass ${cls}`}>Ask for changes</button>
      <button type="button" onClick={() => ask('approved')} className={`btn-ink ${cls}`}>Approve v{latest.version}</button>
    </>
  );
  const merge = (c) => setData((d) => ({ ...d, comments: putComment(d.comments, c) }));
  const asideTop = latest && (latest.decision || (notice && notice.tone !== 'ok')) && (
    <div className="mx-4 mb-2 pb-3 border-b border-line-dark text-body">
      {latest.decision
        ? <p><strong>{latest.decisionBy?.replace(' (client)', '')}</strong> {latest.decision === 'approved' ? `approved v${latest.version}.` : `asked for changes to v${latest.version}. The next version will appear here.`}</p>
        : <p className="text-mute-dark">{notice.text}</p>}
    </div>
  );

  return (
    <>
      <Room>
        <RoomBar {...(isList ? { onBack: () => setParams({}), backLabel: `All videos in ${info.title}` } : { mark })} title={data.item.name} sub={data.clientName ? `For ${data.clientName}` : null}>
          <Stepper at={place} onGo={(id) => setParams({ v: id })} />
          <VersionSwitch assets={data.assets} value={activeId} onChange={(id) => { setComparing(false); setActiveId(id); }} />
          <div className="ml-auto flex items-center gap-2 shrink-0">
            {data.assets.length > 1 && !comparing && <button type="button" onClick={() => setComparing(true)} aria-label="Compare versions" title="Compare versions" className="btn-icon"><Columns2 className="w-[18px] h-[18px]" /></button>}
            {latest && !latest.decision && <div className="max-sm:hidden flex gap-2">{decideButtons('btn-sm')}</div>}
            {data.assets.length > 0 && !comparing && <PanelToggle open={panel} onChange={setPanel} />}
          </div>
        </RoomBar>

        {data.assets.length === 0 ? (
          <RoomMessage title="Nothing to watch yet">The team hasn’t added a video here. Check back soon.</RoomMessage>
        ) : comparing && data.assets.length > 1 ? (
          <CompareView assets={data.assets} startMs={timeRef.current} onClose={() => setComparing(false)} />
        ) : (
          <ReviewPlayer
            assets={data.assets}
            activeAssetId={activeId}
            onSelectAsset={setActiveId}
            comments={data.comments}
            viewer={viewer}
            title={data.item.name}
            seenAt={seenAt}
            onSeen={() => { const now = new Date().toISOString(); setSeenAt(now); remember(`velnox_seen:${data.item.id}`, now); }}
            attach={data.canAttach ? (...a) => guestService.attach(token, ...a) : undefined}
            loadCaptions={(id) => guestService.captions(token, id)}
            onReact={async (c, emoji, on) => {
              merge(withReaction(c, emoji, on, viewer.name));
              try { merge((await guestService.react(token, c.id, emoji, on)).comment); } catch { merge(c); }
            }}
            panelOpen={panel}
            onPanel={setPanel}
            onPost={async (payload) => {
              const res = await guestService.addComment(token, payload);
              merge(res.comment);
              return res.comment;
            }}
            onResolve={() => {}}
            onDelete={() => {}}
            timeRef={timeRef}
            asideTop={asideTop}
            footer={latest && !latest.decision && <div className="sm:hidden shrink-0 px-3 pt-1 pb-[calc(12px+env(safe-area-inset-bottom))] grid grid-cols-2 gap-2">{decideButtons('')}</div>}
            overlay={moment && <ApprovedMoment {...moment} hold={2600} onDone={() => setMoment(null)} />}
          />
        )}
      </Room>

      {deciding && (
        <Dialog title={deciding === 'approved' ? `Approve v${latest.version}?` : `Ask for changes to v${latest.version}?`} onClose={() => setDeciding(null)} footer={(
          <>
            <button type="button" onClick={() => setDeciding(null)} className="btn-line">Cancel</button>
            <button type="button" onClick={decide} disabled={sending} className="btn-ink">{sending ? 'Sending…' : deciding === 'approved' ? 'Approve' : 'Ask for changes'}</button>
          </>
        )}>
          <p className="text-body text-mute">
            {deciding === 'approved'
              ? 'The team is told it’s good to go.'
              : mine ? `The ${mine === 1 ? 'open comment goes' : `${mine} open comments go`} with it.` : 'Tell the team what should change.'}
          </p>
          {deciding === 'changes_requested' && notice && <p className="mt-3 rounded-lg bg-mist px-3 py-2.5 text-body">{notice.text}</p>}
          <label htmlFor="cr-note" className="block mt-4 mb-1.5 text-body font-semibold">{deciding === 'approved' ? 'Message for the team (optional)' : mine ? 'Anything else? (optional)' : 'What should change?'}</label>
          <textarea id="cr-note" data-autofocus value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className="field resize-none" />
          {decisionError && <p className="mt-2 text-body text-bad" role="alert">{decisionError}</p>}
        </Dialog>
      )}
    </>
  );
};

export default ClientReviewPage;
