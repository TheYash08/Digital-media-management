import { format, isPast, isToday, isTomorrow, isThisYear, differenceInCalendarDays } from 'date-fns';

// When a task is due, in words people use.
export const dueOf = (task) => {
  if (!task.deadline) return { text: 'No date', late: false };
  const d = new Date(task.deadline);
  const date = format(d, isThisYear(d) ? 'd MMM' : 'd MMM yyyy');
  if (task.status === 'finished') return { text: date, late: false };
  if (isToday(d)) return { text: 'Today', late: false, today: true };
  if (isTomorrow(d)) return { text: 'Tomorrow', late: false };
  return { text: date, late: isPast(d) };
};

const GROUPS = [
  ['late', 'Late'], ['today', 'Today'], ['week', 'Next 7 days'], ['later', 'Later'], ['none', 'No date'], ['done', 'Approved']
];
const groupOf = (task) => {
  if (task.status === 'finished') return 'done';
  if (!task.deadline) return 'none';
  const d = new Date(task.deadline);
  if (isToday(d)) return 'today';
  if (isPast(d)) return 'late';
  return differenceInCalendarDays(d, new Date()) <= 7 ? 'week' : 'later';
};

export const groupTasks = (tasks) => {
  const by = {};
  tasks.forEach((t) => { (by[groupOf(t)] ||= []).push(t); });
  const at = (t) => new Date(t.deadline || 8.64e15).getTime();
  Object.entries(by).forEach(([id, list]) => list.sort((a, b) => (id === 'done' ? at(b) - at(a) : at(a) - at(b))));
  return GROUPS.filter(([id]) => by[id]).map(([id, label]) => ({ id, label, tasks: by[id] }));
};

// The board by person: names A to Z, work without a person first. In each
// column, what needs attention comes first and approved work last.
const PERSON_ORDER = ['changes_requested', 'shared_for_approval', 'in_progress', 'not_started', 'finished'];
export const groupByPerson = (tasks, people) => {
  const by = new Map();
  tasks.forEach((t) => {
    const id = !t.assignedTo ? 'nobody' : people.has(t.assignedTo) ? t.assignedTo : 'former';
    by.set(id, [...(by.get(id) || []), t]);
  });
  const at = (t) => new Date(t.deadline || 8.64e15).getTime();
  const place = { nobody: 0, former: 2 };
  return [...by].map(([id, list]) => ({
    id,
    person: people.get(id) || null,
    label: people.get(id)?.name || (id === 'nobody' ? 'Nobody yet' : 'Former members'),
    tasks: list.sort((a, b) => PERSON_ORDER.indexOf(a.status) - PERSON_ORDER.indexOf(b.status) || at(a) - at(b))
  })).sort((a, b) => (place[a.id] ?? 1) - (place[b.id] ?? 1) || a.label.localeCompare(b.label));
};

// What someone should pick up next: fixes first, then what they already
// started, then the soonest date.
export const nextTask = (tasks) => {
  const rank = { changes_requested: 0, in_progress: 1, not_started: 2 };
  return tasks.filter((t) => t.status in rank).sort((a, b) => rank[a.status] - rank[b.status]
    || new Date(a.deadline || 8.64e15) - new Date(b.deadline || 8.64e15))[0] || null;
};
