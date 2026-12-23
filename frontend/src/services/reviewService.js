import api, { request } from './api';
import { uploadParts } from './partUpload';

// ---------- Team ----------
export const reviewService = {
  status: () => api.get('/reviews/status'),
  people: () => api.get('/reviews/people'),
  live: (params) => api.get('/reviews/live', params, { retries: 0 }),
  // Projects and folders
  projects: () => api.get('/reviews/projects', {}, { retries: 0 }),
  createProject: (data) => api.post('/reviews/projects', data),
  updateProject: (id, data) => api.patch(`/reviews/projects/${id}`, data),
  deleteProject: (id) => api.delete(`/reviews/projects/${id}`),
  browse: (projectId, folderId) =>
    api.get(folderId ? `/reviews/projects/${projectId}/folders/${folderId}` : `/reviews/projects/${projectId}`, {}, { retries: 0 }),
  createFolder: (projectId, data) => api.post(`/reviews/projects/${projectId}/folders`, data),
  updateFolder: (id, data) => api.patch(`/reviews/folders/${id}`, data),
  deleteFolder: (id) => api.delete(`/reviews/folders/${id}`),
  // Videos (items) and their versions
  getItem: (id) => api.get(`/reviews/items/${id}`, {}, { retries: 0 }),
  updateItem: (id, data) => api.patch(`/reviews/items/${id}`, data),
  deleteItem: (id) => api.delete(`/reviews/items/${id}`),
  taskItems: (taskId) => api.get(`/reviews/tasks/${taskId}/items`, {}, { retries: 0 }),
  deleteAsset: (assetId) => api.delete(`/reviews/assets/${assetId}`),
  // Comments
  changes: (itemId, since) => api.get(`/reviews/items/${itemId}/changes`, { since }, { retries: 0 }),
  seen: (itemId) => api.post(`/reviews/items/${itemId}/seen`, {}),
  search: (q) => api.get('/reviews/search', { q }, { retries: 0 }),
  addComment: (assetId, data) => api.post(`/reviews/assets/${assetId}/comments`, data),
  react: (commentId, emoji, on) => api.put(`/reviews/comments/${commentId}/reactions`, { emoji, on }),
  attach: (assetId, file, meta, onProgress) => uploadAttachment({
    start: (data) => api.post(`/reviews/assets/${assetId}/attachments`, data),
    complete: (id, parts) => api.post(`/reviews/attachments/${id}/complete`, { parts }, { timeout: 60000 })
  }, file, meta, onProgress),
  // Captions
  captions: (assetId) => api.get(`/reviews/assets/${assetId}/captions`),
  setCaptions: (assetId, data) => api.put(`/reviews/assets/${assetId}/captions`, data),
  removeCaptions: (assetId) => api.delete(`/reviews/assets/${assetId}/captions`),
  setResolved: (commentId, resolved) => api.patch(`/reviews/comments/${commentId}`, { resolved }),
  deleteComment: (commentId) => api.delete(`/reviews/comments/${commentId}`),
  // Share links: target is { itemId } | { folderId } | { projectId }
  createLink: (target, data) => api.post('/reviews/links', { ...target, ...data }),
  revokeLink: (linkId) => api.delete(`/reviews/links/${linkId}`)
};

// ---------- Client (share link) ----------
const sessionKey = (token) => `velnox_review_session:${token}`;
export const guestSession = {
  get: (token) => { try { return sessionStorage.getItem(sessionKey(token)); } catch { return null; } },
  set: (token, value) => { try { sessionStorage.setItem(sessionKey(token), value); } catch { /* private mode */ } },
  clear: (token) => { try { sessionStorage.removeItem(sessionKey(token)); } catch { /* private mode */ } }
};

const guestHeaders = (token) => {
  const s = guestSession.get(token);
  return s ? { 'X-Review-Session': s, Authorization: '' } : { Authorization: '' };
};

const send = (token, method, path, data, timeout) => request(`/review-links/${encodeURIComponent(token)}${path}`, {
  method, body: JSON.stringify(data), headers: guestHeaders(token), timeout
});

export const guestService = {
  info: (token) => request(`/review-links/${encodeURIComponent(token)}`, { method: 'GET', headers: { Authorization: '' } }),
  startSession: (token, data) => request(`/review-links/${encodeURIComponent(token)}/session`, {
    method: 'POST', body: JSON.stringify(data), headers: { Authorization: '' }
  }),
  live: (token) => request(`/review-links/${encodeURIComponent(token)}/live`, { method: 'GET', headers: guestHeaders(token), retries: 0 }),
  contents: (token) => request(`/review-links/${encodeURIComponent(token)}/contents`, { method: 'GET', headers: guestHeaders(token), retries: 0 }),
  review: (token, itemId) => request(`/review-links/${encodeURIComponent(token)}/review${itemId ? `?item=${encodeURIComponent(itemId)}` : ''}`, { method: 'GET', headers: guestHeaders(token), retries: 0 }),
  changes: (token, itemId, since) => request(`/review-links/${encodeURIComponent(token)}/changes?${new URLSearchParams({ since, ...(itemId ? { item: itemId } : {}) })}`, { method: 'GET', headers: guestHeaders(token), retries: 0 }),
  addComment: (token, data) => send(token, 'POST', '/comments', data),
  react: (token, commentId, emoji, on) => send(token, 'PUT', `/comments/${commentId}/reactions`, { emoji, on }),
  attach: (token, assetId, file, meta, onProgress) => uploadAttachment({
    start: (data) => send(token, 'POST', '/attachments', { ...data, assetId }),
    complete: (id, parts) => send(token, 'POST', `/attachments/${id}/complete`, { parts }, 60000)
  }, file, meta, onProgress),
  captions: (token, assetId) => request(`/review-links/${encodeURIComponent(token)}/captions?asset=${encodeURIComponent(assetId)}`, { method: 'GET', headers: guestHeaders(token) }),
  decide: (token, data) => request(`/review-links/${encodeURIComponent(token)}/decision`, {
    method: 'POST', body: JSON.stringify(data), headers: guestHeaders(token)
  })
};

// ---------- Uploading (services/partUpload.js sends the bytes) ----------

// A file or voice note for a comment, straight to storage. Gives back its id.
async function uploadAttachment({ start, complete }, file, meta, onProgress) {
  const { id, upload } = await start({ ...meta, name: file.name, size: file.size });
  const parts = await uploadParts(file, upload, { onProgress });
  await complete(id, parts);
  onProgress?.(1);
  return id;
}

// target: { itemId } for a new version, or { projectId, folderId } for a new video.
export async function uploadDraft(target, file, meta, { onProgress, signal } = {}) {
  const init = await api.post('/reviews/uploads', {
    ...target, name: file.name, size: file.size, ...meta
  });
  const { asset, upload } = init;
  try {
    const results = await uploadParts(file, upload, { onProgress, signal });
    const done = await api.post(`/reviews/assets/${asset.id}/complete`, { parts: results }, { timeout: 120000 });
    return { ...done.asset, item: init.item };
  } catch (err) {
    // Don't leave a half-finished upload behind (an empty new video goes with it).
    api.delete(`/reviews/assets/${asset.id}`).catch(() => {});
    throw err;
  }
}

export default reviewService;
