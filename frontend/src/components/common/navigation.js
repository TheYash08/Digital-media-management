import { Home, CircleCheckBig, Building2, Clapperboard, FolderClosed, UsersRound, IndianRupee, CalendarCheck, CalendarDays } from 'lucide-react';

// What each person sees in the sidebar and the phone bar: at most eight places. Route guards in App.jsx decide access; this only decides links.
export const navFor = ({ isOwner, isManager }) => {
  const lead = isOwner || isManager;
  return [
    lead && { label: 'Home', to: '/dashboard', icon: Home, match: ['/dashboard'] },
    { label: lead ? 'Tasks' : 'My tasks', to: '/tasks', icon: CircleCheckBig, match: ['/tasks'] },
    lead && { label: 'Calendar', to: '/calendar', icon: CalendarDays, match: ['/calendar'] },
    isOwner && { label: 'Clients', to: '/clients', icon: Building2, match: ['/clients'] },
    { label: 'Reviews', to: '/reviews', icon: Clapperboard, match: ['/reviews'] },
    { label: 'Files', to: '/files', icon: FolderClosed, match: ['/files'] },
    lead
      ? { label: 'People', to: '/team', icon: UsersRound, match: ['/team', '/attendance'] }
      : { label: 'Attendance', to: '/attendance', icon: CalendarCheck, match: ['/attendance'] },
    isOwner && { label: 'Money', to: '/finance', icon: IndianRupee, match: ['/finance', '/payroll'] }
  ].filter(Boolean);
};

export const isHere = (item, pathname) => item.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));

// Files and Reviews use the full width. Inside a client or a
// project the main sidebar folds to icons, so its folders get the room.
export const isMedia = (pathname) => /^\/(files|reviews)(\/|$)/.test(pathname);
export const isInside = ({ pathname, search }) => /^\/reviews\/./.test(pathname)
  || (pathname === '/files' && /[?&](client|folder)=/.test(search));

// The tabs across the top of People and Money. Each is a real address.
export const sectionTabs = ({ pathname, search, isOwner, isManager }) => {
  const tab = new URLSearchParams(search).get('tab');
  if (pathname === '/team' || pathname === '/attendance') {
    const at = pathname === '/team' ? 'team' : ['leave', 'calendar'].includes(tab) ? tab : 'attendance';
    return {
      label: 'People', at,
      tabs: [
        (isOwner || isManager) && { id: 'team', label: 'Team', to: '/team' },
        { id: 'attendance', label: 'Attendance', to: '/attendance' },
        { id: 'leave', label: 'Leave', to: '/attendance?tab=leave' },
        { id: 'calendar', label: 'Holidays', to: '/attendance?tab=calendar' }
      ].filter(Boolean)
    };
  }
  if (isOwner && (pathname === '/finance' || pathname === '/payroll')) {
    return {
      label: 'Money', at: pathname === '/payroll' ? 'payroll' : tab === 'expenses' ? 'expenses' : 'overview',
      tabs: [
        { id: 'overview', label: 'Overview', to: '/finance' },
        { id: 'expenses', label: 'Expenses', to: '/finance?tab=expenses' },
        { id: 'payroll', label: 'Payroll', to: '/payroll' }
      ]
    };
  }
  return null;
};
