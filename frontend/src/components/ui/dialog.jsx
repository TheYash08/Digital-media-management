import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from '../../utils/theme';

// Keeps Tab inside the window, focuses it on open and gives focus back after.
export const useFocusTrap = (ref, active = true) => {
  useEffect(() => {
    if (!active || !ref.current) return undefined;
    const before = document.activeElement;
    const node = ref.current;
    if (!node.contains(document.activeElement)) (node.querySelector('[data-autofocus]') || node).focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key !== 'Tab') return;
      const all = [...node.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter((x) => x.offsetParent !== null);
      if (!all.length) return;
      const first = all[0];
      const last = all[all.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === node)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    node.addEventListener('keydown', onKey);
    return () => { node.removeEventListener('keydown', onKey); before?.focus?.({ preventScroll: true }); };
  }, [ref, active]);
};

// A small window in the middle; on phones it sits at the bottom, by the thumb.
export const Dialog = ({ title, onClose, children, footer, width = 'max-w-md', className }) => {
  const ref = useRef(null);
  const theme = useTheme();
  // The review room is always dark, and so are the windows it opens.
  const scope = /^\/(r|reviews\/item)\//.test(window.location.pathname) ? 'app dark' : theme.scope;
  useFocusTrap(ref);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  // On the body, above everything else on the page.
  return createPortal(
    <div className={`${scope} fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 !bg-black/65 animate-fade-in`} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={cn('bg-white w-full rounded-t-2xl sm:rounded-2xl shadow-modal max-h-[88dvh] flex flex-col outline-none animate-slide-up sm:animate-pop', width, className)}>
        <div className="flex items-start justify-between gap-3 pl-6 pr-3 pt-4">
          <h2 className="text-section font-semibold text-ink pt-1.5">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon"><X className="w-[18px] h-[18px]" /></button>
        </div>
        <div className="px-6 pb-6 pt-1 overflow-y-auto">{children}</div>
        {footer && <div className="px-6 pb-6 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>,
    document.body
  );
};

// await confirmDialog({ title, body, action, danger }) -> true or false.
// Only for things that can't be undone; the body names what is lost.
let ask = null;
export const confirmDialog = (options) => (ask ? ask(options) : Promise.resolve(window.confirm(`${options.title}\n\n${options.body || ''}`)));

export const ConfirmHost = () => {
  const [open, setOpen] = useState(null);
  useEffect(() => {
    ask = (options) => new Promise((resolve) => setOpen({ ...options, resolve }));
    return () => { ask = null; };
  }, []);
  if (!open) return null;
  const done = (answer) => { open.resolve(answer); setOpen(null); };
  return (
    <Dialog title={open.title} onClose={() => done(false)} footer={(
      <>
        <button type="button" data-autofocus={open.danger ? '' : undefined} onClick={() => done(false)} className="btn-line">{open.cancel || 'Cancel'}</button>
        <button type="button" data-autofocus={open.danger ? undefined : ''} onClick={() => done(true)} className={open.danger ? 'btn-bad' : 'btn-ink'}>{open.action || 'OK'}</button>
      </>
    )}>
      <p className="text-body text-mute">{open.body}</p>
    </Dialog>
  );
};
