import React from 'react';
import { CalendarDays, X } from 'lucide-react';
import { DATE_FIELDS } from '../../utils/taskDateFilter';

// Pick a day on the calendar to see only the tasks due (or added) that day.
export const TaskDateFilter = ({ day, onDayChange, field, onFieldChange }) => (
  <div className="inline-flex items-center rounded border border-[#E5E7EB] bg-white text-xs focus-within:border-brand-dark">
    <select
      value={field}
      onChange={(e) => onFieldChange(e.target.value)}
      aria-label="Which date to filter by"
      className="py-1.5 pl-2 pr-1 bg-transparent border-r border-[#E5E7EB] text-[#6B7280] focus:outline-none"
    >
      {DATE_FIELDS.map((f) => (
        <option key={f.value} value={f.value}>{f.label}</option>
      ))}
    </select>
    <label className="relative inline-flex items-center">
      <CalendarDays className="w-3.5 h-3.5 text-[#6B7280] absolute left-2 pointer-events-none" />
      <input
        type="date"
        value={day}
        onChange={(e) => onDayChange(e.target.value)}
        aria-label="Show tasks for this date"
        className={`py-1.5 pl-7 pr-2 bg-transparent focus:outline-none ${day ? 'text-[#111111]' : 'text-[#9CA3AF]'}`}
      />
    </label>
    {day && (
      <button
        type="button"
        onClick={() => onDayChange('')}
        aria-label="Clear date"
        title="Clear date"
        className="px-1.5 text-[#6B7280] hover:text-red-600"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    )}
  </div>
);

export default TaskDateFilter;
