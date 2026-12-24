import api, { getStoredToken } from './api';
import { uploadParts } from './partUpload';

const authHeader = () => {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// Fallback limit until the server says otherwise.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

let statusCache = null;

export const fileService = {
  // { uploads, storage, maxBytes, accepted, categories }. Cached for the session.
  status() {
    if (!statusCache) {
      statusCache = api.get('/files/status').catch((err) => {
        statusCache = null;
        throw err;
      });
    }
    return statusCache;
  },
  list: (params = {}) => api.get('/files', params),
  listClientFiles: (clientId) => api.get('/files', { clientId }),
  update: (id, changes) => api.patch(`/files/${id}`, changes),
  deleteFile: (id) => api.delete(`/files/${id}`),
  addLink: (data) => api.post('/files/link', data),
  // Client cards and folders
  spaces: () => api.get('/files/spaces'),
  browse: ({ clientId, folderId }) => api.get('/files/browse', { clientId: clientId || 'none', folderId }),
  tree: (clientId) => api.get('/files/tree', { clientId: clientId || 'none' }),
  createFolder: (data) => api.post('/files/folders', data),
  updateFolder: (id, changes) => api.patch(`/files/folders/${id}`, changes),
  deleteFolder: (id) => api.delete(`/files/folders/${id}`),

  // Uploads one file. clientId / folderId / taskId say where it belongs.
  async upload(file, { clientId, folderId, taskId, category, onProgress } = {}) {
    const status = await this.status().catch(() => null);
    const max = status?.maxBytes || MAX_UPLOAD_BYTES;
    if (file.size > max) {
      throw new Error(`${file.name} is ${formatFileSize(file.size)}, over the ${formatFileSize(max)} upload limit. Add it as a link (Drive, Frame.io, Dropbox) instead.`);
    }
    if (status?.direct) {
      // Straight to storage; the server only says where and checks the result.
      const { upload, ticket } = await api.post('/files/uploads', { name: file.name, size: file.size, clientId, folderId, taskId, category });
      let parts;
      try {
        parts = await uploadParts(file, upload, { onProgress });
      } catch (err) {
        api.post('/files/uploads/cancel', { ticket }).catch(() => {});
        throw err.retryable ? new Error(`${file.name} did not upload. Check your connection and try again.`) : err;
      }
      // Safe to ask twice: the server adds the file once, and tidies up if it refuses it.
      return api.post('/files/uploads/complete', { ticket, parts }, { timeout: 60000, retries: 1 });
    }
    const params = new URLSearchParams();
    if (clientId) params.set('clientId', clientId);
    if (folderId) params.set('folderId', folderId);
    if (taskId) params.set('taskId', taskId);
    if (category) params.set('category', category);
    const query = params.toString() ? `?${params}` : '';
    // XMLHttpRequest, because fetch can't report how much has been sent.
    const { status: code, data } = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/files${query}`);
      Object.entries({ 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name), ...authHeader() })
        .forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
      xhr.onload = () => {
        let body = {};
        try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
        resolve({ status: xhr.status, data: body });
      };
      xhr.onerror = () => reject(new Error(`${file.name} did not upload. Check your connection and try again.`));
      xhr.send(file);
    });
    if (code < 200 || code >= 300) {
      const error = new Error(data.message || (code === 413 ? `${file.name} is too large to upload.` : `Upload failed (${code}).`));
      error.status = code;
      throw error;
    }
    window.dispatchEvent(new Event('storage-changed'));
    return data;
  },

  // A short-lived address straight to an uploaded file, for opening, playing or
  // saving it. null: this one only comes through the API.
  async directUrl(url, { download = false } = {}) {
    if (!isProtectedFileUrl(url)) return null;
    return (await api.get(`${url.slice('/api'.length)}/link`, download ? { download: 1 } : {})).url;
  },

  // The bytes of an uploaded file (/api/files/:id).
  async fetchBlob(url) {
    const direct = await this.directUrl(url);
    const res = await (direct ? fetch(direct) : fetch(url, { headers: authHeader() }));
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || `Could not open the file (${res.status}).`);
    }
    return res.blob();
  },

  // Opens a file in a new tab (right away, so pop-up blockers allow it; the
  // address follows once the server gives it).
  async open(url, name = 'file') {
    if (!isProtectedFileUrl(url)) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    const tab = window.open('', '_blank');
    try {
      const direct = await this.directUrl(url);
      if (direct) {
        if (tab) {
          tab.opener = null;
          tab.location.href = direct;
        } else {
          triggerDownload(await this.directUrl(url, { download: true }), name);
        }
        return;
      }
      const blob = await this.fetchBlob(url);
      const objectUrl = URL.createObjectURL(blob);
      if (tab) {
        tab.location.href = objectUrl;
      } else {
        triggerDownload(objectUrl, name);
      }
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (err) {
      tab?.close();
      throw err;
    }
  },

  // Saves a file to the computer under its own name.
  async download(url, name = 'file') {
    if (!isProtectedFileUrl(url)) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    const direct = await this.directUrl(url, { download: true });
    if (direct) {
      triggerDownload(direct, name);
      return;
    }
    const blob = await this.fetchBlob(url);
    const objectUrl = URL.createObjectURL(blob);
    triggerDownload(objectUrl, name);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }
};

const triggerDownload = (href, name) => {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
};

export const isProtectedFileUrl = (url) => typeof url === 'string' && url.startsWith('/api/files/');

export const formatFileSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

export default fileService;
