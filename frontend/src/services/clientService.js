import api from './api';

export const clientService = {
  getClients: () => api.get('/clients'),
  getClient: (id) => api.get(`/clients/${id}`),
  createClient: (data) => api.post('/clients', data),
  updateClient: (id, data) => api.patch(`/clients/${id}`, data),
  deleteClient: (id) => api.delete(`/clients/${id}`)
};

export default clientService;
