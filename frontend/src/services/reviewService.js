import api, { request } from './api';

// ---------- Team ----------
export const reviewService = {
  status: () => api.get('/reviews/status'),
  getTask: (taskId) => api.get(`/reviews/tasks/${taskId}`, {}, { retries: 0 }),
  addComment: (assetId, data) => api.post(`/reviews/assets/${assetId}/comments`, data),
  setResolved: (commentId, resolved) => api.patch(`/reviews/comments/${commentId}`, { resolved }),
  deleteComment: (commentId) => api.delete(`/reviews/comments/${commentId}`),
  deleteAsset: (assetId) => api.delete(`/reviews/assets/${assetId}`),
  createLink: (taskId, data) => api.post(`/reviews/tasks/${taskId}/links`, data),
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

export const guestService = {
  info: (token) => request(`/review-links/${encodeURIComponent(token)}`, { method: 'GET', headers: { Authorization: '' } }),
  startSession: (token, data) => request(`/review-links/${encodeURIComponent(token)}/session`, {
    method: 'POST', body: JSON.stringify(data), headers: { Authorization: '' }
  }),
  review: (token) => request(`/review-links/${encodeURIComponent(token)}/review`, { method: 'GET', headers: guestHeaders(token), retries: 0 }),
  addComment: (token, data) => request(`/review-links/${encodeURIComponent(token)}/comments`, {
    method: 'POST', body: JSON.stringify(data), headers: guestHeaders(token)
  }),
  decide: (token, data) => request(`/review-links/${encodeURIComponent(token)}/decision`, {
    method: 'POST', body: JSON.stringify(data), headers: guestHeaders(token)
  })
};

// ---------- Uploading a draft ----------
// The file goes up in parts, three at a time, straight to storage (R2 in
// production, the API locally). Each part is retried a few times, so a short
// Wi-Fi drop doesn't restart the whole upload.

const putPart = (url, blob, { onProgress, signal }) => new Promise((resolve, reject) => {
  const xhr = new XMLHttpRequest();
  xhr.open('PUT', url);
  xhr.upload.onprogress = (e) => onProgress?.(e.loaded);
  xhr.onload = () => {
    if (xhr.status >= 200 && xhr.status < 300) {
      const etag = xhr.getResponseHeader('ETag');
      if (!etag) reject(new Error('Storage did not confirm the upload part (missing ETag). Check the bucket CORS settings.'));
      else resolve(etag);
    } else {
      let message = `Upload part failed (${xhr.status}).`;
      try { message = JSON.parse(xhr.responseText).message || message; } catch { /* not JSON (R2 sends XML) */ }
      reject(Object.assign(new Error(message), { status: xhr.status }));
    }
  };
  xhr.onerror = () => reject(Object.assign(new Error('Network error while uploading.'), { retryable: true }));
  xhr.ontimeout = () => reject(Object.assign(new Error('Upload timed out.'), { retryable: true }));
  if (signal) {
    if (signal.aborted) { reject(new DOMException('Upload cancelled', 'AbortError')); return; }
    signal.addEventListener('abort', () => { xhr.abort(); reject(new DOMException('Upload cancelled', 'AbortError')); }, { once: true });
  }
  xhr.send(blob);
});

export async function uploadDraft(taskId, file, meta, { onProgress, signal } = {}) {
  const init = await api.post(`/reviews/tasks/${taskId}/uploads`, {
    name: file.name, size: file.size, ...meta
  });
  const { asset, upload } = init;
  const loaded = new Map();
  const report = () => onProgress?.([...loaded.values()].reduce((a, b) => a + b, 0) / file.size);
  const results = [];
  const queue = [...upload.parts];

  const worker = async () => {
    while (queue.length) {
      const part = queue.shift();
      const start = (part.partNumber - 1) * upload.partSize;
      const blob = file.slice(start, Math.min(start + upload.partSize, file.size));
      for (let attempt = 1; ; attempt += 1) {
        try {
          const etag = await putPart(part.url, blob, {
            signal,
            onProgress: (n) => { loaded.set(part.partNumber, n); report(); }
          });
          loaded.set(part.partNumber, blob.size);
          report();
          results.push({ partNumber: part.partNumber, etag });
          break;
        } catch (err) {
          if (err.name === 'AbortError' || attempt >= 4 || (err.status && err.status < 500 && err.status !== 408)) throw err;
          loaded.set(part.partNumber, 0);
          await new Promise((r) => setTimeout(r, 800 * attempt));
        }
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(3, upload.parts.length) }, worker));
    const done = await api.post(`/reviews/assets/${asset.id}/complete`, { parts: results }, { timeout: 120000 });
    return done.asset;
  } catch (err) {
    // Don't leave a half-finished draft behind.
    api.delete(`/reviews/assets/${asset.id}`).catch(() => {});
    throw err;
  }
}

export default reviewService;
