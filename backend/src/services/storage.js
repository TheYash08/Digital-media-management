// Where uploaded files are kept.
//
// - Vercel Blob when BLOB_READ_WRITE_TOKEN is set (production: connect a Blob
//   store to the Vercel project and the token is added for you).
// - A local folder (backend/uploads) when running on your own computer.
// - On Vercel without a Blob store, uploads are switched off with a clear message.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOCAL_DIR = path.join(__dirname, '..', '..', 'uploads');

const mode = () => {
  if (process.env.BLOB_READ_WRITE_TOKEN) return 'blob';
  if (process.env.VERCEL) return 'off';
  return 'local';
};

class StorageUnavailableError extends Error {
  constructor() {
    super('File uploads are not set up on this server yet. Connect a Vercel Blob store to the project to turn them on.');
    this.code = 'STORAGE_UNAVAILABLE';
  }
}

const safeName = (name) => name.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'file';

// Saves the bytes and returns { key, url }. `key` identifies the file in storage.
const save = async (buffer, { name, contentType }) => {
  const key = `uploads/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeName(name)}`;
  const m = mode();
  if (m === 'off') throw new StorageUnavailableError();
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

module.exports = { save, read, remove, mode, StorageUnavailableError };
