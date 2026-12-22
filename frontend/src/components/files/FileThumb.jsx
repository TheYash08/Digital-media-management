import React, { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import fileService from '../../services/fileService';
import { extOf, fileKind, kindKey, linkProvider } from './fileUtils';

// Pictures need the user's sign-in to load, so they are fetched, kept for the
// session and handed out as object URLs. Four at a time, oldest dropped first.
const cache = new Map();
const queue = [];
let running = 0;
const KEEP = 160;
const VIDEO_LIMIT = 40 * 1024 * 1024;
const STILL_LIMIT = 12 * 1024 * 1024; // small enough to load just for its first frame
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

const pump = () => {
  while (running < 4 && queue.length) {
    const job = queue.shift();
    running += 1;
    job().finally(() => { running -= 1; pump(); });
  }
};
const load = (url) => {
  if (!cache.has(url)) {
    cache.set(url, new Promise((resolve, reject) => {
      queue.push(() => fileService.fetchBlob(url).then((b) => resolve(URL.createObjectURL(b)), (e) => { cache.delete(url); reject(e); }));
      pump();
    }));
    if (cache.size > KEEP) {
      const [oldest, promise] = cache.entries().next().value;
      cache.delete(oldest);
      promise.then((u) => URL.revokeObjectURL(u), () => {});
    }
  }
  return cache.get(url);
};

// What a file looks like: the picture itself, a video that plays when you
// point at it, or a plain cover that says what kind of file it is.
export const FileThumb = ({ file, className = '', fit }) => {
  const box = useRef(null);
  const [src, setSrc] = useState(null);
  const [near, setNear] = useState(false);
  const [over, setOver] = useState(false);
  const [tall, setTall] = useState(false); // tall pictures are shown whole, not cropped
  const [length, setLength] = useState(0);
  const film = useRef(null);
  const kind = kindKey(file);
  const isImage = kind === 'image';
  const isVideo = extOf(file.name) === 'mp4' && file.kind !== 'link' && (file.size || 0) < VIDEO_LIMIT;

  useEffect(() => {
    if (!isImage && !isVideo) return undefined;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(box.current);
    return () => io.disconnect();
  }, [isImage, isVideo]);

  const wanted = (isImage && near) || (isVideo && (over || (near && (file.size || 0) < STILL_LIMIT)));
  useEffect(() => {
    if (!wanted) return undefined;
    let alive = true;
    load(file.url).then((u) => alive && setSrc(u), () => {});
    return () => { alive = false; };
  }, [wanted, file.url]);

  // Point at a video and it plays; leave and it goes back to its still.
  useEffect(() => {
    const v = film.current;
    if (!v || !src) return;
    if (over) v.play().catch(() => {});
    else { v.pause(); if (v.duration) v.currentTime = Math.min(1, v.duration / 4); }
  }, [over, src]);
  const fits = fit || (tall ? 'object-contain' : 'object-cover');

  const { Icon, label } = fileKind(file);
  return (
    <span ref={box} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOver(true); }} onPointerLeave={() => setOver(false)}
      className={`relative block overflow-hidden ${kind === 'video' || (isImage && src) ? 'bg-black' : 'bg-mist'} ${className}`}>
      {isImage && src ? (
        <img src={src} alt="" draggable={false} onLoad={(e) => setTall(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth)} className={`absolute inset-0 w-full h-full animate-fade-in ${fits}`} />
      ) : isVideo && src ? (
        <>
          <video ref={film} src={src} muted loop playsInline preload="metadata" className={`absolute inset-0 w-full h-full ${fits}`}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setTall(v.videoHeight > v.videoWidth);
              setLength(v.duration || 0);
              if (over) v.play().catch(() => {}); else v.currentTime = Math.min(1, v.duration / 4);
            }} />
          {length > 0 && <span className="num @max-[90px]:hidden absolute right-2 bottom-2 px-1.5 rounded bg-black/70 text-white text-tiny leading-5">{clock(length)}</span>}
        </>
      ) : isImage ? null : (
        <span className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 ${kind === 'video' ? 'text-white' : 'text-purple-deep'}`}>
          {kind === 'video' ? <Play className="w-6 h-6 fill-current" aria-hidden="true" /> : <Icon className="w-7 h-7" strokeWidth={1.5} aria-hidden="true" />}
          <span className="@max-[90px]:hidden text-small font-semibold">{file.kind === 'link' ? linkProvider(file.url) : label}</span>
        </span>
      )}
    </span>
  );
};

export default FileThumb;
