import { useCallback, useRef } from 'react';

// Keeps an open video page up to date cheaply. The page loads once; after that
// it asks only for the comments that changed, and loads again just when the
// video itself did (a new version, a decision, a rename).
const LINKS_LAST = 3 * 3600 * 1000; // signed file links run out after 4 hours

export const useReviewSync = ({ load, fetchChanges, apply }) => {
  const at = useRef(null);
  const busy = useRef(false);
  const again = useRef(false);
  const latest = useRef(null);
  latest.current = { load, fetchChanges, apply };

  // Call with every full response.
  const loaded = useCallback((res) => { at.current = { now: res.now, stamp: res.stamp, time: Date.now() }; }, []);

  const sync = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    try {
      const from = at.current;
      if (!from || Date.now() - from.time > LINKS_LAST) { await latest.current.load(); return; }
      const res = await latest.current.fetchChanges(from.now);
      if (at.current !== from) return; // a full load finished meanwhile
      if (res.stamp !== from.stamp) { await latest.current.load(); return; }
      at.current = { ...from, now: res.now };
      latest.current.apply(res);
    } catch {
      await latest.current.load(); // says what's wrong: signed out, deleted, link turned off
    } finally {
      busy.current = false;
      if (again.current) { again.current = false; sync(); }
    }
  }, []);

  return { loaded, sync };
};

export default useReviewSync;
