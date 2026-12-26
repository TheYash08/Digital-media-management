import api, { request } from './api';

// The content calendar (owners and Project Leaders).
export const calendarService = {
  posts: ({ from, to, clientId }) => api.get('/calendar/posts', { from, to, clientId }),
  post: (id) => api.get(`/calendar/posts/${id}`),
  add: (data) => api.post('/calendar/posts', data),
  update: (id, data) => api.patch(`/calendar/posts/${id}`, data),
  remove: (id) => api.delete(`/calendar/posts/${id}`),
  makeTask: (id, data) => api.post(`/calendar/posts/${id}/task`, data),
  importPosts: (data) => api.post('/calendar/posts/import', data, { timeout: 60000 }),
  link: (clientId) => api.get(`/calendar/links/${clientId}`),
  makeLink: (clientId) => api.post(`/calendar/links/${clientId}`, {}),
  closeLink: (clientId) => api.delete(`/calendar/links/${clientId}`)
};

// The client's side: the link is all they need, so no sign-in goes along.
const path = (token) => `/calendar-links/${encodeURIComponent(token)}`;
export const clientCalendar = {
  month: (token, { from, to }) => request(`${path(token)}?from=${from}&to=${to}`, { method: 'GET', headers: { Authorization: '' } }),
  answer: (token, id, data) => request(`${path(token)}/posts/${encodeURIComponent(id)}/decision`, { method: 'POST', headers: { Authorization: '' }, body: JSON.stringify(data) })
};
export const calendarUrl = (token) => `${window.location.origin}/c/${token}`;

export default calendarService;
