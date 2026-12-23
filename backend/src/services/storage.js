// Where the Files library keeps uploads.
//
// The browser sends files straight to the same storage as review videos
// (services/videoStorage.js: Cloudflare R2 in production, a local folder on your
// own computer). Those files' keys start with "files/".
//
// This module also handles files that came through the API in one request
// (small ones, up to 4 MB on Vercel), and ones added before that:
// - R2 when it is set up, else Vercel Blob when BLOB_READ_WRITE_TOKEN is set.
// - backend/uploads on your own computer.
// - On Vercel with neither, uploads are switched off with a clear message.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const direct = require('./videoStorage');

const LOCAL_DIR = path.join(__dirname, '..', '..', 'uploads');

const mode = () => {
  if (direct.mode() === 'r2') return 'r2';
  if (process.env.BLOB_READ_WRITE_TOKEN) return 'blob';
  if (process.env.VERCEL) return 'off';
  return 'local';
};

class StorageUnavailableError extends Error {
  constructor() {
    super('File uploads are not set up on this server yet. Add the R2 bucket settings to turn them on.');
    this.code = 'STORAGE_UNAVAILABLE';
  }
}

// In the storage the browser uploads to directly.
const isDirect = (key) => key.startsWith('files/');

const safeName = (name) => name.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'file';

// Saves the bytes and returns { key, url }. `key` identifies the file in storage.
const save = async (buffer, { name, contentType }) => {
  const key = `uploads/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeName(name)}`;
  const m = mode();
  if (m === 'off') throw new StorageUnavailableError();
  if (m === 'r2') {
    const r2Key = `files/${path.basename(key)}`;
    await direct.putBuffer(r2Key, buffer, contentType);
    return { key: r2Key, url: null };
  }
  if (m === 'blob') {
    const { put } = require('@vercel/blob');
    // Blob URLs are long and random; the app still never hands them to the browser,
    // it streams files through /api/files/:id after checking who is asking.
    const blob = await put(key, buffer, { access: 'public', contentType, addRandomSuffix: true });
    return { key: blob.pathname, url: blob.url };
  }
  const full = path.join(LOCAL_DIR, path.basename(key));
  await fs.promises.mkdir(LOCAL_DIR, { recursive: true });
  await fs.promises.writeFile(full, buffer);
  return { key: path.basename(key), url: null };
};

// Returns the file's bytes as a Buffer.
const read = async ({ key, url }) => {
  if (url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not read the stored file (${res.status}).`);
    return Buffer.from(await res.arrayBuffer());
  }
  return fs.promises.readFile(path.join(LOCAL_DIR, path.basename(key)));
};

const remove = async ({ key, url }) => {
  if (!url && isDirect(key)) return direct.remove({ key, status: 'ready' });
  try {
    if (url) {
      const { del } = require('@vercel/blob');
      await del(url);
    } else {
      await fs.promises.unlink(path.join(LOCAL_DIR, path.basename(key)));
    }
  } catch (err) {
    // The record is gone either way; a leftover file is harmless.
    console.warn('Could not remove stored file:', err.message);
  }
};

module.exports = { isDirect, save, read, remove, mode, StorageUnavailableError };
