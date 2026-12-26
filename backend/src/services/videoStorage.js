// Where review videos (drafts) and the Files library are kept.
//
// - Cloudflare R2 when R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
//   and R2_BUCKET are set. The browser uploads straight to R2 in parts and
//   plays from R2 through short-lived signed links, so big files never pass
//   through the API (Vercel caps request bodies at 4.5 MB).
// - A local folder (backend/uploads/review) when running on your own computer.
//   The API stands in for R2 with the same multipart protocol, so the browser
//   code is identical in both modes.
// - On Vercel without R2, video review uploads are switched off.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sign } = require('../utils/signing');

const LOCAL_DIR = path.join(__dirname, '..', '..', 'uploads', 'review');
const MIN_PART = 10 * 1024 * 1024; // R2 needs parts of at least 5 MB (except the last)
const MAX_PARTS = 9000; // R2 allows 10,000

const r2Configured = () =>
  !!(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET);

const mode = () => {
  if (r2Configured()) return 'r2';
  if (process.env.VERCEL) return 'off';
  return 'local';
};

// R2: 5 GB per file keeps single-object reads simple. Local: 2 GB.
const maxBytes = () => (mode() === 'r2' ? 5 * 1024 ** 3 : 2 * 1024 ** 3);

class VideoStorageUnavailableError extends Error {
  constructor() {
    super('Video review uploads are not set up on this server yet. Add the R2 bucket settings to turn them on.');
    this.code = 'VIDEO_STORAGE_UNAVAILABLE';
  }
}

let s3 = null;
const r2 = () => {
  if (!s3) {
    const { S3Client } = require('@aws-sdk/client-s3');
    s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY }
    });
  }
  return s3;
};
const presign = (command, expiresIn) => require('@aws-sdk/s3-request-presigner').getSignedUrl(r2(), command, { expiresIn });

const partSizeFor = (size) => Math.max(MIN_PART, Math.ceil(size / MAX_PARTS));

const localPath = (key) => path.join(LOCAL_DIR, path.basename(key));
const localPartsDir = (key) => path.join(LOCAL_DIR, `${path.basename(key)}.parts`);

// Starts a multipart upload and returns where the browser should PUT each part.
const startUpload = async ({ key, size, contentType }) => {
  const m = mode();
  if (m === 'off') throw new VideoStorageUnavailableError();
  const partSize = partSizeFor(size);
  const count = Math.max(1, Math.ceil(size / partSize));
  const numbers = Array.from({ length: count }, (_, i) => i + 1);

  if (m === 'r2') {
    const { CreateMultipartUploadCommand, UploadPartCommand } = require('@aws-sdk/client-s3');
    const created = await r2().send(new CreateMultipartUploadCommand({ Bucket: process.env.R2_BUCKET, Key: key, ContentType: contentType }));
    const parts = await Promise.all(numbers.map(async (partNumber) => ({
      partNumber,
      url: await presign(new UploadPartCommand({ Bucket: process.env.R2_BUCKET, Key: key, UploadId: created.UploadId, PartNumber: partNumber }), 6 * 3600)
    })));
    return { uploadId: created.UploadId, partSize, parts };
  }

  await fs.promises.mkdir(localPartsDir(key), { recursive: true });
  const uploadId = crypto.randomBytes(8).toString('hex');
  const exp = Date.now() + 6 * 3600 * 1000;
  const parts = numbers.map((partNumber) => ({
    partNumber,
    url: `/api/review-media/parts/${encodeURIComponent(path.basename(key))}/${partNumber}?exp=${exp}&sig=${sign(`part:${path.basename(key)}:${partNumber}:${exp}`)}`
  }));
  return { uploadId, partSize, parts };
};

// Local stand-in for R2's UploadPart. Returns the part's ETag.
const writeLocalPart = async (key, partNumber, buffer) => {
  const dir = localPartsDir(key);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, String(partNumber).padStart(5, '0')), buffer);
  return `"${crypto.createHash('md5').update(buffer).digest('hex')}"`;
};

const completeUpload = async ({ key, uploadId, parts }) => {
  const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
  if (mode() === 'r2') {
    const { CompleteMultipartUploadCommand } = require('@aws-sdk/client-s3');
    await r2().send(new CompleteMultipartUploadCommand({
      Bucket: process.env.R2_BUCKET, Key: key, UploadId: uploadId,
      MultipartUpload: { Parts: sorted.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })) }
    }));
    return;
  }
  const dir = localPartsDir(key);
  const files = (await fs.promises.readdir(dir)).sort();
  if (files.length !== sorted.length) throw Object.assign(new Error('Some parts of the upload are missing. Try the upload again.'), { status: 400 });
  const out = fs.createWriteStream(localPath(key));
  for (const f of files) {
    await new Promise((resolve, reject) => {
      const input = fs.createReadStream(path.join(dir, f));
      input.on('error', reject);
      input.on('end', resolve);
      input.pipe(out, { end: false });
    });
  }
  await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
  await fs.promises.rm(dir, { recursive: true, force: true });
};

// Size of the stored object, to check the upload is whole.
const storedSize = async (key) => {
  if (mode() === 'r2') {
    const { HeadObjectCommand } = require('@aws-sdk/client-s3');
    const head = await r2().send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
    return Number(head.ContentLength);
  }
  return (await fs.promises.stat(localPath(key))).size;
};

// The first bytes of a stored file, to check it is what its name says.
const readStart = async (key, bytes = 8192) => {
  if (mode() === 'r2') {
    const { GetObjectCommand } = require('@aws-sdk/client-s3');
    const res = await r2().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key, Range: `bytes=0-${bytes - 1}` }));
    return Buffer.from(await res.Body.transformToByteArray());
  }
  const handle = await fs.promises.open(localPath(key));
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(bytes), 0, bytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
};

// Whether an error means "no such file" (on disk or in R2).
const isMissing = (err) => err.code === 'ENOENT' || err.name === 'NotFound' || err.name === 'NoSuchKey';

// Smaller copies made by the transcode worker sit next to the original:
// "<key>.720p.mp4", "<key>.poster.jpg".
const RENDITION_KINDS = ['1080p', '720p', '540p', 'poster'];
const renditionKey = (key, kind) => (kind === 'poster' ? `${key}.poster.jpg` : `${key}.${kind}.mp4`);

// A short-lived link the <video> element can play (and seek) from. `variant`
// picks a smaller copy (or the poster) instead of the original.
const playbackUrl = async (key, { assetId, download = false, fileName = 'draft.mp4', ttlSeconds = 4 * 3600, variant = '' } = {}) => {
  if (variant) key = renditionKey(key, variant);
  if (mode() === 'r2') {
    const { GetObjectCommand } = require('@aws-sdk/client-s3');
    return presign(new GetObjectCommand({
      Bucket: process.env.R2_BUCKET, Key: key,
      ...(download ? { ResponseContentDisposition: `attachment; filename="${fileName.replace(/[^\w.\- ]+/g, '_')}"` } : {})
    }), ttlSeconds);
  }
  const exp = Date.now() + ttlSeconds * 1000;
  const d = download ? 1 : 0;
  if (variant) {
    return `/api/review-media/${encodeURIComponent(assetId)}?d=${d}&v=${variant}&exp=${exp}&sig=${sign(`media:${assetId}:${d}:${variant}:${exp}`)}`;
  }
  return `/api/review-media/${encodeURIComponent(assetId)}?d=${d}&exp=${exp}&sig=${sign(`media:${assetId}:${d}:${exp}`)}`;
};

// Saves under the file's own name, also when it isn't in English.
const attachmentHeader = (name) =>
  `attachment; filename="${name.replace(/[^\w.\- ]+/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;

// A short-lived link to a file or voice note on a comment, or a library file.
// `route` says which list the id is from: 'files' (comments) or 'library' (Files).
const fileUrl = async (key, { id, name, mimeType, download = false, ttlSeconds = 4 * 3600, route = 'files' }) => {
  if (mode() === 'r2') {
    const { GetObjectCommand } = require('@aws-sdk/client-s3');
    return presign(new GetObjectCommand({
      Bucket: process.env.R2_BUCKET, Key: key, ResponseContentType: mimeType,
      ...(download ? { ResponseContentDisposition: attachmentHeader(name) } : {})
    }), ttlSeconds);
  }
  const exp = Date.now() + ttlSeconds * 1000;
  const d = download ? 1 : 0;
  return `/api/review-media/${route}/${encodeURIComponent(id)}?d=${d}&exp=${exp}&sig=${sign(`${route === 'files' ? 'file' : route}:${id}:${d}:${exp}`)}`;
};

// Where FFmpeg reads the original from: a file on disk, or a signed R2 link
// (FFmpeg reads over HTTPS with range requests, so nothing is downloaded twice).
const sourceFor = async (key) => {
  if (mode() === 'r2') {
    const { GetObjectCommand } = require('@aws-sdk/client-s3');
    return presign(new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }), 12 * 3600);
  }
  return localPath(key);
};

// Store bytes that came through the API (small files only).
const putBuffer = async (key, buffer, contentType) => {
  const { PutObjectCommand } = require('@aws-sdk/client-s3');
  await r2().send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key, Body: buffer, ContentType: contentType }));
};

// Store a finished file (a smaller copy or a poster) under `key`.
const putFile = async (key, filePath, contentType) => {
  if (mode() === 'r2') {
    const { PutObjectCommand } = require('@aws-sdk/client-s3');
    const { size } = await fs.promises.stat(filePath);
    await r2().send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET, Key: key, Body: fs.createReadStream(filePath), ContentLength: size, ContentType: contentType
    }));
    return size;
  }
  await fs.promises.mkdir(LOCAL_DIR, { recursive: true });
  await fs.promises.copyFile(filePath, localPath(key));
  return (await fs.promises.stat(localPath(key))).size;
};

// Remove the original and every smaller copy made from it.
const removeWithRenditions = async ({ key, uploadId, status }) => {
  await remove({ key, uploadId, status });
  if (status === 'ready') await Promise.all(RENDITION_KINDS.map((k) => remove({ key: renditionKey(key, k), status: 'ready' })));
};

const remove = async ({ key, uploadId, status }) => {
  try {
    if (mode() === 'r2') {
      const { DeleteObjectCommand, AbortMultipartUploadCommand } = require('@aws-sdk/client-s3');
      if (status === 'uploading' && uploadId) {
        await r2().send(new AbortMultipartUploadCommand({ Bucket: process.env.R2_BUCKET, Key: key, UploadId: uploadId })).catch(() => {});
      }
      await r2().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
    } else {
      await fs.promises.rm(localPartsDir(key), { recursive: true, force: true });
      await fs.promises.rm(localPath(key), { force: true });
    }
  } catch (err) {
    console.warn('Could not remove stored file:', err.message);
  }
};

// Removes many finished files at once: up to 1,000 in one request to R2.
const removeMany = async (keys) => {
  if (mode() !== 'r2') {
    for (const key of keys) await remove({ key, status: 'ready' });
    return;
  }
  const { DeleteObjectsCommand } = require('@aws-sdk/client-s3');
  for (let i = 0; i < keys.length; i += 1000) {
    try {
      const res = await r2().send(new DeleteObjectsCommand({
        Bucket: process.env.R2_BUCKET, Delete: { Quiet: true, Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })) }
      }));
      if (res.Errors?.length) console.warn(`${res.Errors.length} stored files could not be removed: ${res.Errors[0].Code}`);
    } catch (err) {
      console.warn('Could not remove stored files:', err.message);
    }
  }
};

module.exports = {
  removeMany, mode, maxBytes, startUpload, writeLocalPart, completeUpload, storedSize, playbackUrl, fileUrl, remove, removeWithRenditions,
  localPath, partSizeFor, sourceFor, putFile, putBuffer, readStart, isMissing, attachmentHeader, renditionKey, RENDITION_KINDS, VideoStorageUnavailableError
};
