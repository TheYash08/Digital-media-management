import React, { useRef, useState } from 'react';
import { Film } from 'lucide-react';
import { shortTime } from './reviewUtils';

// Status labels on a video (like Frame.io's). The upload, approve and
// request-changes actions set them automatically; the team can also set one.
export const LABELS = {
  none: { label: 'No status', cls: 'bg-paper-2 text-mute', dot: 'bg-faint' },
  needs_review: { label: 'Needs review', cls: 'bg-[#EAF0FB] text-[#2C5FD3]', dot: 'bg-[#2C5FD3]' },
  in_progress: { label: 'In progress', cls: 'bg-[#FCEFD9] text-[#8A5A08]', dot: 'bg-[#D99A1E]' },
  approved: { label: 'Approved', cls: 'bg-[#E3F2E8] text-[#1E7A44]', dot: 'bg-[#1E7A44]' }
};

export const LabelPill = ({ label, className = '' }) => {
  const l = LABELS[label] || LABELS.none;
  return (
    <span className={`inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.08em] px-1.5 py-0.5 rounded ${l.cls} ${className}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${l.dot}`} />{l.label}
    </span>
  );
};

// "Revision 2 of 3" / "3 billable". Hidden when the client has no limit and
// nothing was sent back yet.
export const revisionText = ({ rounds, free }) => {
  if (free === null || free === undefined) return rounds ? `${rounds} revision${rounds === 1 ? '' : 's'}` : '';
  if (rounds <= free) return `${rounds} of ${free} free revisions used`;
  return `${rounds - free} billable revision${rounds - free === 1 ? '' : 's'}`;
};

export const RevisionBadge = ({ rounds, free, compact = false }) => {
  const text = revisionText({ rounds, free });
  // On cards, stay quiet until the client has actually sent something back.
  if (!text || (compact && !rounds)) return null;
  const billable = free !== null && free !== undefined && rounds > free;
  const last = free !== null && free !== undefined && rounds === free && free > 0;
  const cls = billable ? 'bg-signal-500 text-white' : last ? 'bg-[#FCEFD9] text-[#8A5A08]' : 'bg-paper-2 text-mute';
  return (
    <span className={`inline-flex items-center font-mono text-[9.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded ${cls}`} title={text}>
      {compact ? (billable ? `${rounds - free} billable` : free != null ? `Rev ${rounds}/${free}` : `Rev ${rounds}`) : text}
    </span>
  );
};

// Thumbnail of the newest version. Shows the poster frame (made by the
// transcode worker) when there is one, and scrubs through the video as the
// mouse moves across it, like Frame.io. The video is only loaded on hover
// when a poster exists, so big folders stay light.
export const VideoThumb = ({ asset, className = '', badge = null }) => {
  const ref = useRef(null);
  const [failed, setFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pos, setPos] = useState(null);
  const portrait = asset && asset.height > asset.width;
  const fit = portrait ? 'object-contain' : 'object-cover';
  const showVideo = asset?.playbackUrl && !failed && (!asset.posterUrl || hovered);

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 0.999);
    setPos(ratio);
    const v = ref.current;
    if (v && v.duration && Number.isFinite(v.duration)) v.currentTime = ratio * v.duration;
  };
  const onLeave = () => {
    setPos(null);
    setHovered(false);
    if (ref.current && ref.current.duration) ref.current.currentTime = Math.min(0.5, ref.current.duration / 2);
  };

  return (
    <div className={`relative aspect-video bg-ink overflow-hidden ${className}`}
      onMouseEnter={() => setHovered(true)} onMouseMove={onMove} onMouseLeave={onLeave}>
      {asset?.posterUrl && <img src={asset.posterUrl} alt="" loading="lazy" className={`absolute inset-0 w-full h-full ${fit}`} />}
      {showVideo ? (
        <video
          ref={ref}
          src={`${asset.playbackUrl}#t=0.5`}
          preload="metadata"
          muted
          playsInline
          onLoadedMetadata={(e) => { if (pos !== null && e.currentTarget.duration) e.currentTarget.currentTime = pos * e.currentTarget.duration; }}
          onError={() => setFailed(true)}
          className={`absolute inset-0 w-full h-full pointer-events-none ${fit}`}
        />
      ) : !asset?.posterUrl ? (
        <div className="absolute inset-0 flex items-center justify-center text-white/30"><Film className="w-8 h-8" /></div>
      ) : null}
      {asset && <span className="absolute top-2 left-2 font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/70 text-white">v{asset.version}</span>}
      {badge && <span className="absolute top-2 right-2">{badge}</span>}
      {asset?.durationMs ? (
        <span className="absolute bottom-2 right-2 font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/70 text-white">
          {pos !== null ? shortTime(pos * asset.durationMs) : shortTime(asset.durationMs)}
        </span>
      ) : null}
      {pos !== null && <span className="absolute bottom-0 left-0 h-0.5 bg-signal-500" style={{ width: `${pos * 100}%` }} />}
    </div>
  );
};
