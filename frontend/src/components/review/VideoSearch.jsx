import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import reviewService from '../../services/reviewService';
import { Dialog } from '../ui/dialog';

// Find any video by its name, project or client.
export const VideoSearch = ({ onClose }) => {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null); // { q, items } or { error }
  const text = q.trim();
  useEffect(() => {
    if (text.length < 2) { setFound(null); return undefined; }
    let old = false;
    const t = setTimeout(() => {
      reviewService.search(text).then((res) => { if (!old) setFound({ items: res.items }); }).catch((err) => { if (!old) setFound({ error: err.message }); });
    }, 200);
    return () => { old = true; clearTimeout(t); };
  }, [text]);
  return (
    <Dialog title="Search videos" onClose={onClose}>
      <input data-autofocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Video, project or client" aria-label="Search videos" className="field" />
      <div className="mt-2 -mx-2 h-[40dvh] overflow-y-auto" aria-live="polite">
        {!found ? <p className="p-3 text-body text-mute">{text.length < 2 ? 'Type at least two letters.' : 'Searching…'}</p>
          : found.error ? <p className="p-3 text-body text-bad">{found.error}</p>
            : !found.items.length ? <p className="p-3 text-body text-mute">No video matches “{text}”.</p>
              : found.items.map((v) => (
                <button key={v.id} type="button" onClick={() => { onClose(); navigate(`/reviews/item/${v.id}`); }} className="menu-item min-h-12">
                  <span className="min-w-0"><span className="block font-semibold truncate">{v.name}</span><span className="block text-small text-mute truncate">{[v.clientName, v.projectName].filter(Boolean).join(', ')}</span></span>
                </button>
              ))}
      </div>
    </Dialog>
  );
};

export default VideoSearch;
