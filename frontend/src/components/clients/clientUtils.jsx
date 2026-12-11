import React from 'react';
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
  active: { label: 'Active', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  paused: { label: 'Paused', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  archived: { label: 'Archived', className: 'bg-gray-100 text-gray-600 border-gray-200' }
};

export const ClientStatusBadge = ({ status }) => {
  const s = CLIENT_STATUSES[status] || CLIENT_STATUSES.active;
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${s.className}`}>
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
            className={`${box} inline-flex items-center justify-center rounded-full border border-[#E5E7EB] text-[#4B5563] hover:text-brand-dark hover:border-brand-dark bg-white`}
          >
            <Icon className="w-3.5 h-3.5" />
          </a>
        );
      })}
    </div>
  );
};

// Overlapping avatars for the people working on a client.
export const TeamAvatars = ({ team = [], max = 5 }) => {
  if (!team.length) return <span className="text-[11px] text-[#9CA3AF]">No one assigned yet</span>;
  const shown = team.slice(0, max);
  return (
    <div className="flex items-center">
      <div className="flex -space-x-2">
        {shown.map((m) => (
          <img
            key={m.id}
            src={m.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(m.name)}&background=EDE9FE&color=4C1D95`}
            alt={m.name}
            title={`${m.name} · ${m.activeTasks} active`}
            className="w-6 h-6 rounded-full border-2 border-white object-cover bg-[#EDE9FE]"
          />
        ))}
      </div>
      {team.length > max && <span className="ml-1.5 text-[11px] text-[#6B7280]">+{team.length - max}</span>}
    </div>
  );
};
