import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

// A small panel that opens from a button and stays open while you use it
// (a menu closes after one choice). children: (close) => what's inside.
export const Popover = ({ trigger, label, children, className, side = 'bottom', align = 'right', width = 'w-72' }) => {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  const close = () => { setOpen(false); button.current?.focus({ preventScroll: true }); };
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <div ref={box} className={cn('relative inline-flex', className)} onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      {React.cloneElement(trigger, { ref: button, 'aria-haspopup': 'dialog', 'aria-expanded': open, 'aria-label': trigger.props['aria-label'] || label, title: trigger.props.title || label, onClick: () => setOpen((v) => !v) })}
      {open && (
        <div role="dialog" aria-label={label}
          className={cn('menu absolute z-50 max-h-[40dvh] side:max-h-[min(60dvh,380px)] overflow-y-auto', width, align === 'right' ? 'right-0' : 'left-0', side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5')}
          style={{ transformOrigin: `${side === 'top' ? 'bottom' : 'top'} ${align}` }}>
          {children(close)}
        </div>
      )}
    </div>
  );
};

export default Popover;
