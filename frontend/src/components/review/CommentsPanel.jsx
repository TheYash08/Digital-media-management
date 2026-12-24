import React, { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, Check, CheckCheck, ChevronDown, Copy, Download, File as FileIcon, Globe, ListFilter, Lock, MoreHorizontal, PenLine, Search, SmilePlus, Table2, Trash2, X } from 'lucide-react';
import { csvCell, formatTime, saveText, tagsIn, timecode, useEvent } from './reviewUtils';
import { renderBody } from './mentions';
import { VoicePlayer } from './VoiceNote';
import { Composer } from './Composer';
import { formatFileSize } from '../../services/fileService';
import { Avatar } from '../common/Avatar';
import { DropMenu } from '../ui/menu';
import Popover from '../ui/popover';

const REACTIONS = ['👍', '❤️', '🎉', '😂', '👀', '🔥', '👏', '✅'];
const icon = 'w-[18px] h-[18px]';
const PAGE = 60; // comments drawn at a time; more are added as you scroll

const SORTS = { time: 'Time in the video', oldest: 'Oldest first', newest: 'Newest first', person: 'Person', done: 'Done first' };
const byTime = (a, b) => (a.timeMs ?? Infinity) - (b.timeMs ?? Infinity) || (a.createdAt < b.createdAt ? -1 : 1);
const compare = {
  time: byTime,
  oldest: (a, b) => (a.createdAt < b.createdAt ? -1 : 1),
  newest: (a, b) => (a.createdAt > b.createdAt ? -1 : 1),
  person: (a, b) => a.authorName.localeCompare(b.authorName) || byTime(a, b),
  done: (a, b) => Number(b.resolved) - Number(a.resolved) || byTime(a, b)
};

// Short, as there's little room beside a name: now, 5m, 3h, 14d, 2y.
const ago = (at) => {
  const min = Math.floor((Date.now() - new Date(at)) / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  if (min < 1440) return `${Math.floor(min / 60)}h`;
  return min < 525600 ? `${Math.floor(min / 1440)}d` : `${Math.floor(min / 525600)}y`;
};
const When = ({ at }) => <time dateTime={at} title={new Date(at).toLocaleString()} className="num shrink-0 text-small text-mute-dark">{ago(at)}</time>;

const NO_FILTER = { drawing: false, file: false, voice: false, done: false, open: false, unread: false, mine: false, tags: [], people: [] };
const NONE = [];
const personKey = (c) => `${c.authorType}:${c.userId || c.authorName}`;
const isMine = (c, viewer) => c.authorType === viewer.kind && (viewer.id ? c.userId === viewer.id : c.authorName === viewer.name);

// Within a group (what's in it, its state) any tick will do; every group used must match.
const matcher = (f, { viewer, unread }) => {
  const any = [];
  if (f.drawing) any.push((c) => c.drawing);
  if (f.file) any.push((c) => c.attachments?.some((a) => a.kind === 'file'));
  if (f.voice) any.push((c) => c.attachments?.some((a) => a.kind === 'voice'));
  const all = [];
  if (any.length) all.push((c) => any.some((t) => t(c)));
  if (f.done !== f.open) all.push((c) => c.resolved === f.done);
  if (f.unread) all.push(unread);
  if (f.mine) all.push((c) => c.reactions?.length || (viewer.id && c.mentions?.some((m) => m.id === viewer.id)));
  if (f.tags.length) all.push((c) => tagsIn(c.body).some((t) => f.tags.includes(t)));
  if (f.people.length) all.push((c) => f.people.includes(personKey(c)));
  return (c) => all.every((t) => t(c));
};

// ---------- One comment ----------
const Attachments = memo(({ files, onVoice }) => (
  <div className="mt-1.5 space-y-1.5">
    {files.map((f) => {
      if (f.kind === 'voice') return <VoicePlayer key={f.id} note={f} onPlay={onVoice} />;
      if (f.url && f.mimeType?.startsWith('image/')) {
        return <a key={f.id} href={f.url} target="_blank" rel="noreferrer" title={`Open ${f.name}`} className="block w-fit rounded-lg overflow-hidden ring-1 ring-line-dark"><img src={f.url} alt={f.name} loading="lazy" decoding="async" className="block max-w-full h-32 object-cover" /></a>;
      }
      return (
        <div key={f.id} className="flex items-center gap-2 max-w-[300px] pl-2.5 pr-1 h-11 rounded-lg bg-white/[0.08] text-small">
          <FileIcon className="w-4 h-4 shrink-0 text-mute-dark" aria-hidden="true" />
          {f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="flex-1 min-w-0 truncate font-semibold hover:underline">{f.name}</a> : <span className="flex-1 min-w-0 truncate font-semibold">{f.name}</span>}
          <span className="shrink-0 text-mute-dark">{formatFileSize(f.size)}</span>
          {f.downloadUrl && <a href={f.downloadUrl} aria-label={`Download ${f.name}`} title="Download" className="btn-icon !w-8 !h-8 pointer-coarse:!w-11 pointer-coarse:!h-11"><Download className="w-4 h-4" /></a>}
        </div>
      );
    })}
  </div>
));
Attachments.displayName = 'Attachments';

const Reactions = ({ c, onReact }) => (
  <div className="mt-1.5 flex flex-wrap gap-1">
    {c.reactions.map((r) => (
      <button key={r.emoji} type="button" aria-pressed={r.mine} onClick={() => onReact(c, r.emoji, !r.mine)}
        title={`${r.names.join(', ')}${r.count > r.names.length ? ` and ${r.count - r.names.length} more` : ''}`} aria-label={`${r.emoji} ${r.count}. ${r.mine ? 'Take yours back' : 'Add yours'}`}
        className={`num h-7 pointer-coarse:h-9 px-2 rounded-full inline-flex items-center gap-1.5 text-small ring-1 ${r.mine ? 'bg-purple/35 ring-purple-bright/60' : 'bg-white/[0.06] ring-transparent hover:bg-white/[0.12]'}`}>{r.emoji} {r.count}</button>
    ))}
  </div>
);

// Opens against the row, not the button, so it always fits in the panel.
const ReactButton = ({ c, onReact, align = 'left' }) => (
  <Popover label="React" side="top" align={align} width="w-max max-w-full" className="static" trigger={<button type="button" className="btn-icon !w-8 !h-8 pointer-coarse:!w-11 pointer-coarse:!h-11"><SmilePlus className="w-4 h-4" /></button>}>
    {(close) => <div className="flex flex-wrap">{REACTIONS.map((e) => <button key={e} type="button" aria-label={e} onClick={() => { close(); onReact(c, e, !c.reactions?.find((r) => r.emoji === e)?.mine); }} className="w-[31px] h-9 pointer-coarse:h-11 rounded-lg text-[19px] hover:bg-white/10">{e}</button>)}</div>}
  </Popover>
);

const sameReplies = (a, b) => a === b || (a.length === b.length && a.every((c, i) => c === b[i]));

const small = 'btn-icon !w-8 !h-8 pointer-coarse:!w-11 pointer-coarse:!h-11';
const onHover = 'pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 transition-opacity';
const TeamOnly = () => <span className="shrink-0 inline-flex items-center gap-1 text-small text-mute-dark"><Lock className="w-3.5 h-3.5" aria-hidden="true" /> Team only</span>;
const NewDot = () => <span className="shrink-0 self-center inline-block w-2 h-2 rounded-full bg-purple-bright"><span className="sr-only">New</span></span>;

// A round tick at the end of the card: an outline while open, green once done.
const DoneTick = ({ done }) => (
  <span className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${done ? 'bg-ok-bright text-ink' : 'ring-[1.5px] ring-inset ring-white/35 text-white/60 group-hover/tick:ring-white group-hover/tick:text-white'}`}><Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" /></span>
);

const CommentRow = memo(({ c, number, photos, replies, isActive, unread, unreadReplies, isReplying, versionLabel, fps, format, viewer, on, replyBox }) => {
  const can = viewer.canDelete;
  const team = viewer.kind !== 'guest';
  return (
    <li data-comment={c.id} className={`lazy-row group scroll-m-2 rounded-xl transition-colors ${c.waiting ? 'animate-note-in' : ''} ${isActive ? 'bg-white/[0.11] ring-1 ring-inset ring-purple-bright/70' : 'bg-white/[0.05] hover:bg-white/[0.08]'}`}>
      <div className="flex gap-3 pl-3 pr-3 pt-3">
        <Avatar name={c.authorName} src={photos.get(c.userId)} size={30} />
        <div className="flex-1 min-w-0">
          <button type="button" onClick={() => on.select(c)} className="w-full text-left rounded">
            <span className="flex items-baseline gap-1.5">
              {unread && <NewDot />}
              <span className="text-body font-semibold truncate">{c.authorName}</span>
              {c.waiting ? <span className="shrink-0 text-small text-mute-dark">Sending…</span> : <When at={c.createdAt} />}
              {c.authorType === 'guest' && team && <span className="shrink-0 text-small text-mute-dark">Client</span>}
              <span className="ml-auto" />
              {c.internal ? <TeamOnly /> : number && (
                <span className="num shrink-0 self-center inline-flex items-center gap-1 text-small text-mute-dark">
                  <span><span className="sr-only">Comment </span>#{number}</span>
                  {team && <span title="Public: the client sees this"><Globe className="w-4 h-4" aria-hidden="true" /><span className="sr-only">, public</span></span>}
                </span>
              )}
            </span>
            <span className="block mt-1.5 text-body">
              {versionLabel && <span className="mr-1.5 text-small text-mute-dark">{versionLabel}</span>}
              {c.timeMs != null ? <span className="num mr-2 px-1.5 py-0.5 rounded-md bg-purple/35 text-[#D9CBFF]">{formatTime(c.timeMs, fps, format, true)}</span> : <span className="mr-2 text-small text-mute-dark">Whole video</span>}
              <span className="whitespace-pre-wrap break-words text-white/90">{renderBody(c.body, c.mentions)}</span>
            </span>
            {c.drawing && <span className="mt-1.5 flex items-center gap-1.5 text-small text-mute-dark"><PenLine className="w-3.5 h-3.5" aria-hidden="true" /> Drawing on the frame</span>}
          </button>
          {c.attachments?.length > 0 && <Attachments files={c.attachments} onVoice={on.voice} />}
          {c.reactions?.length > 0 && <Reactions c={c} onReact={on.react} />}
          {replies.length > 0 && (
            <ul className="mt-3 space-y-3">
              {replies.map((r) => (
                <li key={r.id} className="relative flex items-start gap-2 text-body">
                  <Avatar name={r.authorName} src={photos.get(r.userId)} size={22} />
                  <div className="flex-1 min-w-0">
                    <p className="flex flex-wrap items-baseline gap-x-1.5">
                      {unreadReplies.includes(r.id) && <NewDot />}
                      <strong className="min-w-0 truncate font-semibold">{r.authorName}</strong>
                      {r.waiting ? <span className="text-small text-mute-dark">Sending…</span> : <When at={r.createdAt} />}
                      {r.authorType === 'guest' && team && <span className="text-small text-mute-dark">Client</span>}
                      {r.internal && <TeamOnly />}
                    </p>
                    {r.body && <p className="whitespace-pre-wrap break-words text-white/90">{renderBody(r.body, r.mentions)}</p>}
                    {r.attachments?.length > 0 && <Attachments files={r.attachments} onVoice={on.voice} />}
                    {r.reactions?.length > 0 && <Reactions c={r} onReact={on.react} />}
                  </div>
                  {!r.waiting && <span className={`flex -my-1 -mr-1.5 ${onHover}`}><ReactButton c={r} onReact={on.react} align="right" />{can?.(r) && <button type="button" onClick={() => on.remove(r)} aria-label="Delete reply" title="Delete reply" className={small}><X className="w-4 h-4" /></button>}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {c.waiting ? <div className="h-3" /> : (
        <div className="relative flex items-center pl-[54px] pr-2 pt-0.5 pb-1.5">
          <button type="button" onClick={() => on.reply(c)} aria-expanded={isReplying} className="-ml-1.5 px-1.5 h-8 pointer-coarse:h-11 rounded-md text-small font-semibold text-white/80 hover:text-white">Reply</button>
          <span className={`flex items-center ${onHover}`}>
            <ReactButton c={c} onReact={on.react} />
            {can?.(c) && <button type="button" onClick={() => on.remove(c)} aria-label="Delete comment" title="Delete comment" className={small}><Trash2 className="w-4 h-4" /></button>}
          </span>
          <span className="ml-auto" />
          {viewer.canResolve ? (
            <button type="button" onClick={() => on.resolve(c, !c.resolved)} aria-pressed={!!c.resolved} aria-label="Done" title={c.resolved ? 'Done. Press to open it again.' : 'Mark done'} className="group/tick w-8 h-8 pointer-coarse:w-11 pointer-coarse:h-11 rounded-full flex items-center justify-center"><DoneTick done={c.resolved} /></button>
          ) : c.resolved && <span title="Done" className="w-8 h-8 flex items-center justify-center"><DoneTick done /><span className="sr-only">Done</span></span>}
        </div>
      )}
      {isReplying && <div className="px-3 pb-3">{replyBox}</div>}
    </li>
  );
}, (a, b) => a.c === b.c && a.number === b.number && a.photos === b.photos && a.isActive === b.isActive && a.unread === b.unread && a.isReplying === b.isReplying && !b.isReplying
  && a.versionLabel === b.versionLabel && a.format === b.format && a.fps === b.fps
  && sameReplies(a.replies, b.replies) && sameReplies(a.unreadReplies, b.unreadReplies));
CommentRow.displayName = 'CommentRow';

// ---------- Filter ----------
const Tick = ({ on, onChange, children, count }) => (
  <label className="menu-item cursor-pointer pointer-coarse:min-h-11">
    <input type="checkbox" checked={on} onChange={onChange} className="w-4 h-4 shrink-0 accent-[#7C3AED]" />
    <span className="flex-1 min-w-0 truncate">{children}</span>
    {count != null && <span className="num text-small text-mute">{count}</span>}
  </label>
);

const FilterPanel = ({ filter, setFilter, tags, people, guest }) => {
  const flip = (k) => () => setFilter((f) => ({ ...f, [k]: !f[k] }));
  const flipIn = (k, v) => () => setFilter((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }));
  const head = 'px-2.5 pt-2.5 pb-1 text-small font-semibold text-mute';
  return (
    <>
      <div className="flex items-center justify-between pl-2.5"><p className="text-body font-semibold">Show only</p>
        <button type="button" onClick={() => setFilter(NO_FILTER)} disabled={filter === NO_FILTER} className="px-2 h-9 text-small font-semibold text-purple-bright disabled:opacity-40">Clear</button></div>
      <Tick on={filter.drawing} onChange={flip('drawing')}>Drawings</Tick>
      <Tick on={filter.voice} onChange={flip('voice')}>Voice notes</Tick>
      <Tick on={filter.file} onChange={flip('file')}>Attachments</Tick>
      <Tick on={filter.open} onChange={flip('open')}>Open</Tick>
      <Tick on={filter.done} onChange={flip('done')}>Done</Tick>
      <Tick on={filter.unread} onChange={flip('unread')}>New since your last visit</Tick>
      <Tick on={filter.mine} onChange={flip('mine')}>{guest ? 'With reactions' : 'Mentions you, or has reactions'}</Tick>
      {people.length > 1 && <><p className={head}>Person</p>{people.map(([k, p]) => <Tick key={k} on={filter.people.includes(k)} onChange={flipIn('people', k)} count={p.count}>{p.name}</Tick>)}</>}
      {tags.length > 0 && <><p className={head}>Hashtag</p>{tags.map(([t, n]) => <Tick key={t} on={filter.tags.includes(t)} onChange={flipIn('tags', t)} count={n}>{t}</Tick>)}</>}
    </>
  );
};

const EmptyPicture = () => (
  <svg viewBox="0 0 160 104" className="w-40 h-[104px]" aria-hidden="true">
    <rect x="14" y="6" width="132" height="74" rx="8" fill="#221F2E" stroke="#A78BFA" strokeOpacity=".35" />
    <path d="M44 52c8-22 34-26 46-12s-10 30-24 22" fill="none" stroke="#A78BFA" strokeWidth="3" strokeLinecap="round" />
    <rect x="14" y="94" width="132" height="4" rx="2" fill="#fff" fillOpacity=".15" /><rect x="14" y="94" width="82" height="4" rx="2" fill="#7C3AED" />
    <path d="M96 66h20a8 8 0 0 1 8 8v4a8 8 0 0 1-8 8h-15l-5 8z" fill="#7C3AED" /><path d="M104 73h12M104 79h7" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

// ---------- The panel ----------
export const CommentsPanel = ({
  hidden, asset, assets, comments, waiting, clock, format, viewer, people, seenAt, onSeen, activeId, reveal,
  asideTop, onSelect, onResolve, onDelete, onReact, onVoice, onSend, onStart, attach, draw, composerRef, draftText, title
}) => {
  const [scope, setScope] = useState('all');      // all | public | team
  const [every, setEvery] = useState(false);      // every version, not just this one
  const [filter, setFilter] = useState(NO_FILTER);
  const [sort, setSort] = useState('time');
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [limit, setLimit] = useState(PAGE);
  const listRef = useRef(null);
  const moreRef = useRef(null);
  const text = useDeferredValue(q.trim().toLowerCase());
  const versions = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  // Team members' photos. Clients have none, so they get their initials.
  const photos = useMemo(() => new Map((people || NONE).filter((p) => p.avatarUrl).map((p) => [p.id, p.avatarUrl])), [people]);

  // #1, #2… in the order they were written on each version. Team-only comments have no
  // number, so "#4" means the same comment to the team and to the client.
  const numbers = useMemo(() => {
    const next = new Map();
    const out = new Map();
    comments.filter((c) => !c.parentId && !c.internal)
      .sort((a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? -1 : 1) : a.createdAt < b.createdAt ? -1 : 1))
      .forEach((c) => { const n = (next.get(c.assetId) || 0) + 1; next.set(c.assetId, n); out.set(c.id, n); });
    return out;
  }, [comments]);

  // Threads and their replies. Filters look at the whole thread.
  const { top, repliesOf } = useMemo(() => {
    const replies = new Map();
    const first = [];
    for (const c of waiting.length ? [...comments, ...waiting] : comments) {
      if (every ? !versions.has(c.assetId) : c.assetId !== asset.id) continue;
      if (!c.parentId) first.push(c);
      else if (replies.has(c.parentId)) replies.get(c.parentId).push(c);
      else replies.set(c.parentId, [c]);
    }
    replies.forEach((list) => list.sort(compare.oldest));
    return { top: first, repliesOf: replies };
  }, [comments, waiting, every, versions, asset.id]);

  const isUnread = useMemo(() => (c) => !c.waiting && (!seenAt || c.createdAt > seenAt) && !isMine(c, viewer), [seenAt, viewer]);
  const scoped = useMemo(() => (scope === 'all' ? top : top.filter((c) => !!c.internal === (scope === 'team'))), [top, scope]);

  const { tags, persons, open, fresh } = useMemo(() => {
    const t = new Map();
    const p = new Map();
    let left = 0;
    let news = 0;
    const count = (c) => {
      const k = personKey(c);
      if (p.has(k)) p.get(k).count += 1; else p.set(k, { name: c.authorName, count: 1 });
      if (c.body.includes('#')) new Set(tagsIn(c.body)).forEach((x) => t.set(x, (t.get(x) || 0) + 1));
      if (isUnread(c)) news += 1;
    };
    scoped.forEach((c) => { count(c); if (!c.resolved) left += 1; (repliesOf.get(c.id) || NONE).forEach(count); });
    return { tags: [...t].sort((a, b) => b[1] - a[1]), persons: [...p].sort((a, b) => b[1].count - a[1].count), open: left, fresh: news };
  }, [scoped, repliesOf, isUnread]);

  const list = useMemo(() => {
    let out = scoped;
    if (filter !== NO_FILTER) {
      const ok = matcher(filter, { viewer, unread: isUnread });
      // "Open" and "Done" belong to the thread, not to each reply.
      const okReply = matcher({ ...filter, open: false, done: false }, { viewer, unread: isUnread });
      const state = filter.done !== filter.open;
      out = out.filter((c) => c.waiting || ok(c) || ((!state || c.resolved === filter.done) && (repliesOf.get(c.id) || NONE).some((r) => okReply(r))));
    }
    if (text) {
      const has = (c) => c.body.toLowerCase().includes(text) || c.authorName.toLowerCase().includes(text) || c.attachments?.some((a) => a.kind === 'file' && a.name.toLowerCase().includes(text));
      out = out.filter((c) => has(c) || repliesOf.get(c.id)?.some(has));
    }
    return [...out].sort(compare[sort]);
  }, [scoped, repliesOf, filter, text, sort, viewer, isUnread]);

  useEffect(() => { setLimit(PAGE); }, [asset.id, sort, filter, text, scope, every]);
  useEffect(() => { setReplyTo(null); }, [asset.id]);

  // A comment just sent is always shown, whatever was filtered.
  useEffect(() => {
    if (!reveal) return;
    setFilter(NO_FILTER); setScope('all'); setQ(''); setSearching(false);
  }, [reveal]);

  // Draw more rows when the end comes near.
  const more = list.length > limit;
  useEffect(() => {
    if (!more || !moreRef.current) return undefined;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setLimit((n) => n + PAGE); }, { root: listRef.current, rootMargin: '600px' });
    io.observe(moreRef.current);
    return () => io.disconnect();
  }, [more, limit]);

  // Bring the selected comment into view, drawing up to it first if needed.
  const listNow = useRef(list);
  listNow.current = list;
  useEffect(() => {
    if (!activeId) return undefined;
    const at = listNow.current.findIndex((c) => c.id === activeId);
    if (at < 0) return undefined;
    setLimit((n) => Math.max(n, at + 10));
    const t = setTimeout(() => listRef.current?.querySelector(`[data-comment="${activeId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30);
    return () => clearTimeout(t);
  }, [activeId]);

  const on = {
    select: useEvent(onSelect), resolve: useEvent(onResolve), remove: useEvent(onDelete), react: useEvent(onReact), voice: useEvent(onVoice),
    reply: useEvent((c) => setReplyTo((cur) => (cur === c.id ? null : c.id)))
  };

  // ---------- Taking comments out ----------
  const rows = () => list.flatMap((c) => [c, ...(repliesOf.get(c.id) || [])]);
  const at = (c) => (c.timeMs != null ? timecode(c.timeMs, versions.get(c.assetId)?.fps || 30) : '');
  const says = (c) => [c.body, ...(c.attachments || []).map((a) => (a.kind === 'voice' ? '[voice note]' : `[file: ${a.name}]`))].filter(Boolean).join(' ');
  const copyAll = () => navigator.clipboard.writeText(rows().map((c) => (c.parentId ? `    ${c.authorName}: ${says(c)}` : `${at(c) || 'Whole video'}  ${c.authorName}: ${says(c)}${c.resolved ? ' (done)' : ''}`)).join('\n'));
  const saveCsv = () => saveText(`${title || 'Comments'}, comments.csv`, `\ufeff${[['Version', 'Time', 'Person', 'From', 'Comment', 'Reply', 'Done', 'Written'],
    ...rows().map((c) => [`v${versions.get(c.assetId)?.version}`, at(c), c.authorName, c.authorType === 'guest' ? 'Client' : c.internal ? 'Team only' : 'Team', says(c), c.parentId ? 'Yes' : '', c.resolved ? 'Yes' : '', new Date(c.createdAt).toLocaleString()])]
    .map((r) => r.map(csvCell).join(',')).join('\r\n')}`, 'text/csv');

  const filters = filter === NO_FILTER ? 0 : Object.values(filter).reduce((n, v) => n + (Array.isArray(v) ? v.length : v ? 1 : 0), 0);
  const scopeLabel = { all: 'All comments', public: 'Public', team: 'Team only' }[scope];
  const canScope = viewer.allowInternal || assets.length > 1;

  return (
    <div className={hidden ? 'hidden' : 'contents'}>
      {/* Tools: what to show, in what order, and search */}
      <div className="relative shrink-0 h-12 pl-4 pr-2 flex items-center">
        {searching ? (
          <>
            <Search className="w-4 h-4 shrink-0 text-mute-dark" aria-hidden="true" />
            <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setQ(''); setSearching(false); } }}
              placeholder="Search comments" aria-label="Search comments" className="flex-1 min-w-0 h-10 px-2 bg-transparent outline-none text-body pointer-coarse:text-base placeholder:text-mute-dark [&::-webkit-search-cancel-button]:hidden" />
            <button type="button" onClick={() => { setQ(''); setSearching(false); }} className="px-2 h-9 pointer-coarse:h-11 text-small font-semibold text-purple-bright">Cancel</button>
          </>
        ) : (
          <>
            {canScope ? (
              <DropMenu label="Which comments" align="left" width="w-52" className="min-w-0" trigger={<button type="button" className="h-9 pointer-coarse:h-11 min-w-0 inline-flex items-center gap-1 text-body font-semibold hover:text-white" aria-label={`Showing: ${scopeLabel}${every ? ', every version' : ''}`}><span className="truncate">{scopeLabel}</span><ChevronDown className="w-4 h-4 shrink-0 text-mute-dark" /></button>} items={[
                ...(viewer.allowInternal ? [{ label: 'All comments', checked: scope === 'all', onClick: () => setScope('all') },
                  { label: 'Public', hint: 'The client sees these', checked: scope === 'public', onClick: () => setScope('public') },
                  { label: 'Team only', checked: scope === 'team', onClick: () => setScope('team') }] : []),
                viewer.allowInternal && assets.length > 1 && 'line',
                assets.length > 1 && { label: `This version (v${asset.version})`, checked: !every, onClick: () => setEvery(false) },
                assets.length > 1 && { label: 'Every version', checked: every, onClick: () => setEvery(true) }
              ]} />
            ) : <span className="text-body font-semibold">All comments</span>}
            {scoped.length > 0 && <span className="num ml-2 text-small text-mute-dark whitespace-nowrap side:max-lg:hidden">{open} open</span>}
            <span className="ml-auto" />
            <Popover label="Filter comments" className="static" width="w-72 !right-2" trigger={<button type="button" className={`btn-icon relative ${filters ? '!text-purple-bright' : ''}`} aria-label={filters ? `Filter comments, ${filters} on` : 'Filter comments'}><ListFilter className={icon} />{filters > 0 && <span className="num absolute top-0 right-0 min-w-4 h-4 px-1 rounded-full bg-purple text-white text-tiny leading-4">{filters}</span>}</button>}>
              {() => <FilterPanel filter={filter} setFilter={setFilter} tags={tags} people={persons} guest={viewer.kind === 'guest'} />}
            </Popover>
            <DropMenu label="Sort comments" width="w-52" trigger={<button type="button" className={`btn-icon ${sort !== 'time' ? '!text-purple-bright' : ''}`} aria-label={`Sort comments: ${SORTS[sort]}`} title="Sort"><ArrowDownUp className={icon} /></button>}
              items={Object.entries(SORTS).map(([k, label]) => ({ label, checked: sort === k, onClick: () => setSort(k) }))} />
            <button type="button" onClick={() => setSearching(true)} aria-label="Search comments" title="Search" className="btn-icon"><Search className={icon} /></button>
            <DropMenu label="More for comments" width="w-60" trigger={<button type="button" className="btn-icon" aria-label="More for comments" title="More"><MoreHorizontal className={icon} /></button>} items={[
              { label: 'Mark all as read', hint: fresh ? `${fresh} new` : 'Nothing new', icon: CheckCheck, disabled: !fresh, onClick: onSeen },
              { label: 'Copy as text', icon: Copy, disabled: !list.length, onClick: copyAll },
              { label: 'Download as a spreadsheet', icon: Table2, disabled: !list.length, onClick: saveCsv }
            ]} />
          </>
        )}
      </div>

      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto">
        {asideTop}
        {top.length === 0 ? (
          <div className="px-6 py-8 side:pt-[12vh] flex flex-col items-center text-center">
            <EmptyPicture />
            <h2 className="mt-4 text-read font-semibold">No comments yet</h2>
            <p className="mt-1 text-body text-mute-dark max-w-[32ch]">Pause where something should change, then write it, draw it or say it. It stays on that frame.</p>
            <button type="button" onClick={() => composerRef.current?.focus()} className="btn-glass btn-sm mt-4">Write the first one</button>
          </div>
        ) : list.length === 0 && (
          <div className="px-4 py-6 text-body text-mute-dark" role="status">
            {text ? `Nothing matches “${q.trim()}”.` : 'No comment matches these filters.'}
            {(filters > 0 || scope !== 'all') && <button type="button" onClick={() => { setFilter(NO_FILTER); setScope('all'); }} className="block mt-1 h-9 font-semibold text-purple-bright">Show all comments</button>}
          </div>
        )}
        <ol className="px-3 pt-1 pb-3 space-y-2.5" aria-label="Comments">
          {(more ? list.slice(0, limit) : list).map((c) => {
            const v = versions.get(c.assetId);
            const replies = repliesOf.get(c.id) || NONE;
            const newReplies = replies.filter(isUnread);
            const replying = replyTo === c.id;
            return (
              <CommentRow key={c.id} c={c} number={numbers.get(c.id)} photos={photos} replies={replies} isActive={activeId === c.id} unread={isUnread(c)} unreadReplies={newReplies.length ? newReplies.map((r) => r.id) : NONE}
                isReplying={replying} versionLabel={every ? `v${v?.version}` : ''} fps={v?.fps || 30} format={format} viewer={viewer} on={on}
                replyBox={replying && (
                  <Composer reply autoFocus people={people} label={`Reply to ${c.authorName}`} placeholder="Reply" attach={attach && ((...a) => attach(c.assetId, ...a))} onStart={onStart}
                    onEscape={() => setReplyTo(null)}
                    onSend={async (data) => { await onSend({ ...data, parent: c }); setReplyTo(null); }} />
                )} />
            );
          })}
        </ol>
        {more && <div ref={moreRef} className="h-10 text-center text-small text-mute-dark" role="status">Loading more…</div>}
      </div>

      <div className="shrink-0">
        <Composer docked key={asset.id} ref={composerRef} people={people} clock={clock} fps={asset.fps || 30} format={format} label="Write a comment" placeholder="Leave a comment"
          draftText={draftText} allowInternal={viewer.allowInternal} attach={attach && ((...a) => attach(asset.id, ...a))} draw={draw} onStart={onStart} onSend={onSend} />
      </div>
    </div>
  );
};

export default CommentsPanel;
