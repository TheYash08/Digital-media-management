import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CalendarDays, LogOut, CheckCircle2, RotateCcw, Search, User, HardDrive, Plug, MessageSquare } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { formatRelativeTime } from '../../utils/formatters';
import { roleLabel } from '../../utils/roles';
import BrandMark from './BrandMark';
import Avatar from './Avatar';
import ThemeMenu from './ThemeMenu';
import { useTheme } from '../../utils/theme';
import { DropMenu } from '../ui/menu';

const NOTICE_ICON = { CHANGES_REQUESTED: [RotateCcw, 'text-bad'], TASK_APPROVED: [CheckCircle2, 'text-ok'], MENTION: [MessageSquare, 'text-purple'], CALENDAR_ANSWER: [CalendarDays, 'text-purple'] };

const Notices = () => {
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc); };
  }, [open]);

  const go = (n) => {
    markAsRead(n.id);
    setOpen(false);
    // Review notifications open the video; task ones open the task.
    if (n.link && n.link.startsWith('/')) navigate(n.link);
    else if (n.taskId) navigate(`/tasks?taskId=${n.taskId}`);
  };

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="btn-icon relative"
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}>
        <Bell className="w-[19px] h-[19px]" />
        {unreadCount > 0 && (
          <span className="num absolute top-0.5 right-0 h-[17px] min-w-[17px] px-1 rounded-full bg-purple text-white text-tiny leading-[17px] font-semibold ring-2 ring-page text-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="menu absolute right-0 top-full mt-1.5 z-50 w-[min(380px,calc(100vw-32px))] max-sm:fixed max-sm:right-4 max-sm:top-14" style={{ transformOrigin: 'top right' }}>
          <div className="flex items-center justify-between pl-2.5 pr-1 h-10">
            <h2 className="text-read font-semibold">Notifications</h2>
            {unreadCount > 0 && <button type="button" onClick={markAllAsRead} className="btn-quiet btn-sm">Mark all read</button>}
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {notifications.length === 0 && <p className="px-3 py-8 text-center text-body text-mute">You’re all caught up.</p>}
            {notifications.slice(0, 7).map((n) => {
              const [Icon, tint] = NOTICE_ICON[n.type] || [Bell, 'text-mute'];
              return (
                <button key={n.id} type="button" onClick={() => go(n)} className="w-full flex items-start gap-3 px-2.5 py-2.5 rounded-lg text-left hover:bg-mist">
                  <Icon className={`w-[18px] h-[18px] mt-0.5 shrink-0 ${tint}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-body ${n.read ? 'text-mute' : 'text-ink font-semibold'}`}>{n.title}</span>
                    <span className="block text-small text-mute line-clamp-2">{n.message}</span>
                    <span className="block text-tiny text-faint mt-0.5">{formatRelativeTime(n.createdAt)}</span>
                  </span>
                  {!n.read && <span className="w-2 h-2 rounded-full bg-purple mt-2 shrink-0"><span className="sr-only">Unread</span></span>}
                </button>
              );
            })}
          </div>
          <button type="button" onClick={() => { setOpen(false); navigate('/notifications'); }} className="btn-quiet btn-sm w-full mt-1">See all</button>
        </div>
      )}
    </div>
  );
};

export const Header = () => {
  const { user, logout, isOwner } = useAuth();
  const { night } = useTheme();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false); // phones: the field opens over the header
  const input = useRef(null);
  const navigate = useNavigate();

  // Ctrl+K jumps to search from anywhere.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearching(true);
        requestAnimationFrame(() => input.current?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(false);
    input.current?.blur();
    navigate(`/tasks?search=${encodeURIComponent(query.trim())}`);
  };

  return (
    <header className="sticky top-0 z-30 h-14 bg-page border-b border-line px-4 lg:px-6 flex items-center gap-2 select-none">
      <button type="button" className="lg:hidden flex items-center gap-2 h-11" onClick={() => navigate('/dashboard')} aria-label="Velnox home">
        <BrandMark size={25} tone={night ? 'light' : 'dark'} />
        <span className="font-semibold text-section tracking-[-0.03em]">Velnox</span>
      </button>

      <form onSubmit={submit} role="search"
        className={`relative md:block md:w-[min(420px,40vw)] ${searching ? 'max-md:absolute max-md:inset-x-3 max-md:z-10 max-md:bg-page' : 'max-md:hidden'}`}>
        <Search className="w-4 h-4 text-mute absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
        <input ref={input} type="search" value={query} onChange={(e) => setQuery(e.target.value)} onBlur={() => setSearching(false)}
          onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur(); }}
          placeholder="Search tasks" aria-label="Search tasks"
          className="w-full h-9 max-md:h-11 max-md:text-base pl-10 pr-16 rounded-full bg-mist text-body outline-none border border-transparent focus:bg-page focus:border-purple transition-colors [&::-webkit-search-cancel-button]:hidden" />
        <kbd className="max-md:hidden absolute right-3.5 top-1/2 -translate-y-1/2 font-sans text-tiny text-faint pointer-events-none">Ctrl K</kbd>
      </form>

      <div className="ml-auto flex items-center gap-1">
        <button type="button" className="btn-icon md:hidden" aria-label="Search" onClick={() => { setSearching(true); requestAnimationFrame(() => input.current?.focus()); }}>
          <Search className="w-[19px] h-[19px]" />
        </button>
        <ThemeMenu />
        <Notices />
        <DropMenu
          label="Your account"
          width="w-60"
          className="ml-1"
          trigger={<button type="button" aria-label={`Your account, ${user?.name}`} className="rounded-full min-w-9 min-h-9 inline-flex items-center justify-center"><Avatar name={user?.name} src={user?.avatarUrl} size={32} /></button>}
          items={[
            { label: user?.name || 'Profile', hint: roleLabel(user?.role), icon: User, onClick: () => navigate('/profile') },
            isOwner && { label: 'Storage', icon: HardDrive, onClick: () => navigate('/storage') },
            isOwner && { label: 'Integrations', icon: Plug, onClick: () => navigate('/settings/integrations') },
            'line',
            { label: 'Sign out', icon: LogOut, onClick: logout }
          ]}
        />
      </div>
    </header>
  );
};

export default Header;
