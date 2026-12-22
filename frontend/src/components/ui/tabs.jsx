import React, { useId, useRef } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

const glide = { type: 'tween', duration: 0.2, ease: [0.2, 0.8, 0.2, 1] };

// Tabs whose highlight slides to the one you pick. tabs: [{ id, label, count, icon }]
// look="line" underlines (page sections); look="pill" fills (switches).
export const SlideTabs = ({ tabs, value, onChange, look = 'line', label, className, dark = false }) => {
  const id = useId();
  const box = useRef(null);
  const onKeyDown = (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(tabs.findIndex((t) => t.id === value) + step + tabs.length) % tabs.length];
    onChange(next.id);
    box.current?.querySelector(`[data-tab="${next.id}"]`)?.focus();
  };
  const pill = look === 'pill';
  return (
    <div ref={box} role="tablist" aria-label={label} onKeyDown={onKeyDown}
      className={cn('flex items-center overflow-x-auto no-scrollbar', pill ? cn('gap-0.5 p-1 rounded-full w-fit', dark ? 'bg-white/[0.08]' : 'bg-mist') : 'gap-5 border-b border-line', className)}>
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button key={t.id} type="button" role="tab" data-tab={t.id} aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onChange(t.id)}
            aria-label={t.name}
            className={cn('relative shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap font-semibold transition-colors duration-150',
              pill ? 'h-8 px-3 rounded-full text-small pointer-coarse:h-9' : 'h-11 text-body',
              on ? (dark ? 'text-white' : 'text-ink') : (dark ? 'text-mute-dark hover:text-white' : 'text-mute hover:text-ink'))}>
            {on && (
              <motion.span layoutId={id} transition={glide} aria-hidden="true"
                className={cn('absolute', pill ? cn('inset-0 rounded-full', dark ? 'bg-white/[0.14]' : 'bg-white ring-1 ring-line dark:!bg-ink-4 dark:ring-0') : 'inset-x-0 bottom-0 h-[3px] rounded-t-full bg-purple')} />
            )}
            {t.icon && <t.icon className="relative w-4 h-4" aria-hidden="true" />}
            {t.label && <span className="relative">{t.label}</span>}
            {t.count > 0 && <span className={cn('relative num text-tiny', on ? 'text-purple' : 'text-mute', dark && 'text-purple-bright')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
};

export default SlideTabs;
