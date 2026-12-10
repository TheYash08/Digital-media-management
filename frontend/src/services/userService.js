import api from './api';

export const userService = {
  getUsers: (params = {}) => api.get('/users', params),
  getUserById: (id) => api.get(`/users/${id}`),
  getTeam: () => api.get('/users/team'),
  createUser: (data) => api.post('/users', data),
  removeUser: (id) => api.delete(`/users/${id}`)
};

export const notificationService = {
  getNotifications: () => api.get('/notifications'),
  markRead: (id) => api.patch(`/notifications/${id}/read`, {}),
  markAllRead: () => api.patch('/notifications/read-all', {})
};

export const analyticsService = {
  getAnalytics: () => api.get('/analytics')
};

export default userService;
