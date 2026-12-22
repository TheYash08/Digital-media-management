const request = require('supertest');
const app = require('../app');

// Demo accounts from src/models/seedData.js (password "password123").
const USERS = {
  owner: 'user_owner_01',
  manager: 'user_mgr_01', // leads emp_01, emp_02, emp_05
  otherManager: 'user_mgr_02', // leads emp_03, emp_04, emp_06
  employee: 'user_emp_01',
  otherEmployee: 'user_emp_03'
};

const tokens = new Map();
const login = async (who) => {
  if (tokens.has(who)) return tokens.get(who);
  const res = await request(app).post('/api/auth/login').send({ id: USERS[who] || who, password: 'password123' });
  if (res.status !== 200) throw new Error(`Login failed for ${who}: ${res.status} ${res.body.message}`);
  tokens.set(who, res.body.token);
  return res.body.token;
};

const as = async (who) => {
  const token = await login(who);
  const wrap = (method) => (url) => request(app)[method](url).set('Authorization', `Bearer ${token}`);
  return { get: wrap('get'), post: wrap('post'), patch: wrap('patch'), put: wrap('put'), delete: wrap('delete') };
};

const tomorrow = () => new Date(Date.now() + 864e5).toISOString();

module.exports = { app, request, USERS, login, as, tomorrow };
