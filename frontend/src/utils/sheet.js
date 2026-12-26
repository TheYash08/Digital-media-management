// Reading what comes out of a spreadsheet: CSV files, cells copied from Google
// Sheets or Excel, and the many ways people write a date.

const countOutsideQuotes = (line, ch) => {
  let n = 0;
  let quoted = false;
  const paired = line.split('"').length % 2 === 1; // a single " is just an inch mark
  for (const c of line) { if (c === '"' && paired) quoted = !quoted; else if (c === ch && !quoted) n += 1; }
  return n;
};

// Text -> rows of cells. Handles quotes, commas and line breaks inside a cell,
// and files that use ; or tabs. Copied cells always use tabs.
// blank: keep empty rows, for cells that go back in the same places.
export const parseSheet = (text, delimiter = null, { blank = false } = {}) => {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const first = src.slice(0, src.indexOf('\n') + 1 || src.length);
  const by = delimiter || ['\t', ',', ';'].map((d) => [d, countOutsideQuotes(first, d)]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === by) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const clean = rows.map((r) => r.map((v) => v.trim())).filter((r) => blank || r.some(Boolean));
  const width = clean.reduce((n, r) => Math.max(n, r.length), 0);
  return clean.map((r) => (r.length === width ? r : [...r, ...Array(width - r.length).fill('')]));
};

// Rows of cells -> text that Google Sheets, Excel and parseSheet read back as cells.
export const toCells = (rows) => rows.map((r) => r.map((v) => (/[\t\n]|^"/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join('\t')).join('\n')
  + (rows.length > 1 || !rows[0]?.some(Boolean) ? '\n' : ''); // so an empty last row isn't lost

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');
const make = (y, m, d) => {
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d && y >= 2000 && y <= 2100 ? `${y}-${pad(m)}-${pad(d)}` : null;
};
const fullYear = (y) => (y < 100 ? 2000 + y : y);
// A date without a year means the nearest one: "5 Jan" in December is next month.
const nearest = (m, d) => {
  const now = new Date();
  const y = now.getFullYear();
  const best = [y - 1, y, y + 1].map((x) => [x, Math.abs(new Date(x, m - 1, d) - now)]).sort((a, b) => a[1] - b[1])[0][0];
  return make(best, m, d);
};

// "24/12/2026", "Dec 24, 2026 5:00 PM", "24-Dec-26", "2026-12-24"... -> "2026-12-24", or null.
// order: 'dmy' or 'mdy', for dates written only in numbers.
export const parseDay = (value, order = 'dmy') => {
  const v = String(value || '').split(/→|\sto\s/)[0].trim().toLowerCase();
  if (!v) return null;
  let m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (m) return make(+m[1], +m[2], +m[3]);
  m = v.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}|\d{2}))?(?!\d)/);
  if (m) {
    const [d, mo] = order === 'mdy' ? [+m[2], +m[1]] : [+m[1], +m[2]];
    return m[3] ? make(fullYear(+m[3]), mo, d) : nearest(mo, d);
  }
  const month = v.match(/(?:^|[^a-z])(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/);
  if (!month) return null;
  const mo = MONTHS.indexOf(month[1]) + 1;
  const rest = v.replace(/\d{1,2}:\d{2}.*$/, '');
  const year = rest.match(/\b(20\d{2})\b/);
  const numbers = [...rest.replace(/\b20\d{2}\b/, '').matchAll(/\d{1,2}/g)].map((x) => +x[0]);
  if (!numbers.length) return null;
  if (year) return make(+year[1], mo, numbers[0]);
  return numbers.length > 1 ? make(fullYear(numbers[1]), mo, numbers[0]) : nearest(mo, numbers[0]);
};

// Whether a column of dates is day first or month first. `sure` is false when
// every date could be read both ways.
export const dayOrder = (values) => {
  let dmy = false;
  let mdy = false;
  for (const v of values) {
    const m = String(v).match(/^\s*(\d{1,2})[-/.](\d{1,2})(?!\d)/);
    if (!m) continue;
    if (+m[1] > 12) dmy = true;
    if (+m[2] > 12) mdy = true;
  }
  const numeric = values.some((v) => /^\s*\d{1,2}[-/.]\d{1,2}(?!\d)/.test(String(v)));
  return { order: mdy && !dmy ? 'mdy' : 'dmy', sure: !numeric || dmy !== mdy };
};

// Tasks are due at a moment; a day in the table means 6 in the evening, or the
// time the task already had.
export const dueAt = (day, keep = null) => {
  const [y, m, d] = day.split('-').map(Number);
  const at = keep ? new Date(keep) : new Date(y, m - 1, d, 18, 0, 0, 0);
  at.setFullYear(y, m - 1, d);
  return at.toISOString();
};
export const dayOf = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const saveText = (name, text, type = 'text/csv;charset=utf-8') => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
