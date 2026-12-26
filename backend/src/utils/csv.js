// CSV for spreadsheets. A cell that starts like a formula gets a ' in front:
// otherwise a task called =HYPERLINK(...) would run when somebody opens the
// file in Excel or Google Sheets. Plain numbers, also negative ones, stay.
const cell = (value) => {
  let v = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(v) && !/^[+-]?\d+(\.\d+)?$/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};
// The mark at the start tells Excel the file is UTF-8 (Hindi names, ₹).
const toCsv = (rows) => `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

module.exports = { toCsv };
