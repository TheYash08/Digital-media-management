import api from './api';

export const userService = {
  getUsers: (params = {}) => api.get('/users', params),
  getUserById: (id) => api.get(`/users/${id}`),
  getTeam: () => api.get('/users/team'),
  createUser: (data) => api.post('/users', data),
  removeUser: (id) => api.delete(`/users/${id}`)
};

// Invite links for new team members (owner only, except getByToken).
export const inviteService = {
  list: () => api.get('/invites'),
  create: (data) => api.post('/invites', data),
  renew: (id) => api.post(`/invites/${id}/renew`, {}),
  cancel: (id) => api.delete(`/invites/${id}`),
  getByToken: (token) => api.get(`/invites/accept/${encodeURIComponent(token)}`)
};

// The link a member opens to join.
export const inviteLink = (token) => `${window.location.origin}/join/${token}`;

export const notificationService = {
  getNotifications: () => api.get('/notifications'),
  markRead: (id) => api.patch(`/notifications/${id}/read`, {}),
  markAllRead: () => api.patch('/notifications/read-all', {})
};

export const analyticsService = {
  getAnalytics: () => api.get('/analytics')
};

export default userService;
