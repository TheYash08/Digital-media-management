import React from 'react';
import { CalendarDays, X } from 'lucide-react';
import { DATE_FIELDS } from '../../utils/taskDateFilter';

// Pick a day on the calendar to see only the tasks due (or added) that day.
export const TaskDateFilter = ({ day, onDayChange, field, onFieldChange }) => (
  <div className="inline-flex items-center rounded-lg border border-line bg-card text-[12.5px] focus-within:border-ink/50">
    <select
      value={field}
      onChange={(e) => onFieldChange(e.target.value)}
      aria-label="Which date to filter by"
      className="py-[7px] pl-2.5 pr-1 bg-transparent border-r border-[#E3DCCD] text-[#6F6758] focus:outline-none"
    >
      {DATE_FIELDS.map((f) => (
        <option key={f.value} value={f.value}>{f.label}</option>
      ))}
    </select>
    <label className="relative inline-flex items-center">
      <CalendarDays className="w-3.5 h-3.5 text-[#6F6758] absolute left-2 pointer-events-none" />
      <input
        type="date"
        value={day}
        onChange={(e) => onDayChange(e.target.value)}
        aria-label="Show tasks for this date"
        className={`py-[7px] pl-7 pr-2 bg-transparent focus:outline-none ${day ? 'text-[#17140F]' : 'text-[#A29A89]'}`}
      />
    </label>
    {day && (
      <button
        type="button"
        onClick={() => onDayChange('')}
        aria-label="Clear date"
        title="Clear date"
        className="px-1.5 text-[#6F6758] hover:text-red-600"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    )}
  </div>
);

export default TaskDateFilter;
