import React from 'react';
import { format, isToday, isTomorrow, isPast, formatDistanceToNow } from 'date-fns';

export const TASK_STATUSES = {
  NOT_STARTED: {
    key: 'not_started',
    label: 'Not Started',
    badgeClass: 'bg-[#F3F4F6] text-[#374151] border-[#E5E7EB]',
    dotClass: 'bg-gray-400'
  },
  IN_PROGRESS: {
    key: 'in_progress',
    label: 'In Progress',
    badgeClass: 'bg-[#F3E8FF] text-[#4C1D95] border-[#E9D5FF]',
    dotClass: 'bg-[#4C1D95]'
  },
  SHARED_FOR_APPROVAL: {
    key: 'shared_for_approval',
    label: 'For Approval',
    badgeClass: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
    dotClass: 'bg-[#D97706]'
  },
  CHANGES_REQUESTED: {
    key: 'changes_requested',
    label: 'Changes Requested',
    badgeClass: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
    dotClass: 'bg-[#DC2626]'
  },
  FINISHED: {
    key: 'finished',
    label: 'Finished',
    badgeClass: 'bg-[#D1FAE5] text-[#065F46] border-[#A7F3D0]',
    dotClass: 'bg-[#059669]'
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
    color: '#4C1D95'
  },
  graphic_design: {
    key: 'graphic_design',
    label: 'Graphic Design',
    icon: 'Palette',
    color: '#7C3AED'
  },
  motion_graphics: {
    key: 'motion_graphics',
    label: 'Motion Graphics',
    icon: 'Sparkles',
    color: '#A78BFA'
  },
  management: {
    key: 'management',
    label: 'Management',
    icon: 'Briefcase',
    color: '#1E293B'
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
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${config.badgeClass}`}>
      {config.label}
    </span>
  );
};

export const formatUrgencyDot = (urgency) => {
  const config = getUrgencyConfig(urgency);
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111]">
      <span className={`w-1.5 h-1.5 rounded-full ${config.dotClass}`} />
      <span>{config.shortLabel}</span>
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
