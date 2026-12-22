import { useSyncExternalStore } from 'react';

// Day, Night, or whatever the device uses. Kept on this device. Only the
// signed-in app changes; the public site stays light and the review room dark.
const KEY = 'velnox_theme';
export const THEMES = ['day', 'night', 'system'];
const device = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();

const read = () => { try { const v = localStorage.getItem(KEY); return THEMES.includes(v) ? v : 'system'; } catch { return 'system'; } };
let choice = read();

const tell = () => listeners.forEach((fn) => fn());
device.addEventListener('change', tell);
// Another tab changed it.
window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { choice = read(); tell(); } });

export const setTheme = (next) => {
  choice = next;
  try { localStorage.setItem(KEY, next); } catch { /* private window: lasts until it closes */ }
  tell();
};

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

// { choice: 'day' | 'night' | 'system', night: true or false, scope: classes for an app root }
export const useTheme = () => {
  const picked = useSyncExternalStore(subscribe, () => choice);
  const night = useSyncExternalStore(subscribe, () => choice === 'night' || (choice === 'system' && device.matches));
  return { choice: picked, night, scope: night ? 'app dark' : 'app' };
};
