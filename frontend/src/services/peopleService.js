import api from './api';

// Attendance (everyone), payroll (owner) and client billing (owner).
export const attendanceService = {
  today: () => api.get('/attendance/today'),
  checkIn: () => api.post('/attendance/check-in', {}),
  checkOut: () => api.post('/attendance/check-out', {}),
  month: (month) => api.get('/attendance', { month }),
  setDay: (userId, day, data) => api.put(`/attendance/${userId}/${day}`, data),
  clearDay: (userId, day) => api.delete(`/attendance/${userId}/${day}`)
};

export const leaveService = {
  settings: () => api.get('/leave/settings'),
  saveSettings: (data) => api.put('/leave/settings', data),
  balances: (year) => api.get('/leave/balances', { year }),
  requests: (params = {}) => api.get('/leave/requests', params),
  ask: (data) => api.post('/leave/requests', data),
  approve: (id, note) => api.post(`/leave/requests/${id}/approve`, { note }),
  reject: (id, note) => api.post(`/leave/requests/${id}/reject`, { note }),
  cancel: (id) => api.post(`/leave/requests/${id}/cancel`, {}),
  holidays: (year) => api.get('/leave/holidays', { year }),
  addHoliday: (data) => api.post('/leave/holidays', data),
  removeHoliday: (id) => api.delete(`/leave/holidays/${id}`),
  locks: () => api.get('/leave/locks'),
  lock: (month) => api.post('/leave/locks', { month }),
  unlock: (month) => api.delete(`/leave/locks/${month}`)
};

export const expenseService = {
  month: (month) => api.get('/expenses', { month }),
  add: (data) => api.post('/expenses', data),
  update: (id, data) => api.patch(`/expenses/${id}`, data),
  remove: (id) => api.delete(`/expenses/${id}`),
  addRecurring: (data) => api.post('/expenses/recurring', data),
  updateRecurring: (id, data) => api.patch(`/expenses/recurring/${id}`, data),
  removeRecurring: (id) => api.delete(`/expenses/recurring/${id}`)
};

export const payrollService = {
  salaries: () => api.get('/payroll/salaries'),
  // data: { payType: 'salaried', monthlySalary } or { payType: 'freelance', rates }
  setSalary: (userId, data) => api.put(`/payroll/salaries/${userId}`, typeof data === 'object' && data !== null ? data : { monthlySalary: data }),
  setTaskRate: (taskId, rate) => api.put(`/payroll/task-rate/${taskId}`, { rate }),
  addLine: (id, data) => api.post(`/payroll/${id}/adjustments`, data),
  removeLine: (adjId) => api.delete(`/payroll/adjustments/${adjId}`),
  settings: () => api.get('/payroll/settings'),
  saveSettings: (data) => api.put('/payroll/settings', data),
  payslip: (id) => api.get(`/payroll/${id}/payslip`),
  mine: () => api.get('/payroll/mine'),
  month: (month) => api.get('/payroll', { month }),
  generate: (month) => api.post('/payroll/generate', { month }),
  update: (id, changes) => api.patch(`/payroll/${id}`, changes),
  pay: (id) => api.post(`/payroll/${id}/pay`, {}),
  unpay: (id) => api.post(`/payroll/${id}/unpay`, {})
};

export const billingService = {
  client: (clientId) => api.get(`/billing/clients/${clientId}`),
  addSubscription: (clientId, data) => api.post(`/billing/clients/${clientId}/subscriptions`, data),
  updateSubscription: (id, data) => api.patch(`/billing/subscriptions/${id}`, data),
  removeSubscription: (id) => api.delete(`/billing/subscriptions/${id}`),
  recordPayment: (id, data = {}) => api.post(`/billing/subscriptions/${id}/record-payment`, data),
  addPayment: (clientId, data) => api.post(`/billing/clients/${clientId}/payments`, data),
  removePayment: (id) => api.delete(`/billing/payments/${id}`),
  addCost: (clientId, data) => api.post(`/billing/clients/${clientId}/costs`, data),
  removeCost: (id) => api.delete(`/billing/costs/${id}`),
  overview: (month) => api.get('/billing/overview', { month }),
  pnl: (end, months = 6) => api.get('/billing/pnl', { end, months })
};

// ₹1,23,456 for INR (Indian grouping), the usual grouping otherwise.
export const formatMoney = (amount, currency = 'INR') => {
  const n = Number(amount) || 0;
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0
    }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
};

// "2026-12" for a Date, and stepping months.
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const shiftMonth = (key, by) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + by, 1));
};
export const monthLabel = (key) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};
