import api from './api';

// Fired after a timer starts or stops, so every timer on screen refreshes.
export const TIMER_EVENT = 'velnox:timer';

export const timeService = {
  running: () => api.get('/time/running'),
  start: (taskId) => api.post(`/time/tasks/${taskId}/start`, {}),
  stop: (note) => api.post('/time/stop', { note }),
  log: (taskId, data) => api.post(`/time/tasks/${taskId}/entries`, data),
  entries: (taskId) => api.get(`/time/tasks/${taskId}/entries`),
  // You did something in the app, so your running timer isn't forgotten.
  active: () => api.post('/time/activity', {}),
  // The answer about a timer that was stopped for you.
  keep: (id) => api.patch(`/time/entries/${id}`, { keep: true }),
  setMinutes: (id, minutes) => api.patch(`/time/entries/${id}`, { minutes }),
  remove: (id) => api.delete(`/time/entries/${id}`),
  settings: () => api.get('/time/settings'),
  saveSettings: (data) => api.put('/time/settings', data),
  summary: (month) => api.get('/time/summary', { month })
};

// 95 -> "1h 35m", 40 -> "40m", 0 -> "0m"
export const formatMinutes = (m) => {
  const n = Math.max(0, Math.round(Number(m) || 0));
  const h = Math.floor(n / 60);
  return h ? `${h}h ${n % 60}m` : `${n}m`;
};

export default timeService;
