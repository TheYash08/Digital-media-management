import React from 'react';
import { Inbox, Plus } from 'lucide-react';

export const EmptyState = ({
  icon: Icon = Inbox,
  title = 'No tasks found',
  description = 'Tasks matching your filters will appear here.',
  actionLabel,
  onAction
}) => {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center bg-white rounded-md border border-dashed border-[#E5E7EB]">
      <div className="w-10 h-10 rounded bg-[#F3E8FF] flex items-center justify-center mb-3 text-brand-dark">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="text-xs font-semibold text-[#111111] mb-1">{title}</h3>
      <p className="text-xs text-[#6B7280] max-w-sm mb-4">{description}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-dark hover:bg-brand-darker text-white text-xs font-medium rounded transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
};

export default EmptyState;
