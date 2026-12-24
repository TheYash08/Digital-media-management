import api from './api';

export const taskService = {
  getTasks: (params = {}) => api.get('/tasks', params),
  getTaskById: (id) => api.get(`/tasks/${id}`),
  live: (id) => api.get(`/tasks/${id}/live`),
  createTask: (taskData) => api.post('/tasks', taskData),
  createTasksBulk: (tasks, { attachFileId } = {}) => api.post('/tasks/bulk', { tasks, attachFileId }),
  updateTask: (id, updates) => api.patch(`/tasks/${id}`, updates),
  deleteTask: (id) => api.delete(`/tasks/${id}`),

  // Workflow actions
  startTask: (id) => api.post(`/tasks/${id}/start`, {}),
  submitTask: (id, note) => api.post(`/tasks/${id}/submit`, { note }),
  requestChanges: (id, reason) => api.post(`/tasks/${id}/request-changes`, { reason }),
  approveTask: (id, comment) => api.post(`/tasks/${id}/approve`, { comment }),

  // Comments and Attachments
  addComment: (id, content) => api.post(`/tasks/${id}/comments`, { content }),
  addAttachment: (id, fileData) => api.post(`/tasks/${id}/attachments`, fileData)
};

export default taskService;
