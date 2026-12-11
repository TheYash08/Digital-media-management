// Date sorting for task lists, shared by the Tasks page and the employee dashboard.

export const TASK_SORT_OPTIONS = [
  { value: 'newest', label: 'Newest added' },
  { value: 'oldest', label: 'Oldest added' },
  { value: 'due_soon', label: 'Due date: soonest' },
  { value: 'due_late', label: 'Due date: latest' }
];

export const DEFAULT_TASK_SORT = 'newest';

export const isValidTaskSort = (value) => TASK_SORT_OPTIONS.some((o) => o.value === value);

const time = (value) => {
  const t = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};

// Returns a new, sorted array. Tasks without a date always go last, and ties keep
// a stable order (newest added first) so the list doesn't jump around.
export const sortTasks = (tasks, sortBy = DEFAULT_TASK_SORT) => {
  const byDeadline = sortBy === 'due_soon' || sortBy === 'due_late';
  const direction = sortBy === 'oldest' || sortBy === 'due_soon' ? 1 : -1;

  return [...tasks].sort((a, b) => {
    const ta = time(byDeadline ? a.deadline : a.createdAt);
    const tb = time(byDeadline ? b.deadline : b.createdAt);
    if (ta === null && tb === null) return 0;
    if (ta === null) return 1;
    if (tb === null) return -1;
    if (ta !== tb) return (ta - tb) * direction;
    return (time(b.createdAt) || 0) - (time(a.createdAt) || 0);
  });
};

const STORAGE_KEY = 'obsidian_task_sort';

export const loadSavedTaskSort = () => {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return isValidTaskSort(saved) ? saved : DEFAULT_TASK_SORT;
  } catch {
    return DEFAULT_TASK_SORT;
  }
};

export const saveTaskSort = (value) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Storage can be unavailable (private mode); sorting still works for this visit.
  }
};
