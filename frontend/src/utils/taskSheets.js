// Sheets are saved views of the task list, kept client by client. `place` is a
// client's id, 'none' for General (work without a client) or 'all' for everyone.
import { dayOf, dueAt } from './sheet';
import { monthKey, monthLabel, shiftMonth } from '../services/peopleService';

// Months are counted in the agency's time zone, like on the server.
const readers = new Map();
export const monthIn = (iso, timeZone) => {
  if (!readers.has(timeZone)) readers.set(timeZone, new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }));
  return readers.get(timeZone).format(new Date(iso)).slice(0, 7);
};
export const inPlace = (task, place) => place === 'all' || (task.clientId || 'none') === place;
export const inSheet = (task, sheet, timeZone) => inPlace(task, sheet.place)
  && (!sheet.month || (!!task.deadline && monthIn(task.deadline, timeZone) === sheet.month));

// The due date a new row starts with: in three days, or the last day of the
// month when that falls outside it.
export const firstDue = (month = '', timeZone = 'Asia/Kolkata') => {
  const soon = new Date();
  soon.setDate(soon.getDate() + 3);
  if (!month || dayOf(soon).startsWith(month)) return dayOf(soon);
  const [y, m] = month.split('-').map(Number);
  // Seen from far away, the evening of the last day can already be next month.
  const last = new Date(y, m, 0);
  while (last.getDate() > 20 && monthIn(dueAt(dayOf(last)), timeZone) !== month) last.setDate(last.getDate() - 1);
  return dayOf(last);
};

// A year back and a year ahead, plus the month that is already chosen.
export const monthOptions = (chosen = '') => {
  const list = Array.from({ length: 25 }, (_, i) => shiftMonth(monthKey(), i - 12));
  if (chosen && !list.includes(chosen)) list.push(chosen);
  return list.sort().map((m) => [m, monthLabel(m)]);
};

// The first month from now on that has no sheet here yet.
export const freeMonth = (sheets) => {
  let m = monthKey();
  for (let i = 0; i < 12 && sheets.some((s) => s.month === m); i++) m = shiftMonth(m, 1);
  return sheets.some((s) => s.month === m) ? monthKey() : m;
};
// "January", with the year only when that name is taken here.
export const suggestName = (month, taken) => {
  const long = monthLabel(month);
  const short = long.split(' ')[0];
  return taken.some((t) => t.toLowerCase() === short.toLowerCase()) ? long : short;
};
// What a sheet shows, in words: "for Avanse, due in January 2027".
export const aboutSheet = (s) => [s.clientName ? `for ${s.clientName}` : s.place === 'none' && 'without a client', s.month && `due in ${monthLabel(s.month)}`].filter(Boolean).join(', ');
