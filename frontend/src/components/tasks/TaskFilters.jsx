import React from 'react';
import { Search, X, LayoutGrid, List } from 'lucide-react';
import { TASK_STATUSES, TASK_URGENCIES, DEPARTMENTS } from '../../utils/formatters';
import TaskDateFilter from './TaskDateFilter';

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
  const hasActiveFilters = search || statusFilter || urgencyFilter || typeFilter || dateDay || clientFilter;

  return (
    <div className="bg-white p-3 rounded-md border border-[#E5E7EB] space-y-2.5">
      
      {/* Top Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        
        {/* Search input */}
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, descriptions, keywords..."
            className="w-full text-xs pl-8 pr-7 py-1.5 bg-[#F7F7F8] border border-[#E5E7EB] rounded focus:outline-none focus:border-brand-dark focus:bg-white text-[#111111] transition"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#111111]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Horizontal Filters */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs py-1.5 px-2.5 bg-white border border-[#E5E7EB] rounded focus:outline-none focus:border-brand-dark text-[#111111]"
          >
            <option value="">All Statuses</option>
            {Object.values(TASK_STATUSES).map(s => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>

          {/* Urgency Filter */}
          <select
            value={urgencyFilter}
            onChange={(e) => setUrgencyFilter(e.target.value)}
            className="text-xs py-1.5 px-2.5 bg-white border border-[#E5E7EB] rounded focus:outline-none focus:border-brand-dark text-[#111111]"
          >
            <option value="">All Urgencies</option>
            {Object.values(TASK_URGENCIES).map(u => (
              <option key={u.key} value={u.key}>{u.label}</option>
            ))}
          </select>

          {/* Department Filter */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="text-xs py-1.5 px-2.5 bg-white border border-[#E5E7EB] rounded focus:outline-none focus:border-brand-dark text-[#111111]"
          >
            <option value="">All Departments</option>
            <option value="video_editing">Video Editing</option>
            <option value="graphic_design">Graphic Design</option>
            <option value="motion_graphics">Motion Graphics</option>
          </select>

          {setClientFilter && (
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              aria-label="Filter by client"
              className="text-xs py-1.5 px-2.5 bg-white border border-[#E5E7EB] rounded focus:outline-none focus:border-brand-dark text-[#111111]"
            >
              <option value="">All Clients</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              <option value="none">No client (internal)</option>
            </select>
          )}

          {setDateDay && (
            <TaskDateFilter day={dateDay} onDayChange={setDateDay} field={dateField} onFieldChange={setDateField} />
          )}

          {hasActiveFilters && (
            <button
              onClick={onReset}
              className="flex items-center gap-1 text-xs text-red-600 hover:text-red-700 font-medium px-2 py-1 hover:bg-red-50 rounded"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}

          {/* View Mode Switcher */}
          {setViewMode && (
            <div className="flex items-center border border-[#E5E7EB] rounded bg-[#F7F7F8] p-0.5 ml-auto sm:ml-0">
              <button
                onClick={() => setViewMode('table')}
                className={`p-1 rounded text-xs ${
                  viewMode === 'table' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#6B7280] hover:text-[#111111]'
                }`}
                title="Table View"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1 rounded text-xs ${
                  viewMode === 'grid' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#6B7280] hover:text-[#111111]'
                }`}
                title="Card View"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

      </div>

    </div>
  );
};

export default TaskFilters;
