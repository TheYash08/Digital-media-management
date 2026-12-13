import React from 'react';
import { format } from 'date-fns';

// Shared page heading: a mono eyebrow with today's date, a display title,
// an optional one-line note and actions on the right.
export const PageHeader = ({ eyebrow, title, note, actions, children }) => (
  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5">
    <div className="min-w-0">
      <div className="eyebrow mb-2">
        {format(new Date(), 'EEE d MMM')}
        {eyebrow && <span className="text-faint"> &nbsp;/&nbsp; </span>}
        {eyebrow}
      </div>
      <h1 className="page-title">{title}</h1>
      {note && <p className="text-[13px] text-mute mt-2 max-w-xl">{note}</p>}
      {children}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export default PageHeader;
