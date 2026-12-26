import React, { useEffect, useRef, useState } from 'react';
import { Check, MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';

// A menu that grows out of its trigger. Arrow keys move, Esc closes and gives
// focus back. floating: opens over everything, for a trigger inside something
// that scrolls. items: [{ label, hint, icon, onClick, danger, disabled, checked } | 'line' | falsy]
export const DropMenu = ({ items, label = 'More actions', trigger, className, align = 'right', side = 'bottom', width = 'w-56', floating = false }) => {
  const [open, setOpen] = useState(false);
  const [spot, setSpot] = useState(null);
  const box = useRef(null);
  const button = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    const first = box.current?.querySelector('[role="menuitemradio"][aria-checked="true"]') || box.current?.querySelector('[role^="menuitem"]');
    first?.focus({ preventScroll: true });
    const shut = () => setOpen(false);
    if (floating) window.addEventListener('resize', shut);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', shut); };
  }, [open, floating]);
  const toggle = () => {
    if (floating && !open) {
      const r = button.current.getBoundingClientRect();
      setSpot({ position: 'fixed', margin: 0, right: 'auto', left: Math.max(8, Math.min(r.left, window.innerWidth - 232)), ...(side === 'top' ? { bottom: window.innerHeight - r.top + 6, top: 'auto' } : { top: r.bottom + 6, bottom: 'auto' }) });
    }
    setOpen((v) => !v);
  };

  const shown = items.filter(Boolean);
  if (!shown.some((i) => i !== 'line')) return null;

  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...box.current.querySelectorAll('[role^="menuitem"]:not(:disabled)')];
    const at = all.indexOf(document.activeElement);
    all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
  };

  return (
    <div ref={box} className={cn('relative inline-flex', className)} onKeyDown={onKeyDown}>
      {React.cloneElement(trigger || <button type="button" className="btn-icon"><MoreHorizontal className="w-[18px] h-[18px]" /></button>, {
        ref: button,
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        ...(trigger ? {} : { 'aria-label': label, title: label }),
        onClick: (e) => { e.stopPropagation(); toggle(); }
      })}
      {open && (
        <div
          role="menu"
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
          className={cn('menu absolute z-50', width, align === 'right' ? 'right-0' : 'left-0', side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5')}
          style={{ transformOrigin: `${side === 'top' ? 'bottom' : 'top'} ${align}`, ...(floating && spot) }}
        >
          {shown.map((item, i) => (item === 'line'
            ? <div key={i} className="my-1.5 h-px bg-line" role="separator" />
            : (
              <button
                key={item.label}
                type="button"
                role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                disabled={item.disabled}
                onClick={() => { setOpen(false); button.current?.focus({ preventScroll: true }); item.onClick(); }}
                className={cn('menu-item disabled:opacity-40', item.danger && 'text-bad hover:bg-bad-soft [&>svg]:text-bad')}
              >
                {item.icon && <item.icon aria-hidden="true" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.label}</span>
                  {item.hint && <span className="block text-tiny text-mute">{item.hint}</span>}
                </span>
                {item.checked && <Check aria-hidden="true" className="!text-purple-deep" />}
              </button>
            )))}
        </div>
      )}
    </div>
  );
};

export default DropMenu;
