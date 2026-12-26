import { useEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import api from './api';
import { formatFileSize } from './fileService';

// How full the account is. One copy for the whole app, so the meter in the
// sidebar and the Storage page always agree.
const FRESH = 60000;
let current = null; // { used, limit, plan }
let askedAt = 0;
const listeners = new Set();
const show = (next) => { current = next; listeners.forEach((l) => l()); };

export const storageService = {
  overview: async () => {
    const res = await api.get('/storage');
    askedAt = Date.now();
    show({ used: res.used, limit: res.limit, plan: res.plan });
    return res;
  },
  refresh: async () => {
    askedAt = Date.now();
    try {
      const { used, limit, plan } = await api.get('/storage/usage', {}, { retries: 0 });
      show({ used, limit, plan });
    } catch { /* the meter keeps what it had */ }
  },
  deleted: () => api.get('/storage/deleted'),
  restore: (id) => api.post(`/storage/deleted/${id}/restore`, {}),
  deleteForGood: (id) => api.delete(id ? `/storage/deleted/${id}` : '/storage/deleted', { timeout: 60000 }),
  forget: () => { askedAt = 0; show(null); }
};

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

// Checked again when you move around, at most once a minute, and right after
// anything is uploaded or deleted (services/api.js says when).
export const useStorage = () => {
  const { pathname } = useLocation();
  useEffect(() => { if (Date.now() - askedAt > FRESH) storageService.refresh(); }, [pathname]);
  useEffect(() => {
    let timer;
    const soon = () => { clearTimeout(timer); timer = setTimeout(storageService.refresh, 600); };
    window.addEventListener('storage-changed', soon);
    return () => { clearTimeout(timer); window.removeEventListener('storage-changed', soon); };
  }, []);
  return useSyncExternalStore(subscribe, () => current);
};

export const sizeText = (bytes) => (bytes > 0 ? formatFileSize(bytes).replace(/\.0+ /, ' ') : '0 MB');

// ok, then "nearly full" from 80%, then full.
export const levelOf = ({ used, limit }) => (used >= limit ? 'full' : used >= limit * 0.8 ? 'near' : 'ok');

export default storageService;
