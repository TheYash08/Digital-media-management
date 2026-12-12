// Reads a script PDF in the browser and splits it into one draft task per script.
// Nothing is sent anywhere: PDF.js parses the file locally.

// Lines like "Reel 1", "Script #2: Title", "Video 3 - Title", "Post No. 4".
const HEADING_RE = /^(reel|script|video|post|story|short|scene|episode|concept|idea|carousel|ad|creative|shoot)\s*(no\.?|number|#)?\s*\d+\b/i;
// Lines like "1. Title" or "2) Title"; only used when they count up 1, 2, 3...
const NUMBERED_RE = /^(\d{1,2})[.)]\s+\S/;

const MAX_TITLE = 150;

// Loaded on first use so the (large) PDF library only downloads when needed.
let pdfjsPromise;
const loadPdfjs = () => {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    ]).then(([pdfjs, worker]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    });
  }
  return pdfjsPromise;
};

// Rebuilds text lines from PDF.js text items (they come as positioned fragments).
const pageLines = (items) => {
  const rows = [];
  for (const item of items) {
    if (!item.str || !item.str.trim()) continue;
    const y = Math.round(item.transform[5]);
    let row = rows.find((r) => Math.abs(r.y - y) <= 2);
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x: item.transform[4], str: item.str });
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
};

export async function extractPdfLines(source) {
  const pdfjs = await loadPdfjs();
  const data = source instanceof ArrayBuffer ? source : await source.arrayBuffer();
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    pages.push(pageLines(content.items));
  }
  await doc.destroy();
  return pages;
}

const clean = (s) => s.replace(/[:\-–—\s]+$/, '').trim();

const titleFrom = (heading, nextLine) => {
  let title = clean(heading);
  // "Reel 1" alone says little; add the first line of the script.
  if (title.length <= 10 && nextLine) title = `${title}: ${nextLine}`;
  return title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title;
};

const splitAt = (lines, starts) =>
  starts.map((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : lines.length;
    const body = lines.slice(start + 1, end);
    return { title: titleFrom(lines[start], body[0]), description: body.join('\n').trim() };
  });

// pages: array of arrays of lines. Returns { method, scripts: [{ title, description }] }.
export function splitScripts(pages) {
  const lines = pages.flat();
  if (!lines.length) return { method: 'empty', scripts: [] };

  const headingStarts = lines.map((l, i) => (HEADING_RE.test(l) ? i : -1)).filter((i) => i >= 0);
  if (headingStarts.length >= 1) return { method: 'headings', scripts: splitAt(lines, headingStarts) };

  // Numbered sections, but only a clean 1, 2, 3... run (so bullet lists inside scripts don't split).
  const numberedStarts = [];
  let expected = 1;
  lines.forEach((l, i) => {
    const m = l.match(NUMBERED_RE);
    if (m && Number(m[1]) === expected) {
      numberedStarts.push(i);
      expected += 1;
    }
  });
  if (numberedStarts.length >= 2) {
    const scripts = splitAt(lines, numberedStarts).map((s) => ({ ...s, title: s.title.replace(/^\d{1,2}[.)]\s+/, '') }));
    return { method: 'numbered', scripts };
  }

  // No structure found: one script per page.
  const scripts = pages
    .filter((p) => p.length)
    .map((p) => ({ title: titleFrom(p[0], null), description: p.slice(1).join('\n').trim() }));
  return { method: 'pages', scripts };
}

export const SPLIT_METHOD_LABELS = {
  headings: 'Split by headings like "Reel 1" or "Script 2".',
  numbered: 'Split by numbered sections (1., 2., 3.).',
  pages: 'No headings found, so each page became one task.',
  empty: 'No text found in this PDF.'
};
