import React, { memo, useEffect, useRef, useState } from 'react';
import { format as formatDate } from 'date-fns';
import { Captions, Trash2 } from 'lucide-react';
import { cueAt, formatTime, parseCaptions, shortTime, useClock } from './reviewUtils';
import { formatFileSize } from '../../services/fileService';

// Facts about the version being watched. `children` is the page's own part
// (status, task) and sits on top.
export const DetailsPanel = ({ asset, comments, onSetCaptions, onRemoveCaptions, children }) => {
  const picker = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mine = comments.filter((c) => c.assetId === asset.id && !c.parentId);
  const facts = [
    ['Version', `v${asset.version}`],
    ['Decision', { approved: `Approved by ${(asset.decisionBy || '').replace(' (client)', '')}`, changes_requested: 'Changes asked' }[asset.decision] || 'Waiting'],
    ['Comments', mine.length ? `${mine.filter((c) => !c.resolved).length} open of ${mine.length}` : 'None'],
    ['Length', shortTime(asset.durationMs)],
    ['Picture', asset.width && `${asset.width} × ${asset.height}`],
    ['Frame rate', asset.fps && `${asset.fps} fps`],
    ['File size', asset.size && formatFileSize(asset.size)],
    ['Format', (asset.name?.split('.').pop() || '').toUpperCase()],
    ['File name', asset.name],
    ['Added by', asset.uploadedByName],
    ['Added on', asset.createdAt && formatDate(new Date(asset.createdAt), 'd MMM yyyy, h:mm a')]
  ].filter(([, v]) => v);

  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  const pick = (file) => file && run(async () => {
    if (file.size > 1024 * 1024) throw new Error('That captions file is too big.');
    const body = await file.text();
    if (!parseCaptions(body).length) throw new Error('No captions were found in that file. Use an SRT or VTT file.');
    await onSetCaptions(asset.id, { name: file.name, body });
  });

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      {children}
      <dl className="px-4 py-4 grid grid-cols-[104px_1fr] gap-y-3 text-body">
        {facts.map(([k, v]) => <React.Fragment key={k}><dt className="text-mute-dark">{k}</dt><dd className="num min-w-0 break-words">{v}</dd></React.Fragment>)}
      </dl>
      {onSetCaptions && (
        <div className="mx-4 py-4 border-t border-line-dark text-body">
          <h3 className="font-semibold">Captions</h3>
          <p className="mt-0.5 text-mute-dark">{asset.captions ? 'Shown over the video, and as a transcript you can click through.' : 'Add an SRT or VTT file to show captions and a transcript.'}</p>
          <div className="mt-3 flex items-center gap-1">
            <button type="button" onClick={() => picker.current.click()} disabled={busy} className="btn-glass btn-sm"><Captions className="w-4 h-4" /> {busy ? 'Saving…' : asset.captions ? 'Replace file' : 'Add captions'}</button>
            {asset.captions && <button type="button" onClick={() => run(() => onRemoveCaptions(asset.id))} disabled={busy} aria-label="Remove captions" title="Remove captions" className="btn-icon"><Trash2 className="w-[18px] h-[18px]" /></button>}
            <input ref={picker} type="file" accept=".srt,.vtt" className="hidden" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
          </div>
          {error && <p className="mt-2 text-small text-[#FF9AA2]" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
};

const Line = memo(({ cue, on, time, onSeek }) => (
  <li className="lazy-row !min-h-0">
    <button type="button" onClick={() => onSeek(cue.from + 1)} aria-current={on || undefined} className={`w-full text-left flex gap-3 px-2.5 py-2 rounded-lg text-body ${on ? 'bg-white/10' : 'hover:bg-white/[0.05]'}`}>
      <span className="num shrink-0 text-small leading-5 text-purple-bright">{time}</span><span className="min-w-0 break-words text-white/90">{cue.text}</span>
    </button>
  </li>
));
Line.displayName = 'Line';

// The captions as a list. Click a line to go to it.
export const TranscriptPanel = ({ cues, clock, fps, format, onSeek }) => {
  const at = useClock(clock, (ms) => cueAt(cues, ms));
  const list = useRef(null);
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at]);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <ol ref={list} className="px-2 py-2">{cues.map((c, i) => <Line key={i} cue={c} on={i === at} time={formatTime(c.from, fps, format, true)} onSeek={onSeek} />)}</ol>
    </div>
  );
};

// The caption over the picture.
export const CaptionLine = ({ cues, clock }) => {
  const at = useClock(clock, (ms) => cueAt(cues, ms));
  if (at < 0) return null;
  return <p className="absolute inset-x-4 bottom-3 side:bottom-5 text-center pointer-events-none"><span className="inline-block max-w-[46ch] px-2 py-0.5 rounded bg-black/75 text-white text-body side:text-read whitespace-pre-line">{cues[at].text}</span></p>;
};
