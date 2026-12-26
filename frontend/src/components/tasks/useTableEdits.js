import { useCallback, useEffect, useRef, useState } from 'react';
import taskService from '../../services/taskService';
import { inSheet } from '../../utils/taskSheets';

// Saving what is typed, filled, pasted or cleared in the table, and undo.
//
// Changes show at once and are saved one after the other, in the order they were
// made, so an older answer can never undo a newer change. The server says what
// each cell held before; undo sends that back together with what the cell should
// still hold, and the server leaves alone what somebody else changed since.

const STEP = 200; // rows in one request
const KEEP = 100; // steps back
const none = () => ({ saved: new Map(), left: new Map(), entries: [], refused: [], undone: null, failed: false });
export const reverse = (done) => done.map((d) => ({ id: d.id, changes: d.before, was: d.after }));

const withChanges = (t, changes, clients) => ({
  ...t, ...changes,
  ...(changes.custom && { custom: Object.fromEntries(Object.entries({ ...t.custom, ...changes.custom }).filter(([, v]) => v !== null)) }),
  ...(changes.clientId !== undefined && { clientName: clients.find((c) => c.id === changes.clientId)?.name || null })
});

// here      the open sheet or client; a task that no longer fits leaves it
// onLeft    (from, [{ before, after }], undo): say so
// onRefused ([{ title, key, message }]): what was not saved, and why
export const useTableEdits = (props) => {
  const live = useRef(props);
  live.current = props;
  const line = useRef(Promise.resolve());
  const waiting = useRef(0);
  const batch = useRef(none()); // since the last time nothing was waiting
  const past = useRef([]);
  const future = useRef([]);
  const [can, setCan] = useState({ undo: false, redo: false });
  const place = props.here?.place || 'all';

  const look = () => setCan({ undo: past.current.length > 0, redo: future.current.length > 0 });
  // Undo stays in the client you are looking at: it never changes tasks you can't see.
  useEffect(() => { past.current = []; future.current = []; look(); }, [place]);
  useEffect(() => {
    const leaving = (e) => { if (waiting.current) e.preventDefault(); };
    window.addEventListener('beforeunload', leaving);
    return () => window.removeEventListener('beforeunload', leaving);
  }, []);

  const show = (rows) => {
    const by = new Map(rows.map((r) => [r.id, r.changes]));
    const { here, timeZone, tasks, clients, setTasks } = live.current;
    if (here) {
      tasks.forEach((t) => {
        const c = by.get(t.id);
        if (c && (c.clientId !== undefined || c.deadline !== undefined) && !batch.current.left.has(t.id) && inSheet(t, here, timeZone)) batch.current.left.set(t.id, { from: here, before: t });
      });
    }
    setTasks((cur) => cur.map((t) => (by.has(t.id) ? withChanges(t, by.get(t.id), clients) : t)));
  };

  // Everything is saved: show what the server has, and say what needs saying.
  const settle = () => {
    const b = batch.current;
    batch.current = none();
    const { here, timeZone, tasks, setTasks, setTotal, setSelected, reload, onLeft, onRefused, say } = live.current;
    const shown = new Set(tasks.map((t) => t.id));
    const isHere = (from) => !!here && from.id === here.id && from.place === here.place;
    const gone = [...b.left.values()].map((l) => ({ ...l, after: b.saved.get(l.before.id) })).filter((l) => l.after && !inSheet(l.after, l.from, timeZone));
    const returned = [...b.saved.values()].some((t) => !shown.has(t.id) && (!here || inSheet(t, here, timeZone)));
    if (b.failed || b.refused.length || returned) reload();
    else {
      const out = new Set(gone.filter((l) => isHere(l.from)).map((l) => l.after.id));
      setTasks((cur) => cur.filter((t) => !out.has(t.id)).map((t) => b.saved.get(t.id) || t));
      setTotal((n) => n - out.size);
    }
    setSelected((cur) => (cur && b.saved.has(cur.id) ? { ...cur, ...b.saved.get(cur.id) } : cur));
    if (b.undone) {
      const away = b.undone.ids.map((id) => b.saved.get(id)).filter((t) => t && here && !inSheet(t, here, timeZone));
      if (away.length && !b.refused.length) say(`${b.undone.word}. ${away.length === 1 ? `“${away[0].title.slice(0, 60)}” isn’t` : `${away.length} tasks aren’t`} in ${here.name}.`, 'info');
    } else if (gone.length) onLeft(gone[0].from, gone.filter((l) => l.from.id === gone[0].from.id && l.from.place === gone[0].from.place), () => takeBack(b.entries));
    if (b.refused.length) onRefused(b.refused.map((p) => ({ ...p, title: b.saved.get(p.id)?.title || tasks.find((t) => t.id === p.id)?.title || 'A task that is gone' })), gone.length > 0 && !b.undone);
  };

  // job(): what to save, decided when its turn comes. Null: nothing after all.
  const queue = (job) => {
    waiting.current += 1;
    const work = line.current.then(async () => {
      const j = job();
      let ok = true;
      if (j) {
        const b = batch.current;
        const done = [];
        let i = 0;
        try {
          for (; i < j.rows.length; i += STEP) {
            const part = j.rows.slice(i, i + STEP);
            const res = await (j.whole ? taskService.changeMany(part.map((r) => r.id), part[0].changes) : taskService.changeRows(part));
            res.tasks.forEach((t) => b.saved.set(t.id, t));
            done.push(...res.done);
            b.refused.push(...res.problems);
          }
        } catch (err) {
          ok = false;
          b.failed = true;
          live.current.say(`Not saved: ${err instanceof TypeError ? 'the connection dropped. Try again.' : err.message}`, 'error');
          j.unsaved?.(i);
        }
        if (done.length) { j.saved({ done }); b.undone = j.word ? { word: j.word, ids: done.map((d) => d.id) } : null; }
        look();
      }
      waiting.current -= 1;
      if (waiting.current === 0) settle();
      return ok;
    });
    line.current = work.catch(() => {});
    return work;
  };

  // rows: [{ id, changes }]. whole: the same change on all of them, all or nothing.
  // refused: cells that were already found wrong here, [{ id, key, message }].
  const edit = useCallback((rows, { whole = false, refused = [] } = {}) => {
    batch.current.refused.push(...refused);
    if (!rows.length) { if (!waiting.current && refused.length) settle(); return Promise.resolve(false); }
    show(rows);
    const at = live.current.here?.place || 'all';
    return queue(() => ({
      rows, whole,
      saved: (entry) => {
        if ((live.current.here?.place || 'all') !== at) return;
        past.current = [...past.current, entry].slice(-KEEP);
        future.current = [];
        batch.current.entries.push(entry);
      }
    }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Takes one entry back and puts what it takes to do it again on the other pile.
  const run = (entry, to, from, word) => {
    const rows = reverse(entry.done);
    show(rows);
    return { rows, word, saved: (e) => { to.current = [...to.current, e]; }, unsaved: (i) => { from.current = [...from.current, { done: entry.done.slice(i) }]; } };
  };
  const step = (from, to, word) => queue(() => {
    const entry = from.current.at(-1);
    if (!entry) return null;
    from.current = from.current.slice(0, -1);
    return run(entry, to, from, word);
  });
  const undo = useCallback(() => step(past, future, 'Undone'), []); // eslint-disable-line react-hooks/exhaustive-deps
  const redo = useCallback(() => step(future, past, 'Redone'), []); // eslint-disable-line react-hooks/exhaustive-deps
  // The Undo button in a message: these changes, unless they were taken back already.
  const takeBack = (entries) => [...entries].reverse().forEach((entry) => queue(() => {
    if (!past.current.includes(entry)) return null;
    past.current = past.current.filter((e) => e !== entry);
    return run(entry, future, past, 'Undone');
  }));
  // The same for a change made outside the table, in the task's own panel.
  const putBack = (done) => queue(() => run({ done }, future, past, 'Undone'));

  return { edit, undo, redo, putBack, canUndo: can.undo, canRedo: can.redo };
};

export default useTableEdits;
