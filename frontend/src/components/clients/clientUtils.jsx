import React from 'react';
import Avatar from '../common/Avatar';
import { Instagram, Youtube, Linkedin, Facebook, Twitter, Dribbble } from 'lucide-react';

export const SOCIAL_PLATFORMS = [
  { key: 'instagram', label: 'Instagram', icon: Instagram, base: 'https://instagram.com/' },
  { key: 'youtube', label: 'YouTube', icon: Youtube, base: 'https://youtube.com/' },
  { key: 'linkedin', label: 'LinkedIn', icon: Linkedin, base: 'https://linkedin.com/company/' },
  { key: 'facebook', label: 'Facebook', icon: Facebook, base: 'https://facebook.com/' },
  { key: 'x', label: 'X (Twitter)', icon: Twitter, base: 'https://x.com/' },
  { key: 'behance', label: 'Behance', icon: Dribbble, base: 'https://behance.net/' }
];

export const CLIENT_STATUSES = {
  active: { label: 'Active', className: 'bg-[#E2F0E6] text-[#22663E]', dot: 'bg-[#2F8A55]' },
  paused: { label: 'Paused', className: 'bg-[#FBEFD5] text-[#8A5A08]', dot: 'bg-[#D99A16]' },
  archived: { label: 'Archived', className: 'bg-paper-2 text-mute', dot: 'bg-faint' }
};

export const ClientStatusBadge = ({ status }) => {
  const s = CLIENT_STATUSES[status] || CLIENT_STATUSES.active;
  return (
    <span className={`inline-flex items-center gap-1.5 pl-1.5 pr-2 py-[3px] rounded-md font-mono text-[10px] uppercase tracking-[0.06em] whitespace-nowrap ${s.className}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
};

// A stored social value is either a full http(s) link or an @handle; turn it into a link.
export const socialHref = (platform, value) => {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const p = SOCIAL_PLATFORMS.find((x) => x.key === platform);
  const handle = value.replace(/^@/, '');
  if (!p || !/^[\w.]+$/.test(handle)) return null;
  return platform === 'youtube' ? `${p.base}@${handle}` : `${p.base}${handle}`;
};

// Only http(s) links are ever rendered as clickable.
export const safeHref = (value) => (/^https?:\/\//i.test(value || '') ? value : null);

// Small round icons linking to each social profile the client has.
export const SocialIcons = ({ socials = {}, size = 'sm' }) => {
  const present = SOCIAL_PLATFORMS.filter((p) => socials[p.key]);
  if (!present.length) return null;
  const box = size === 'sm' ? 'w-6 h-6' : 'w-7 h-7';
  return (
    <div className="flex items-center gap-1">
      {present.map(({ key, label, icon: Icon }) => {
        const href = socialHref(key, socials[key]);
        return (
          <a
            key={key}
            href={href || undefined}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title={`${label}: ${socials[key]}`}
            aria-label={`${label}: ${socials[key]}`}
            className={`${box} inline-flex items-center justify-center rounded-full border border-line text-mute hover:text-ink hover:border-ink/40 bg-card`}
          >
            <Icon className="w-3.5 h-3.5" />
          </a>
        );
      })}
    </div>
  );
};

// Overlapping avatars for the people working on a client.
export const TeamAvatars = ({ team = [], max = 5, size = 24 }) => {
  if (!team.length) return <span className="text-[11px] text-faint">No one assigned yet</span>;
  const shown = team.slice(0, max);
  return (
    <div className="flex items-center">
      <div className="flex -space-x-1.5">
        {shown.map((m) => (
          <span key={m.id} title={`${m.name} · ${m.activeTasks} active`}>
            <Avatar name={m.name} src={m.avatarUrl} size={size} ring />
          </span>
        ))}
      </div>
      {team.length > max && <span className="ml-1.5 num text-[11px] text-mute">+{team.length - max}</span>}
    </div>
  );
};

// ---- Monthly retainer -------------------------------------------------------
// A retainer is "we owe this client N deliverables a month". From the client's
// month numbers this works out how far along the agency is and what still
// needs briefing.
export const retainerState = (month, now = new Date()) => {
  const target = month?.target || 0;
  if (!target) return null;
  const delivered = month.delivered || 0;
  const open = month.open || 0;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const expected = Math.floor((target * now.getDate()) / daysInMonth);
  const unbriefed = Math.max(0, target - delivered - open);
  let tone = 'ok';
  let label = 'On pace';
  if (delivered >= target) { tone = 'done'; label = 'Month delivered'; }
  else if (delivered < expected) { tone = 'behind'; label = `Behind pace by ${expected - delivered}`; }
  return { target, delivered, open: Math.min(open, target - Math.min(delivered, target)), unbriefed, expected, tone, label };
};

const TONE_TEXT = { ok: 'text-[#22663E]', done: 'text-[#22663E]', behind: 'text-signal-700' };

// Each deliverable is one frame of a film strip: solid = delivered,
// striped = briefed and in the works, empty = not briefed yet.
export const RetainerStrip = ({ month, compact = false }) => {
  const r = retainerState(month);
  if (!r) return null;
  const frames = Math.min(r.target, 40);
  const scale = r.target / frames;
  const cells = Array.from({ length: frames }, (_, i) => {
    const n = (i + 1) * scale;
    if (n <= r.delivered + 0.001) return 'done';
    if (n <= r.delivered + r.open + 0.001) return 'open';
    return 'empty';
  });
  const marker = Math.min(frames, Math.round(r.expected / scale));
  return (
    <div className="space-y-1.5">
      {!compact && (
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12px] text-ink">
            <span className="num font-semibold">{r.delivered}</span>
            <span className="text-mute"> of </span>
            <span className="num font-semibold">{r.target}</span>
            <span className="text-mute"> delivered this month</span>
          </span>
          <span className={`font-mono text-[10px] uppercase tracking-[0.06em] ${TONE_TEXT[r.tone]}`}>{r.label}</span>
        </div>
      )}
      <div className="relative flex gap-[3px]" role="img" aria-label={`${r.delivered} of ${r.target} delivered, ${r.open} in the works, ${r.unbriefed} not briefed`}>
        {cells.map((c, i) => (
          <span
            key={i}
            className={`flex-1 h-3 rounded-[2px] ${
              c === 'done' ? 'bg-ink' : c === 'open' ? 'bg-[repeating-linear-gradient(135deg,#17140F_0_2px,transparent_2px_5px)] border border-ink/50' : 'bg-paper-2 border border-line'
            }`}
          />
        ))}
        {marker > 0 && marker < frames && r.tone !== 'done' && (
          <span
            className="absolute -top-1 -bottom-1 w-[2px] bg-signal-500 rounded"
            style={{ left: `calc(${(marker / frames) * 100}% - 1px)` }}
            title="Where you should be by today"
          />
        )}
      </div>
      {!compact && (
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-mute">
          <span><span className="num text-ink">{r.open}</span> in the works</span>
          <span className={r.unbriefed ? 'text-signal-700' : ''}><span className="num">{r.unbriefed}</span> not briefed yet</span>
        </div>
      )}
    </div>
  );
};
