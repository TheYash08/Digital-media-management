import api from './api';

export const taskService = {
  getTasks: (params = {}) => api.get('/tasks', params),
  getTaskById: (id) => api.get(`/tasks/${id}`),
  live: (id) => api.get(`/tasks/${id}/live`),
  createTask: (taskData) => api.post('/tasks', taskData),
  createTasksBulk: (tasks, { attachFileId } = {}) => api.post('/tasks/bulk', { tasks, attachFileId }),
  updateTask: (id, updates) => api.patch(`/tasks/${id}`, updates),
  // The table: the same change to one or many tasks, the added columns, and spreadsheets.
  changeMany: (ids, changes) => api.patch('/tasks/table', { ids, changes }),
  changeRows: (rows) => api.patch('/tasks/table', { rows }),
  deleteMany: (ids) => api.post('/tasks/table/delete', { ids }),
  getFields: () => api.get('/tasks/fields'),
  addField: (data) => api.post('/tasks/fields', data),
  updateField: (id, data) => api.patch(`/tasks/fields/${id}`, data),
  deleteField: (id) => api.delete(`/tasks/fields/${id}`),
  // Sheets: the tabs above the table, and the client cards in front of them.
  getPlaces: () => api.get('/tasks/places'),
  getSheets: () => api.get('/tasks/sheets'),
  getSheetCards: (place) => api.get('/tasks/sheets/cards', { place }),
  sheetOpened: (id) => api.post(`/tasks/sheets/${id}/opened`, {}),
  addSheet: (data) => api.post('/tasks/sheets', data),
  updateSheet: (id, data) => api.patch(`/tasks/sheets/${id}`, data),
  orderSheets: (ids) => api.put('/tasks/sheets/order', { ids }),
  deleteSheet: (id) => api.delete(`/tasks/sheets/${id}`),
  importTasks: (data) => api.post('/tasks/import', data, { timeout: 60000 }),
  exportCsv: (params, ids) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
    return api.post(`/tasks/export?${query}`, ids ? { ids } : {}, { timeout: 60000 });
  },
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
