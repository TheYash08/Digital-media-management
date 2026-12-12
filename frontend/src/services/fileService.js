import api, { getStoredToken } from './api';

const authHeader = () => {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export const fileService = {
  status: () => api.get('/files/status'),
  listClientFiles: (clientId) => api.get('/files', { clientId }),
  deleteFile: (id) => api.delete(`/files/${id}`),

  // Uploads a PDF (raw bytes). clientId links it to a client.
  async upload(file, { clientId } = {}) {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error(`${file.name} is larger than 4 MB. Compress it or split it, then try again.`);
    }
    const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : '';
    const res = await fetch(`/api/files${query}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'X-File-Name': encodeURIComponent(file.name), ...authHeader() },
      body: file
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(data.message || `Upload failed (${res.status}).`);
      error.status = res.status;
      throw error;
    }
    return data;
  },

  // Downloads a protected file (/api/files/:id) with the user's sign-in.
  async fetchBlob(url) {
    const res = await fetch(url, { headers: authHeader() });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || `Could not open the file (${res.status}).`);
    }
    return res.blob();
  },

  // Opens a protected file in a new tab. The tab is opened right away (so pop-up
  // blockers allow it) and pointed at the file once it has downloaded.
  async open(url, name = 'file.pdf') {
    const tab = window.open('', '_blank');
    try {
      const blob = await this.fetchBlob(url);
      const objectUrl = URL.createObjectURL(blob);
      if (tab) {
        tab.location.href = objectUrl;
      } else {
        const a = document.createElement('a');
        a.href = objectUrl;
        a.download = name;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (err) {
      tab?.close();
      throw err;
    }
  }
};

export const isProtectedFileUrl = (url) => typeof url === 'string' && url.startsWith('/api/files/');

export const formatFileSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export default fileService;
