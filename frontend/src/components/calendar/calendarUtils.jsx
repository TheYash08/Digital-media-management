import React from 'react';
import { AtSign, CircleCheck, CircleDashed, Facebook, Globe, Instagram, Linkedin, MessageSquareWarning, Music2, Send, Twitter, Youtube } from 'lucide-react';
import { dayOf } from '../../utils/sheet';

export const PLATFORMS = {
  instagram: ['Instagram', Instagram], youtube: ['YouTube', Youtube], linkedin: ['LinkedIn', Linkedin], facebook: ['Facebook', Facebook],
  x: ['X', Twitter], threads: ['Threads', AtSign], tiktok: ['TikTok', Music2], other: ['Other', Globe]
};
export const POST_STATUSES = { idea: 'Idea', scripted: 'Scripted', shot: 'Shot', editing: 'Editing', approved: 'Approved', posted: 'Posted' };
const DONE = { approved: CircleCheck, posted: Send };

export const PlatformIcon = ({ platform, className = 'w-4 h-4' }) => {
  const [label, Icon] = PLATFORMS[platform] || PLATFORMS.other;
  return <><Icon className={`shrink-0 ${className}`} aria-hidden="true" /><span className="sr-only">{label}: </span></>;
};

// The step a post is at, always as a word.
export const PostStatus = ({ status }) => {
  const Icon = DONE[status] || CircleDashed;
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap ${DONE[status] ? 'text-ok' : 'text-mute'}`}><Icon className="w-3.5 h-3.5" aria-hidden="true" />{POST_STATUSES[status]}</span>;
};
export const ClientAnswer = ({ decision, short = false, own = false }) => (!decision ? null : (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap font-semibold ${decision === 'approved' ? 'text-ok' : 'text-bad'}`}>
    {decision === 'approved' ? <CircleCheck className="w-3.5 h-3.5" aria-hidden="true" /> : <MessageSquareWarning className="w-3.5 h-3.5" aria-hidden="true" />}
    {own ? (decision === 'approved' ? 'Approved' : 'You asked for changes') : decision === 'approved' ? (short ? 'Client: yes' : 'Client approved') : (short ? 'Client: changes' : 'Client asked for changes')}
  </span>
));

// The days a month's page shows: whole weeks, Monday to Sunday.
export const daysOf = (month) => {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7));
  const length = new Date(y, m, 0).getDate();
  const weeks = Math.ceil((((first.getDay() + 6) % 7) + length) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => dayOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
};
export const isMonth = (v) => /^20\d\d-(0[1-9]|1[0-2])$/.test(v || '');
export const longDay = (day) => new Date(`${day}T00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
