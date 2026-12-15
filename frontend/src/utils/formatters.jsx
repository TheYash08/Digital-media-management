import React from 'react';
import { format, isToday, isTomorrow, isPast, formatDistanceToNow } from 'date-fns';

// Status chips: a coloured dot plus a mono label, like a tally light on a slate.
export const TASK_STATUSES = {
  NOT_STARTED: {
    key: 'not_started',
    label: 'Not Started',
    badgeClass: 'bg-[#EEE9DE] text-[#575043] border-transparent',
    dotClass: 'bg-[#A29A89]'
  },
  IN_PROGRESS: {
    key: 'in_progress',
    label: 'In Progress',
    badgeClass: 'bg-[#E4ECFA] text-[#1F4AA8] border-transparent',
    dotClass: 'bg-[#2C5FD3]'
  },
  SHARED_FOR_APPROVAL: {
    key: 'shared_for_approval',
    label: 'For Approval',
    badgeClass: 'bg-[#FBEFD5] text-[#8A5A08] border-transparent',
    dotClass: 'bg-[#D99A16]'
  },
  CHANGES_REQUESTED: {
    key: 'changes_requested',
    label: 'Changes Requested',
    badgeClass: 'bg-[#FCE6DB] text-[#A8300F] border-transparent',
    dotClass: 'bg-[#E5461C]'
  },
  FINISHED: {
    key: 'finished',
    label: 'Finished',
    badgeClass: 'bg-[#E2F0E6] text-[#22663E] border-transparent',
    dotClass: 'bg-[#2F8A55]'
  }
};

export const TASK_URGENCIES = {
  LOW: {
    key: 'low',
    label: 'Low',
    shortLabel: 'LOW',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-600',
    textColor: 'text-emerald-700'
  },
  MEDIUM: {
    key: 'medium',
    label: 'Medium',
    shortLabel: 'MEDIUM',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-500',
    textColor: 'text-amber-700'
  },
  HIGH: {
    key: 'high',
    label: 'High',
    shortLabel: 'HIGH',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-600',
    textColor: 'text-rose-700'
  }
};

export const DEPARTMENTS = {
  video_editing: {
    key: 'video_editing',
    label: 'Video Editing',
    icon: 'Film',
    color: '#2C5FD3'
  },
  graphic_design: {
    key: 'graphic_design',
    label: 'Graphic Design',
    icon: 'Palette',
    color: '#3D372D'
  },
  motion_graphics: {
    key: 'motion_graphics',
    label: 'Motion Graphics',
    icon: 'Sparkles',
    color: '#E5461C'
  },
  management: {
    key: 'management',
    label: 'Management',
    icon: 'Briefcase',
    color: '#17140F'
  }
};

export const getStatusConfig = (status) => {
  if (!status) return TASK_STATUSES.NOT_STARTED;
  const match = Object.values(TASK_STATUSES).find(s => s.key === status.toLowerCase());
  return match || TASK_STATUSES.NOT_STARTED;
};

export const getUrgencyConfig = (urgency) => {
  if (!urgency) return TASK_URGENCIES.MEDIUM;
  const match = Object.values(TASK_URGENCIES).find(u => u.key === urgency.toLowerCase());
  return match || TASK_URGENCIES.MEDIUM;
};

export const formatStatusBadge = (status) => {
  const config = getStatusConfig(status);
  return (
    <span className={`inline-flex items-center gap-1.5 pl-1.5 pr-2 py-[3px] rounded-md font-mono text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap ${config.badgeClass}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dotClass}`} />
      {config.label}
    </span>
  );
};

// Only urgent work gets a flag; everything else is normal and shows nothing.
export const formatUrgencyDot = (urgency) => {
  if (urgency !== 'high') return null;
  return (
    <span className="inline-flex items-center px-1.5 py-px rounded font-mono text-[9.5px] font-medium uppercase tracking-[0.08em] bg-signal-50 text-signal-700">
      Urgent
    </span>
  );
};

export const formatDeadline = (deadlineStr, status) => {
  if (!deadlineStr) return { text: 'No Deadline', isOverdue: false, urgencyLevel: 'normal' };

  const deadlineDate = new Date(deadlineStr);
  const now = new Date();
  const isFinished = status === 'finished';

  if (isNaN(deadlineDate.getTime())) {
    return { text: deadlineStr, isOverdue: false, urgencyLevel: 'normal' };
  }

  const isPastDeadline = isPast(deadlineDate) && !isToday(deadlineDate);

  if (!isFinished && isPastDeadline) {
    return {
      text: `Overdue by ${formatDistanceToNow(deadlineDate)}`,
      formattedDate: format(deadlineDate, 'MMM d, yyyy'),
      isOverdue: true,
      urgencyLevel: 'critical',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 font-semibold'
    };
  }

  if (isToday(deadlineDate)) {
    return {
      text: `Due Today (${format(deadlineDate, 'h:mm a')})`,
      formattedDate: format(deadlineDate, 'MMM d, yyyy'),
      isOverdue: false,
      urgencyLevel: 'warning',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 font-medium'
    };
  }

  if (isTomorrow(deadlineDate)) {
    return {
      text: 'Due Tomorrow',
      formattedDate: format(deadlineDate, 'MMM d, yyyy'),
      isOverdue: false,
      urgencyLevel: 'warning',
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200'
    };
  }

  return {
    text: `Due ${format(deadlineDate, 'MMM d, yyyy')}`,
    formattedDate: format(deadlineDate, 'MMM d, yyyy'),
    isOverdue: false,
    urgencyLevel: 'normal',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200'
  };
};

export const formatDateTime = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return format(date, 'MMM d, yyyy • h:mm a');
};

export const formatRelativeTime = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return `${formatDistanceToNow(date, { addSuffix: true })}`;
};
