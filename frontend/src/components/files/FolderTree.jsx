import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Folder, FolderOpen } from 'lucide-react';

export const childrenOf = (folders) => {
  const kids = new Map();
  (folders || []).forEach((f) => {
    const key = f.parentId || 'root';
    if (!kids.has(key)) kids.set(key, []);
    kids.get(key).push(f);
  });
  kids.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })));
  return kids;
};

// Every folder of one client. Click to go there, or drop files on a row.
export const FolderTree = ({ spaceName, folders, path, here, onGo, onAll, allLabel = 'All clients', dropProps, dropTarget }) => {
  const kids = useMemo(() => childrenOf(folders), [folders]);
  const [open, setOpen] = useState(() => new Set());
  const pathKey = path.map((p) => p.id).join();
  // The way to the folder you're in is always unfolded.
  useEffect(() => { setOpen((cur) => new Set([...cur, ...pathKey.split(',').filter(Boolean)])); }, [pathKey]);
  const toggle = (id) => setOpen((cur) => { const next = new Set(cur); if (!next.delete(id)) next.add(id); return next; });

  const row = (f, depth) => {
    const inside = kids.get(f.id || 'root') || [];
    const root = !f.id;
    const isOpen = root || open.has(f.id);
    const on = (f.id || null) === here;
    const target = dropTarget === (f.id || 'root');
    const Icon = isOpen && inside.length ? FolderOpen : Folder;
    return (
      <li key={f.id || 'root'}>
        <div {...dropProps(f.id)} style={{ paddingLeft: root ? 0 : (depth - 1) * 14 }}
          className={`flex items-center rounded-lg transition-colors ${target ? 'bg-purple text-white' : on ? 'bg-purple-soft text-ink' : 'text-ink hover:bg-mist'}`}>
          {!root && (inside.length > 0
            ? <button type="button" onClick={() => toggle(f.id)} aria-expanded={isOpen} aria-label={`${isOpen ? 'Fold' : 'Unfold'} ${f.name}`} className="w-6 h-9 shrink-0 flex items-center justify-center rounded"><ChevronRight className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-90' : ''}`} /></button>
            : <span className="w-6 shrink-0" />)}
          <button type="button" onClick={() => onGo(f.id)} aria-current={on ? 'page' : undefined} className={`flex-1 min-w-0 h-9 flex items-center gap-2 pr-2 text-left text-body rounded-lg ${root ? 'pl-2 font-semibold' : on ? 'font-semibold' : ''}`}>
            {!root && <Icon className={`w-4 h-4 shrink-0 ${target ? '' : on ? 'text-purple' : 'text-mute'}`} aria-hidden="true" />}
            <span className="truncate">{f.name}</span>
          </button>
        </div>
        {isOpen && inside.length > 0 && <ul>{inside.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <nav aria-label="Folders" className="flex-1 min-h-0 overflow-y-auto px-3 py-4">
      <button type="button" onClick={onAll} className="flex items-center gap-2 h-9 px-2 rounded-lg text-body text-mute hover:text-ink hover:bg-mist w-full"><ArrowLeft className="w-4 h-4" /> {allLabel}</button>
      <ul className="mt-1">{row({ id: null, name: spaceName }, 0)}</ul>
    </nav>
  );
};

export default FolderTree;
