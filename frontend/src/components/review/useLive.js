import { useEffect, useRef, useState } from 'react';

// Listens for "something changed" events and calls onChange (debounced).
// getInfo() asks the API where to listen: { mode: 'local' | 'ably', url } or
// { mode: 'off' }. Returns true while connected, so callers can poll less.
// Any failure just leaves the page on polling.
export const useLive = (getInfo, onChange, enabled = true, key = '') => {
  const [connected, setConnected] = useState(false);
  const saved = useRef(onChange);
  saved.current = onChange;
  const getRef = useRef(getInfo);
  getRef.current = getInfo;

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return undefined;
    let source = null;
    let stopped = false;
    let timer = null;
    let retry = null;
    let failures = 0;

    const fire = () => {
      clearTimeout(timer);
      timer = setTimeout(() => saved.current(), 250);
    };

    const connect = async () => {
      if (stopped) return;
      let info;
      try { info = await getRef.current(); } catch { info = { mode: 'off' }; }
      if (stopped || !info || info.mode === 'off' || !info.url) { setConnected(false); return; }
      source = new EventSource(info.url);
      source.onopen = () => { failures = 0; setConnected(true); };
      source.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg && (msg.name || msg.data)) fire();
        } catch { /* ignore keep-alives */ }
      };
      source.onerror = () => {
        // Tokens expire and servers restart: get a fresh URL, backing off.
        setConnected(false);
        source?.close();
        failures += 1;
        if (failures > 6) return;
        retry = setTimeout(connect, Math.min(30000, 2000 * failures));
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(retry);
      source?.close();
      setConnected(false);
    };
  }, [enabled, key]);

  return connected;
};

export default useLive;
