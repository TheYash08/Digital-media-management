import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, formatDistanceToNowStrict, isToday, isYesterday } from 'date-fns';
import { AtSign, Bell, BellOff, CheckCheck, CircleCheckBig, MessageSquare, RotateCcw, Upload } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import SlideTabs from '../../components/ui/tabs';

const markOf = (n) => {
  const type = n.type || '';
  if (/CHANGES/.test(type)) return [RotateCcw, 'bg-bad-soft text-bad'];
  if (/APPROVED/.test(type)) return [CircleCheckBig, 'bg-ok-soft text-ok'];
  if (/MENTION/.test(type)) return [AtSign, 'bg-purple-soft text-purple-deep'];
  if (/COMMENT/.test(type)) return [MessageSquare, 'bg-purple-soft text-purple-deep'];
  if (/SUBMIT|UPLOAD|SHARED/.test(type)) return [Upload, 'bg-purple-soft text-purple-deep'];
  return [Bell, 'bg-purple-soft text-purple-deep'];
};
const dayOf = (d) => (isToday(d) ? 'Today' : isYesterday(d) ? 'Yesterday' : format(d, 'd MMMM'));
const plain = (t = '') => t.replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').trim();

export const NotificationsPage = () => {
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const navigate = useNavigate();
  const [show, setShow] = useState('all');

  // Review news opens the video; task news opens the task.
  const open = (n) => {
    markAsRead(n.id);
    if (n.link?.startsWith('/')) navigate(n.link);
    else if (n.taskId) navigate(`/tasks?taskId=${n.taskId}`);
  };
  const days = [];
  notifications.filter((n) => show === 'all' || !n.read).forEach((n) => {
    const label = n.createdAt ? dayOf(new Date(n.createdAt)) : 'Earlier';
    if (days.at(-1)?.label !== label) days.push({ label, items: [] });
    days.at(-1).items.push(n);
  });

  return (
    <div className="max-w-3xl mx-auto">
      <header className="flex items-center justify-between gap-3 min-h-11">
        <h1 className="page-title">Notifications</h1>
        {unreadCount > 0 && <button type="button" onClick={markAllAsRead} className="btn-line"><CheckCheck className="w-4 h-4" /> Mark all read</button>}
      </header>
      <SlideTabs label="Show" className="mt-3" value={show} onChange={setShow} tabs={[{ id: 'all', label: 'All' }, { id: 'unread', label: 'Unread', count: unreadCount }]} />
      {!days.length && (
        <div className="py-20 text-center"><BellOff className="w-8 h-8 mx-auto text-purple-deep" strokeWidth={1.5} aria-hidden="true" /><p className="mt-4 text-section font-semibold">You’re up to date</p><p className="mt-1 text-body text-mute">Comments, approvals and new tasks show up here.</p></div>
      )}
      {days.map((day) => (
        <section key={day.label} className="mt-6">
          <h2 className="text-body font-semibold text-mute mb-1">{day.label}</h2>
          <ul>
            {day.items.map((n) => {
              const [Icon, tone] = markOf(n);
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => open(n)} className="w-full text-left flex items-start gap-3.5 px-3 -mx-3 w-[calc(100%+24px)] py-3 rounded-xl hover:bg-mist transition-colors">
                    <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${tone}`}><Icon className="w-4 h-4" aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-body break-words ${n.read ? 'text-mute' : 'font-semibold text-ink'}`}>{plain(n.title)}</span>
                      <span className="block text-body text-mute break-words">{plain(n.message)}</span>
                    </span>
                    <span className="shrink-0 flex items-center gap-2 pt-0.5 text-small text-mute whitespace-nowrap">
                      {n.createdAt && formatDistanceToNowStrict(new Date(n.createdAt)).replace(/ (second|minute|hour|day)s?/, (_, u) => (u === 'day' ? ' d' : u === 'hour' ? ' h' : u === 'minute' ? ' min' : ' s'))}
                      <span className={`w-2 h-2 rounded-full ${n.read ? '' : 'bg-purple-bright'}`}>{!n.read && <span className="sr-only">Unread</span>}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
};

export default NotificationsPage;
