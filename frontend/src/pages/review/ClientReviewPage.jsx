import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, RotateCcw, Lock, AlertCircle, X, ArrowLeft, MessageSquare, Columns2 } from 'lucide-react';
import { guestService, guestSession } from '../../services/reviewService';
import ReviewPlayer from '../../components/review/ReviewPlayer';
import CompareView from '../../components/review/CompareView';
import usePolling from '../../components/review/usePolling';
import useLive from '../../components/review/useLive';
import BrandMark from '../../components/common/BrandMark';
import { LabelPill, VideoThumb } from '../../components/review/workspaceUi';

const NAME_KEY = 'velnox_review_name';
const readName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
const inputClass =
  'w-full text-[14px] px-3 py-2.5 rounded-lg border border-line focus:outline-none focus:border-ink/50 bg-card text-ink';

// Page frame for the client's review (kept outside the page component so the
// player isn't rebuilt on every update).
const Shell = ({ reviewer, children }) => (
  <div className="min-h-screen bg-paper flex flex-col">
    <header className="h-14 px-4 sm:px-6 flex items-center gap-2.5 border-b border-line bg-card">
      <BrandMark size={24} />
      <span className="font-display font-semibold text-[15px] tracking-tight text-ink">Velnox</span>
      <span className="eyebrow ml-2 hidden sm:inline">Client review</span>
      {reviewer && <span className="ml-auto text-[12px] text-mute truncate">Reviewing as <strong className="text-ink">{reviewer}</strong></span>}
    </header>
    <main className="flex-1 w-full max-w-[1400px] mx-auto px-3 sm:px-6 py-5">{children}</main>
  </div>
);

// What asking for changes means under the client's plan, shown before they do it.
const revisionNotice = (rev) => {
  if (!rev || rev.free === null) return null;
  const { round, billable, lastFree } = rev.next;
  if (billable) {
    return { tone: 'bill', text: `This would be revision ${round}. Your plan includes ${rev.free} free revision${rev.free === 1 ? '' : 's'} per video, so this one is billed${rev.fee ? ` at ${rev.fee}` : ''}. Tip: put all your notes in this round.` };
  }
  if (lastFree) {
    return { tone: 'last', text: `This is your last free revision (${round} of ${rev.free}). After this, changes are billed${rev.fee ? ` at ${rev.fee} each` : ''}, so include every note now.` };
  }
  return { tone: 'ok', text: `Revision ${round} of ${rev.free} included in your plan.` };
};
const NOTICE_CLS = { bill: 'bg-signal-50 text-signal-800 border-signal-200', last: 'bg-[#FCEFD9] text-[#6B4504] border-[#F1D9A8]', ok: 'bg-paper-2 text-mute border-line' };

// Grid of the videos in a shared folder or project.
const Contents = ({ contents, onOpen }) => {
  const groups = new Map();
  contents.items.forEach((it) => {
    const k = it.folderPath || '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  });
  return (
    <div className="space-y-6">
      <div>
        <div className="eyebrow mb-1.5">Shared with you</div>
        <h1 className="page-title !text-[22px] sm:!text-[28px]">{contents.title}</h1>
        <p className="mt-1 text-[13px] text-mute">Open a video to watch it, leave notes on the timeline and approve it or ask for changes.</p>
      </div>
      {contents.items.length === 0 ? (
        <div className="panel p-10 text-center text-[13px] text-mute">No videos have been added here yet. Check back soon.</div>
      ) : [...groups.entries()].map(([folder, list]) => (
        <section key={folder || 'root'}>
          {folder && <div className="eyebrow mb-2">{folder}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {list.map((it) => (
              <button key={it.id} onClick={() => onOpen(it.id)} className="group text-left panel overflow-hidden hover:border-line-strong hover:shadow-sm transition">
                <VideoThumb asset={it.latest} />
                <div className="p-3 space-y-1.5">
                  <div className="text-[13px] font-medium text-ink truncate group-hover:underline underline-offset-2">{it.name}</div>
                  <div className="flex items-center gap-2 text-[11px] text-mute">
                    <LabelPill label={it.label} />
                    {it.openComments > 0 && <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" />{it.openComments}</span>}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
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
  const [banner, setBanner] = useState('');
  const [comparing, setComparing] = useState(false);
  const latestRef = useRef(null);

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
      setData(res);
      const newest = res.assets[res.assets.length - 1]?.id || null;
      const prevLatest = latestRef.current;
      // A new version arrived: the last decision message no longer applies.
      if (prevLatest && newest !== prevLatest) setBanner('');
      // Follow a new version if they were watching the latest one.
      setActiveId((cur) => (res.assets.some((a) => a.id === cur) && cur !== prevLatest ? cur : newest));
      latestRef.current = newest;
    } catch (err) {
      if (err.status === 401) { guestSession.clear(token); setEntered(false); return; }
      if (err.status === 404 && openItem) { setParams({}); return; }
      if (err.status === 404 || err.status === 410) setFatal(err.message);
    }
  }, [token, info, openItem, setParams]);

  useEffect(() => { if (entered) { setData(null); latestRef.current = null; load(); } }, [entered, load]);
  const live = useLive(() => guestService.live(token), load, entered && !!info && !comparing, `${token}:${openItem || ''}`);
  usePolling(load, live ? 30000 : isList && !openItem ? 15000 : 5000, entered && (!!data || !!contents) && !comparing);

  useEffect(() => {
    document.title = data?.item ? `Review · ${data.item.name}` : info ? `Review · ${info.title}` : 'Review · Velnox';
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
    try {
      const res = await guestService.decide(token, { assetId: latest.id, decision: deciding, note: note.trim() || undefined });
      setDeciding(null);
      setNote('');
      setBanner(res.message);
      load();
    } catch (err) {
      setDecisionError(err.message);
    }
  };

  if (fatal) {
    return (
      <Shell>
        <div className="panel max-w-md mx-auto mt-16 p-8 text-center">
          <AlertCircle className="w-6 h-6 mx-auto text-signal-500" />
          <p className="mt-3 text-[14px] text-ink">{fatal}</p>
        </div>
      </Shell>
    );
  }

  if (!info) return <Shell><div className="eyebrow p-10 text-center">Opening review</div></Shell>;

  if (!entered) {
    return (
      <Shell>
        <form onSubmit={join} className="panel max-w-sm mx-auto mt-12 sm:mt-20 p-6 space-y-4">
          <div>
            <div className="eyebrow mb-2">{info.clientName ? `For ${info.clientName}` : 'Review'}</div>
            <h1 className="font-display text-[22px] font-semibold leading-tight text-ink">{info.title}</h1>
            <p className="mt-2 text-[13px] text-mute">Watch the draft, pause wherever something should change and leave a note right at that moment. Then approve it or send it back.</p>
          </div>
          <div>
            <label htmlFor="cr-name" className="block eyebrow mb-1.5">Your name</label>
            <input id="cr-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoFocus={!name} maxLength={60} autoComplete="name" placeholder="e.g. Priya, Avanse marketing" />
          </div>
          {info.needsPassword && (
            <div>
              <label htmlFor="cr-pass" className="block eyebrow mb-1.5"><Lock className="inline w-3 h-3 -mt-0.5" /> Password</label>
              <input id="cr-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} autoFocus={!!name} autoComplete="off" />
            </div>
          )}
          {gateError && <p className="text-[12.5px] text-signal-600">{gateError}</p>}
          <button type="submit" disabled={joining} className="btn-ink w-full !py-2.5 !text-[13.5px]">{joining ? 'Opening…' : 'Start reviewing'}</button>
        </form>
      </Shell>
    );
  }

  if (isList && !openItem) {
    if (!contents) return <Shell reviewer={readName()}><div className="eyebrow p-10 text-center">Loading</div></Shell>;
    return (
      <Shell reviewer={readName()}>
        <Contents contents={contents} onOpen={(id) => setParams({ v: id })} />
      </Shell>
    );
  }

  if (!data) return <Shell reviewer={readName()}><div className="eyebrow p-10 text-center">Loading the video</div></Shell>;

  const latest = data.assets[data.assets.length - 1];
  const notice = revisionNotice(data.revision);

  const decisionBar = latest && (
    <div className="border-b border-line p-3 space-y-2">
      {latest.decision ? (
        <div className={`flex items-start gap-2 rounded-lg px-3 py-2 text-[12.5px] ${latest.decision === 'approved' ? 'bg-[#E3F2E8] text-[#1E5E36]' : 'bg-signal-50 text-signal-800'}`}>
          {latest.decision === 'approved' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-px" /> : <RotateCcw className="w-4 h-4 shrink-0 mt-px" />}
          <span>
            {latest.decision === 'approved' ? `v${latest.version} approved` : `Changes requested on v${latest.version}`} by {latest.decisionBy}.
            {latest.decision === 'changes_requested' && ' The team is working on the next version.'}
          </span>
        </div>
      ) : (
        <>
          <p className="text-[12px] text-mute">Done reviewing <strong className="text-ink">v{latest.version}</strong>?</p>
          {notice && <p className={`text-[11.5px] rounded-md border px-2.5 py-1.5 ${NOTICE_CLS[notice.tone]}`}>{notice.text}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => { setDeciding('changes_requested'); setDecisionError(''); }} className="btn-line !py-2">
              <RotateCcw className="w-3.5 h-3.5" /> Request changes
            </button>
            <button onClick={() => { setDeciding('approved'); setDecisionError(''); }} className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E7A44] hover:bg-[#186638] text-white text-[12.5px] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
            </button>
          </div>
        </>
      )}
      {banner && <p className="text-[12px] text-[#1E5E36]">{banner}</p>}
    </div>
  );

  return (
    <Shell reviewer={readName()}>
      <div className="mb-4">
        {isList && (
          <button onClick={() => setParams({})} className="inline-flex items-center gap-1 text-[12px] text-mute hover:text-ink mb-2">
            <ArrowLeft className="w-3.5 h-3.5" /> All videos in {info.title}
          </button>
        )}
        <div className="eyebrow mb-1.5">{data.clientName ? `For ${data.clientName}` : 'Review'}</div>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h1 className="page-title !text-[22px] sm:!text-[28px]">{data.item.name}</h1>
          {data.assets.length > 1 && (
            <button onClick={() => setComparing((c) => !c)} className="btn-line" aria-pressed={comparing}>
              <Columns2 className="w-3.5 h-3.5" /> {comparing ? 'Back to review' : 'Compare versions'}
            </button>
          )}
        </div>
      </div>
      {data.assets.length === 0 ? (
        <div className="panel p-10 text-center text-[13px] text-mute">No video has been shared here yet. Check back soon.</div>
      ) : comparing && data.assets.length > 1 ? (
        <CompareView assets={data.assets} onClose={() => setComparing(false)} />
      ) : (
        <ReviewPlayer
          assets={data.assets}
          activeAssetId={activeId}
          onSelectAsset={setActiveId}
          comments={data.comments}
          viewer={{ kind: 'guest', name: readName(), canResolve: false, allowInternal: false, canDelete: () => false }}
          onPost={async (payload) => {
            const res = await guestService.addComment(token, payload);
            setData((d) => ({ ...d, comments: [...d.comments, res.comment] }));
            return res.comment;
          }}
          onResolve={() => {}}
          onDelete={() => {}}
          sidebarTop={decisionBar}
        />
      )}

      {deciding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[2px]">
          <div className="bg-card rounded-2xl w-full max-w-md shadow-modal" role="dialog" aria-modal="true" aria-labelledby="cr-decide">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
              <h3 id="cr-decide" className="font-display text-[19px] font-semibold text-ink">
                {deciding === 'approved' ? `Approve v${latest.version}?` : `Send v${latest.version} back?`}
              </h3>
              <button onClick={() => setDeciding(null)} aria-label="Close" className="p-1.5 rounded text-mute hover:bg-paper-2"><X className="w-4 h-4" /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {deciding === 'changes_requested' && notice && (
                <p className={`text-[12px] rounded-lg border px-3 py-2 ${NOTICE_CLS[notice.tone]}`}>{notice.text}</p>
              )}
              <p className="text-[12.5px] text-mute">
                {deciding === 'approved'
                  ? 'The team will be told it’s good to go.'
                  : `Your ${data.comments.filter((c) => c.assetId === latest.id && !c.parentId && !c.resolved).length} comments on the video go with it. Add anything else here.`}
              </p>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={1000}
                autoFocus
                placeholder={deciding === 'approved' ? 'A note for the team (optional)' : 'What should change overall? (optional if you left comments)'}
                className="w-full text-[13px] px-3 py-2 rounded-lg border border-line focus:outline-none focus:border-ink/50 resize-none"
              />
              {decisionError && <p className="text-[12px] text-signal-600">{decisionError}</p>}
            </div>
            <div className="px-5 py-3 border-t border-line flex justify-end gap-2">
              <button onClick={() => setDeciding(null)} className="btn-line">Cancel</button>
              <button onClick={decide} className={deciding === 'approved' ? 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E7A44] hover:bg-[#186638] text-white text-[12.5px] font-medium' : 'btn-ink'}>
                {deciding === 'approved' ? 'Approve' : 'Send back'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
};

export default ClientReviewPage;
