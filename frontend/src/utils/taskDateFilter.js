// "Show the tasks for this date" filtering, shared by the Tasks page and the
// employee dashboard. Dates are compared as calendar days in the viewer's time zone.
import { format } from 'date-fns';

export const DATE_FIELDS = [
  { value: 'due', label: 'Due on' },
  { value: 'added', label: 'Added on' }
];

export const isValidDateField = (value) => DATE_FIELDS.some((f) => f.value === value);

// A yyyy-MM-dd string, as a date input produces.
export const isValidDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

const dayOf = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : format(date, 'yyyy-MM-dd');
};

// Keeps the tasks whose due date (or added date) falls on `day`. No day: all tasks.
export const filterTasksByDate = (tasks, day, field = 'due') => {
  if (!isValidDay(day)) return tasks;
  return tasks.filter((t) => dayOf(field === 'added' ? t.createdAt : t.deadline) === day);
};

// "13 Dec 2026" for headings and empty states.
export const formatDay = (day) => (isValidDay(day) ? format(new Date(`${day}T00:00:00`), 'dd MMM yyyy') : '');
