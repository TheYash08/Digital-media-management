import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Minus, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { Dialog } from '../ui/dialog';
import Avatar from './Avatar';

const VIEW = 256; // the crop circle on screen
const SAVED = 512; // the saved picture, sharp enough for the biggest place it shows
const MAX_ZOOM = 4;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

// Uploaded photos, not the drawn initials new accounts start with.
export const hasPhoto = (user) => !!user?.avatarUrl && !user.avatarUrl.startsWith('data:image/svg');

// Pick a picture, drag and zoom it inside the circle, save. Only the cropped
// square is sent, so nothing else in the file (like where it was taken) leaves the device.
export const PhotoDialog = ({ onClose }) => {
  const { user, savePhoto, removePhoto, isSharedDemo } = useAuth();
  const { showToast } = useNotifications();
  const picker = useRef(null);
  const drag = useRef(null);
  const [picture, setPicture] = useState(null); // { img, url }
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 }); // the point of the picture in the middle of the circle
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const url = picture?.url;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const choose = (file) => {
    if (!file) return;
    setError('');
    const next = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { setPicture({ img, url: next }); setZoom(1); setCenter({ x: 0.5, y: 0.5 }); };
    img.onerror = () => { URL.revokeObjectURL(next); setError('That file could not be opened as a picture. Try a JPG or PNG.'); };
    img.src = next;
  };

  // Size of the whole picture on screen at a zoom, and a centre that keeps the circle filled.
  const sizeAt = (z) => {
    const { naturalWidth: w, naturalHeight: h } = picture.img;
    const scale = (VIEW / Math.min(w, h)) * z;
    return { w: w * scale, h: h * scale };
  };
  const inside = (c, z) => {
    const { w, h } = sizeAt(z);
    return { x: clamp(c.x, VIEW / 2 / w, 1 - VIEW / 2 / w), y: clamp(c.y, VIEW / 2 / h, 1 - VIEW / 2 / h) };
  };
  const zoomTo = (z) => { const next = clamp(z, 1, MAX_ZOOM); setZoom(next); setCenter((c) => inside(c, next)); };
  const move = (dx, dy, from = center) => { const { w, h } = sizeAt(zoom); setCenter(inside({ x: from.x - dx / w, y: from.y - dy / h }, zoom)); };
  const onKeyDown = (e) => {
    const step = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key];
    if (step) { e.preventDefault(); move(...step); }
  };

  const finish = async (what, run) => {
    setError('');
    setBusy(what);
    const res = await run();
    setBusy('');
    if (!res.success) { setError(res.message); return; }
    showToast(res.message, 'success');
    onClose();
  };
  const save = () => finish('save', async () => {
    const { img } = picture;
    const side = Math.min(img.naturalWidth, img.naturalHeight) / zoom;
    const canvas = document.createElement('canvas');
    canvas.width = SAVED;
    canvas.height = SAVED;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // behind see-through PNGs
    ctx.fillRect(0, 0, SAVED, SAVED);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, center.x * img.naturalWidth - side / 2, center.y * img.naturalHeight - side / 2, side, side, 0, 0, SAVED, SAVED);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    return blob ? savePhoto(blob) : { success: false, message: 'That picture could not be prepared. Try another one.' };
  });

  const shown = picture && sizeAt(zoom);
  return (
    <Dialog title="Profile photo" onClose={onClose} width="max-w-sm">
      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Choose a picture" onChange={(e) => { choose(e.target.files[0]); e.target.value = ''; }} />
      {error && <p role="alert" className="mb-4 rounded-lg bg-bad-soft text-bad px-3 py-2.5 text-body">{error}</p>}
      {picture ? (
        <>
          <div
            role="group" tabIndex={0} data-autofocus aria-label="Your photo. Drag it, or use the arrow keys, to move it inside the circle."
            className="relative mx-auto rounded-full overflow-hidden bg-mist cursor-grab active:cursor-grabbing touch-none select-none"
            style={{ width: VIEW, height: VIEW }}
            onKeyDown={onKeyDown}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, center }; }}
            onPointerMove={(e) => { if (drag.current) move(e.clientX - drag.current.x, e.clientY - drag.current.y, drag.current.center); }}
            onPointerUp={() => { drag.current = null; }}
            onPointerCancel={() => { drag.current = null; }}
          >
            <img src={picture.url} alt="" draggable={false} className="absolute max-w-none pointer-events-none"
              style={{ width: shown.w, height: shown.h, left: VIEW / 2 - center.x * shown.w, top: VIEW / 2 - center.y * shown.h }} />
          </div>
          <div className="mt-4 mx-auto max-w-64 flex items-center gap-1">
            <button type="button" className="btn-icon" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => zoomTo(zoom - 0.25)}><Minus className="w-4 h-4" /></button>
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} aria-label="Zoom" className="flex-1 min-w-0 accent-purple" />
            <button type="button" className="btn-icon" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => zoomTo(zoom + 0.25)}><Plus className="w-4 h-4" /></button>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" disabled={!!busy} onClick={() => picker.current.click()} className="btn-line">Choose another</button>
            <button type="button" disabled={!!busy} onClick={save} className="btn-ink">{busy ? 'Saving…' : 'Save photo'}</button>
          </div>
        </>
      ) : (
        <>
          <div className="flex justify-center py-2"><Avatar name={user?.name} src={user?.avatarUrl} size={160} /></div>
          <p className="mt-3 text-body text-mute text-center">{isSharedDemo ? 'This is a shared demo account, so its photo stays as it is. Sign up for your own account to add one.' : 'Your team sees this next to your name.'}</p>
          {!isSharedDemo && (
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {hasPhoto(user) && <button type="button" disabled={!!busy} onClick={() => finish('remove', removePhoto)} className="btn-line"><Trash2 className="w-4 h-4" /> {busy ? 'Removing…' : 'Remove'}</button>}
              <button type="button" data-autofocus disabled={!!busy} onClick={() => picker.current.click()} className="btn-ink"><ImagePlus className="w-4 h-4" /> {hasPhoto(user) ? 'Change photo' : 'Choose photo'}</button>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
};

export default PhotoDialog;
