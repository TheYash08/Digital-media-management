import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, ChevronDown, ListOrdered, FileText, SquarePen } from 'lucide-react';

// One "New task" button. The main part opens the quick form; the arrow offers
// the bulk options (several at once, or straight from a client's script PDF).
export const NewTaskMenu = ({ onSingle, clientId = '' }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const q = clientId && clientId !== 'none' ? `clientId=${clientId}` : '';
  const go = (extra) => { setOpen(false); navigate(`/tasks/bulk${[q, extra].filter(Boolean).length ? '?' + [q, extra].filter(Boolean).join('&') : ''}`); };

  const items = [
    { icon: SquarePen, label: 'One task', hint: 'Quick form', onClick: () => { setOpen(false); onSingle(); } },
    { icon: ListOrdered, label: 'Several at once', hint: 'Numbered titles or a pasted list', onClick: () => go('') },
    { icon: FileText, label: "From a script PDF", hint: 'One task per script in the file', onClick: () => go('method=pdf') }
  ];

  return (
    <div className="relative inline-flex" ref={ref}>
      <button onClick={onSingle} className="btn-ink rounded-r-none pr-3">
        <Plus className="w-3.5 h-3.5" /> New task
      </button>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More ways to add tasks"
        className="btn-ink rounded-l-none px-2 border-l border-card/15"
      >
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-1.5 w-64 bg-card rounded-xl shadow-dropdown z-40 p-1.5">
          {items.map(({ icon: Icon, label, hint, onClick }) => (
            <button
              key={label}
              role="menuitem"
              onClick={onClick}
              className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left hover:bg-paper-2 transition-colors"
            >
              <Icon className="w-4 h-4 mt-0.5 text-mute" />
              <span>
                <span className="block text-[13px] text-ink font-medium">{label}</span>
                <span className="block text-[11.5px] text-mute">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default NewTaskMenu;
