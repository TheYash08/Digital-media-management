import api from './api';

export const userService = {
  getUsers: (params = {}) => api.get('/users', params),
  // Who can be given work: the editors, then you (a freelancer working alone
  // plans their own work). Same reply shape as getUsers.
  getAssignable: async (me) => {
    const res = await api.get('/users');
    const users = (res.users || []).filter((u) => u.role === 'employee');
    const self = (res.users || []).find((u) => u.id === me?.id && u.role !== 'employee');
    return { ...res, users: self ? [...users, { ...self, name: `${self.name} (you)`, isSelf: true }] : users };
  },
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
