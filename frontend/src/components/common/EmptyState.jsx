import React from 'react';
import { Inbox, Plus } from 'lucide-react';

export const EmptyState = ({ icon: Icon = Inbox, title = 'No tasks found', description, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
    <Icon className="w-7 h-7 text-purple" strokeWidth={1.6} aria-hidden="true" />
    <h3 className="mt-3 text-section font-semibold text-ink">{title}</h3>
    {description && <p className="mt-1 text-body text-mute max-w-sm">{description}</p>}
    {actionLabel && onAction && (
      <button type="button" onClick={onAction} className="btn-ink mt-5"><Plus className="w-4 h-4" /> {actionLabel}</button>
    )}
  </div>
);

export default EmptyState;
