import React, { useEffect, useState } from 'react';
import fileService from '../../services/fileService';
import { kindKey, previewType } from '../files/fileUtils';
import FileThumb from '../files/FileThumb';

const PICTURE_LIMIT = 12 * 1024 * 1024;
export const hasPicture = (f) => f.kind !== 'link' && (f.size || 0) < PICTURE_LIMIT && (kindKey(f) === 'image' || previewType(f) === 'video');

// The picture that stands for each client: their newest image, else a video.
// Key 'none' is the agency's own files.
export const coversOf = (files) => {
  const out = new Map();
  (files || []).filter(hasPicture).forEach((f) => {
    const key = f.clientId || 'none';
    const have = out.get(key);
    if (!have || (kindKey(have) !== 'image' && kindKey(f) === 'image')) out.set(key, f);
  });
  return out;
};

// Same covers on Clients as on Files, so a client looks the same everywhere.
export const useClientCovers = () => {
  const [covers, setCovers] = useState(new Map());
  useEffect(() => {
    let alive = true;
    fileService.list().then((r) => { if (alive) setCovers(coversOf(r.files)); }).catch(() => { /* drawn covers are fine */ });
    return () => { alive = false; };
  }, []);
  return (id) => (covers.has(id) ? <FileThumb file={covers.get(id)} fit="object-cover" className="!absolute inset-0" /> : undefined);
};
