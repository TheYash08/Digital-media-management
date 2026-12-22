import React from 'react';
import { AlertCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { monthKey, monthLabel, shiftMonth } from '../../services/peopleService';

// Small parts shared by People, Money and Clients.

export const MonthNav = ({ month, onChange }) => (
  <div className="flex items-center gap-1 -ml-2">
    <button type="button" onClick={() => onChange(shiftMonth(month, -1))} className="btn-icon" aria-label="Previous month"><ChevronLeft className="w-5 h-5" /></button>
    <button type="button" onClick={() => onChange(shiftMonth(month, 1))} disabled={month >= monthKey()} className="btn-icon" aria-label="Next month"><ChevronRight className="w-5 h-5" /></button>
    <h1 className="page-title ml-1" aria-live="polite">{monthLabel(month)}</h1>
  </div>
);

export const Card = ({ title, note, action, className, children, as: Tag = 'section', ...rest }) => (
  <Tag className={cn('rounded-2xl bg-ink-2 border border-line p-4 sm:p-6', className)} {...rest}>
    {(title || action) && (
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-section font-semibold text-ink">{title}</h2>
          {note && <p className="mt-0.5 text-body text-mute max-w-[60ch]">{note}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    )}
    {children}
  </Tag>
);

export const Problem = ({ message, onRetry }) => (
  <div role="alert" className="rounded-xl border border-bad/30 bg-bad-soft px-4 py-3 flex flex-wrap items-center gap-3 text-body text-ink">
    <AlertCircle className="w-4 h-4 text-bad" aria-hidden="true" /><span className="flex-1">{message}</span>
    {onRetry && <button type="button" onClick={onRetry} className="btn-line btn-sm">Try again</button>}
  </div>
);

export const Waiting = ({ rows = 3, className }) => (
  <div className={cn('space-y-4 animate-pulse', className)} role="status" aria-label="Loading">
    {[...Array(rows)].map((_, i) => <div key={i} className={cn('rounded-2xl bg-ink-2', i ? 'h-44' : 'h-28')} />)}
  </div>
);

export const Field = ({ id, label, optional, hint, children, className }) => (
  <div className={className}>
    <label htmlFor={id} className="block text-body font-semibold mb-1.5">{label}{optional && <span className="font-normal text-mute"> Optional</span>}</label>
    {children}
    {hint && <p className="mt-1.5 text-small text-mute">{hint}</p>}
  </div>
);

const TONES = { ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', purple: 'bg-purple-soft text-purple-deep', plain: 'bg-mist text-mute' };
export const Tag = ({ tone = 'plain', icon: Icon, children, className }) => (
  <span className={cn('inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-small font-semibold whitespace-nowrap', TONES[tone], className)}>
    {Icon && <Icon className="w-3.5 h-3.5" aria-hidden="true" />}{children}
  </span>
);
