import { useEffect, useRef } from 'react';

// Calls fn every `ms` while the tab is visible, and once when it becomes
// visible again. Comments from the client show up without a reload.
export const usePolling = (fn, ms = 5000, enabled = true) => {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    if (!enabled) return undefined;
    let timer = null;
    const tick = () => { if (document.visibilityState === 'visible') saved.current(); };
    timer = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [ms, enabled]);
};

export default usePolling;
