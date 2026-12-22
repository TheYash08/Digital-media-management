import React from 'react';
import { format, isToday, isTomorrow, isPast, formatDistanceToNow } from 'date-fns';

// Where a task is on its way from brief to approved. The mark fills up as the
// work moves on, so the word and the shape say the same thing.
export const TASK_STATUSES = {
  NOT_STARTED: { key: 'not_started', label: 'Not started', step: 0, badgeClass: 'text-mute', dotClass: 'bg-gray-400' },
  IN_PROGRESS: { key: 'in_progress', label: 'In progress', step: 1, badgeClass: 'text-ink', dotClass: 'bg-purple' },
  SHARED_FOR_APPROVAL: { key: 'shared_for_approval', label: 'Needs approval', step: 2, badgeClass: 'text-purple-deep', dotClass: 'bg-purple' },
  CHANGES_REQUESTED: { key: 'changes_requested', label: 'Changes asked', step: 1, badgeClass: 'text-bad', dotClass: 'bg-bad' },
  FINISHED: { key: 'finished', label: 'Approved', step: 3, badgeClass: 'text-ok', dotClass: 'bg-ok' }
};

export const StatusMark = ({ status, size = 16, className = '' }) => {
  const s = getStatusConfig(status);
  const common = { width: size, height: size, viewBox: '0 0 16 16', className: `shrink-0 ${className}`, 'aria-hidden': true };
  if (s.key === 'finished') return <svg {...common}><circle cx="8" cy="8" r="7.5" fill="#16704A" /><path d="m4.8 8.2 2.2 2.2 4.2-4.6" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (s.key === 'changes_requested') return <svg {...common}><circle cx="8" cy="8" r="7.5" fill="#B4232E" /><path d="M5.2 5.2v2.6h2.6M5.4 7.6A3.2 3.2 0 1 1 6 10.4" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (s.key === 'not_started') return <svg {...common}><circle cx="8" cy="8" r="6.6" fill="none" stroke="#928DA5" strokeWidth="1.6" strokeDasharray="2.6 2" /></svg>;
  // In progress is half full; needs approval is all but the last quarter.
  const wedge = s.key === 'in_progress' ? 'M8 8V3.6a4.4 4.4 0 0 1 0 8.8Z' : 'M8 8V3.6A4.4 4.4 0 1 1 3.6 8Z';
  return <svg {...common}><circle cx="8" cy="8" r="6.7" fill="none" stroke="#7C3AED" strokeWidth="1.6" /><path d={wedge} fill="#7C3AED" /></svg>;
};

export const TASK_URGENCIES = {
  LOW: {
    key: 'low',
    label: 'Low',
    shortLabel: 'LOW',
    badgeClass: 'bg-ok-soft text-ok border-ok/25',
    dotClass: 'bg-ok',
    textColor: 'text-ok'
  },
  MEDIUM: {
    key: 'medium',
    label: 'Medium',
    shortLabel: 'MEDIUM',
    badgeClass: 'bg-warn-soft text-warn border-warn/25',
    dotClass: 'bg-warn',
    textColor: 'text-warn'
  },
  HIGH: {
    key: 'high',
    label: 'High',
    shortLabel: 'HIGH',
    badgeClass: 'bg-bad-soft text-bad border-bad/25',
    dotClass: 'bg-bad',
    textColor: 'text-bad'
  }
};

export const DEPARTMENTS = {
  video_editing: {
    key: 'video_editing',
    label: 'Video Editing',
    icon: 'Film',
    color: '#5B21B6'
  },
  graphic_design: {
    key: 'graphic_design',
    label: 'Graphic Design',
    icon: 'Palette',
    color: '#221F2E'
  },
  motion_graphics: {
    key: 'motion_graphics',
    label: 'Motion Graphics',
    icon: 'Sparkles',
    color: '#7C3AED'
  },
  management: {
    key: 'management',
    label: 'Management',
    icon: 'Briefcase',
    color: '#0B0A10'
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
    <span className={`inline-flex items-center gap-1.5 text-small font-semibold whitespace-nowrap ${config.badgeClass}`}>
      <StatusMark status={status} size={14} />
      {config.label}
    </span>
  );
};

// Only urgent work gets a flag; everything else is normal and shows nothing.
export const formatUrgencyDot = (urgency) => {
  if (urgency !== 'high') return null;
  return <span className="inline-flex items-center px-1.5 rounded text-tiny font-semibold bg-ink text-white">Urgent</span>;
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
      badgeClass: 'bg-bad-soft text-bad border-bad/25 font-semibold'
    };
  }

  if (isToday(deadlineDate)) {
    return {
      text: `Due Today (${format(deadlineDate, 'h:mm a')})`,
      formattedDate: format(deadlineDate, 'MMM d, yyyy'),
      isOverdue: false,
      urgencyLevel: 'warning',
      badgeClass: 'bg-warn-soft text-warn border-warn/25 font-semibold'
    };
  }

  if (isTomorrow(deadlineDate)) {
    return {
      text: 'Due Tomorrow',
      formattedDate: format(deadlineDate, 'MMM d, yyyy'),
      isOverdue: false,
      urgencyLevel: 'warning',
      badgeClass: 'bg-warn-soft text-warn border-warn/25'
    };
  }

  return {
    text: `Due ${format(deadlineDate, 'MMM d, yyyy')}`,
    formattedDate: format(deadlineDate, 'MMM d, yyyy'),
    isOverdue: false,
    urgencyLevel: 'normal',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200'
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
