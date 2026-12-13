import React, { useState } from 'react';
import { Search, X, LayoutGrid, List, SlidersHorizontal } from 'lucide-react';
import { TASK_STATUSES, TASK_URGENCIES } from '../../utils/formatters';
import TaskDateFilter from './TaskDateFilter';

const selectClass =
  'text-[12.5px] py-[7px] pl-2.5 pr-7 bg-card border border-line rounded-lg focus:outline-none focus:border-ink/50 text-ink cursor-pointer';

// Search, status and client are always visible. Priority, department and the
// date picker sit under "More filters" so the bar stays short.
export const TaskFilters = ({
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  urgencyFilter,
  setUrgencyFilter,
  typeFilter,
  setTypeFilter,
  viewMode,
  setViewMode,
  clients = [],
  clientFilter,
  setClientFilter,
  dateDay,
  setDateDay,
  dateField,
  setDateField,
  onReset
}) => {
  const hiddenActive = [urgencyFilter, typeFilter, dateDay].filter(Boolean).length;
  const [showMore, setShowMore] = useState(hiddenActive > 0);
  const hasActiveFilters = search || statusFilter || urgencyFilter || typeFilter || dateDay || clientFilter;

  return (
    <div className="space-y-2">
      <div className="flex flex-col md:flex-row md:items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title or brief…"
            aria-label="Search tasks"
            className="w-full text-[12.5px] pl-8 pr-8 py-[7px] bg-card border border-line rounded-lg focus:outline-none focus:border-ink/50 text-ink placeholder:text-faint"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-faint hover:text-ink"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className={selectClass}>
            <option value="">Any status</option>
            {Object.values(TASK_STATUSES).map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>

          {setClientFilter && (
            <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} aria-label="Filter by client" className={selectClass}>
              <option value="">Every client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              <option value="none">No client (internal)</option>
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            className={`inline-flex items-center gap-1.5 text-[12.5px] py-[7px] px-3 rounded-lg border transition-colors ${
              showMore || hiddenActive ? 'border-ink/40 bg-card text-ink' : 'border-line bg-card text-mute hover:text-ink'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            More filters
            {hiddenActive > 0 && <span className="num text-[10px] px-1.5 rounded bg-ink text-card">{hiddenActive}</span>}
          </button>

          {hasActiveFilters && (
            <button
              onClick={onReset}
              className="inline-flex items-center gap-1 text-[12px] text-signal-700 hover:text-signal-800 px-2 py-1.5"
            >
              <X className="w-3 h-3" />
              Clear all
            </button>
          )}

          {setViewMode && (
            <div className="flex items-center border border-line rounded-lg bg-card p-0.5 ml-auto md:ml-1" role="group" aria-label="View">
              <button
                onClick={() => setViewMode('table')}
                aria-pressed={viewMode === 'table'}
                className={`p-1.5 rounded-md ${viewMode === 'table' ? 'bg-ink text-card' : 'text-mute hover:text-ink'}`}
                title="List view"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                className={`p-1.5 rounded-md ${viewMode === 'grid' ? 'bg-ink text-card' : 'text-mute hover:text-ink'}`}
                title="Card view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {showMore && (
        <div className="flex flex-wrap items-center gap-2 p-2 rounded-lg bg-paper-2/70 border border-dashed border-line-strong">
          <span className="eyebrow px-1">Narrow down</span>
          <select value={urgencyFilter} onChange={(e) => setUrgencyFilter(e.target.value)} aria-label="Filter by priority" className={selectClass}>
            <option value="">Any priority</option>
            {Object.values(TASK_URGENCIES).map((u) => (
              <option key={u.key} value={u.key}>{u.label} priority</option>
            ))}
          </select>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by department" className={selectClass}>
            <option value="">Any department</option>
            <option value="video_editing">Video Editing</option>
            <option value="graphic_design">Graphic Design</option>
            <option value="motion_graphics">Motion Graphics</option>
          </select>
          {setDateDay && (
            <TaskDateFilter day={dateDay} onDayChange={setDateDay} field={dateField} onFieldChange={setDateField} />
          )}
        </div>
      )}
    </div>
  );
};

export default TaskFilters;
