import React from 'react';
import Avatar from '../common/Avatar';
import CoverArt from '../media/CoverArt';
import { Instagram, Youtube, Linkedin, Facebook, Twitter, Dribbble } from 'lucide-react';

export const SOCIAL_PLATFORMS = [
  { key: 'instagram', label: 'Instagram', icon: Instagram, base: 'https://instagram.com/' },
  { key: 'youtube', label: 'YouTube', icon: Youtube, base: 'https://youtube.com/' },
  { key: 'linkedin', label: 'LinkedIn', icon: Linkedin, base: 'https://linkedin.com/company/' },
  { key: 'facebook', label: 'Facebook', icon: Facebook, base: 'https://facebook.com/' },
  { key: 'x', label: 'X (Twitter)', icon: Twitter, base: 'https://x.com/' },
  { key: 'behance', label: 'Behance', icon: Dribbble, base: 'https://behance.net/' }
];

// A client's own small cover, the same art as their card.
export const ClientMark = ({ client, size = 36, image }) => (
  <span className="relative shrink-0 rounded-lg overflow-hidden ring-1 ring-ink/15" style={{ width: size, height: size }} aria-hidden="true">{image || <CoverArt name={client.name} />}</span>
);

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

// Overlapping avatars for the people working on a client.
export const TeamAvatars = ({ team = [], max = 5, size = 24 }) => {
  if (!team.length) return <span className="text-tiny text-faint">No one assigned yet</span>;
  const shown = team.slice(0, max);
  return (
    <div className="flex items-center">
      <div className="flex -space-x-1.5">
        {shown.map((m) => (
          <span key={m.id} title={`${m.name}, ${m.activeTasks} open`}>
            <Avatar name={m.name} src={m.avatarUrl} size={size} ring />
          </span>
        ))}
      </div>
      {team.length > max && <span className="ml-1.5 num text-tiny text-mute">+{team.length - max}</span>}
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

// "7 of 12 delivered", as one block per piece: bright is delivered, dim is in
// the works, empty isn't briefed. The white tick is where today should be.
export const MonthStrip = ({ month, name, bare = false }) => {
  const r = retainerState(month);
  if (!r) return null;
  const blocks = Math.min(r.target, 40);
  const scale = r.target / blocks;
  const kind = (i) => { const n = (i + 1) * scale - 0.001; return n <= r.delivered ? 'bg-purple-bright' : n <= r.delivered + r.open ? 'bg-purple/45' : 'bg-ink/10'; };
  const today = Math.min(blocks, Math.round(r.expected / scale));
  const state = r.tone === 'done' ? 'Done for the month' : r.tone === 'behind' ? `${r.expected - r.delivered} behind` : 'On pace';
  return (
    <span className="block">
      <span className="flex items-baseline justify-between gap-3 text-body">
        {!bare && <span className="truncate">{name && <span className="font-semibold text-ink">{name} </span>}<span className="num text-mute">{r.delivered} of {r.target} delivered</span></span>}
        <span className={`shrink-0 text-small font-semibold ${r.tone === 'behind' ? 'text-bad' : 'text-ok'}`}>{state}</span>
      </span>
      <span className="mt-2 relative flex gap-[3px]" role="img" aria-label={`${r.delivered} delivered, ${r.open} in the works, ${r.unbriefed} not briefed yet`}>
        {Array.from({ length: blocks }, (_, i) => <span key={i} className={`flex-1 h-2 rounded-[3px] ${kind(i)}`} />)}
        {today > 0 && today < blocks && r.tone !== 'done' && <span className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-[var(--color-ink)]" style={{ left: `calc(${(today / blocks) * 100}% - 2px)` }} title="Where today should be" />}
      </span>
    </span>
  );
};
