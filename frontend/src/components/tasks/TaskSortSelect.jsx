import React from 'react';
import { ArrowUpDown } from 'lucide-react';
import { TASK_SORT_OPTIONS } from '../../utils/taskSort';

// "Sort by" dropdown for task lists.
export const TaskSortSelect = ({ value, onChange, className = '' }) => (
  <label className={`relative inline-flex items-center ${className}`}>
    <span className="sr-only">Sort tasks by</span>
    <ArrowUpDown className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 pointer-events-none" />
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Sort tasks by"
      className="text-xs py-1.5 pl-7 pr-2.5 bg-white border border-[#E5E7EB] rounded focus:outline-none focus:border-brand-dark text-[#111111]"
    >
      {TASK_SORT_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  </label>
);

export default TaskSortSelect;
