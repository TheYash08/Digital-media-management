// Sends a file to storage in parts, three at a time, straight from the browser
// (R2 in production, the API locally). Each part is retried a few times, so a
// short Wi-Fi drop doesn't restart the whole upload.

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

// Try a part a few times, so a short drop doesn't lose the upload.
const putWithRetry = async (url, blob, opts) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await putPart(url, blob, opts);
    } catch (err) {
      if (err.name === 'AbortError' || attempt >= 4 || (err.status && err.status < 500 && err.status !== 408)) throw err;
      opts.onProgress?.(0);
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
};

// upload: { partSize, parts: [{ partNumber, url }] } from the server.
// Gives back [{ partNumber, etag }], which the server needs to finish it.
export async function uploadParts(file, upload, { onProgress, signal } = {}) {
  const loaded = new Map();
  const report = () => onProgress?.([...loaded.values()].reduce((a, b) => a + b, 0) / file.size);
  const results = [];
  const queue = [...upload.parts];
  const worker = async () => {
    while (queue.length) {
      const part = queue.shift();
      const start = (part.partNumber - 1) * upload.partSize;
      const blob = file.slice(start, Math.min(start + upload.partSize, file.size));
      const etag = await putWithRetry(part.url, blob, { signal, onProgress: (n) => { loaded.set(part.partNumber, n); report(); } });
      loaded.set(part.partNumber, blob.size);
      report();
      results.push({ partNumber: part.partNumber, etag });
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, upload.parts.length) }, worker));
  return results;
}
