import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Ids of the people whose "@Full Name" appears in the text.
export const mentionIds = (text, people = []) =>
  people.filter((p) => text.includes(`@${p.name}`)).map((p) => p.id);

// Comment text with "@Name" mentions highlighted.
export const renderBody = (body, mentions = []) => {
  const names = [...new Set((mentions || []).map((m) => m.name).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!names.length) return body;
  const re = new RegExp(`(@(?:${names.map(escapeRe).join('|')}))`, 'g');
  return body.split(re).map((part, i) => (
    i % 2 === 1
      ? <span key={i} className="text-signal-700 font-medium bg-signal-50 rounded px-0.5">{part}</span>
      : <React.Fragment key={i}>{part}</React.Fragment>
  ));
};

const initials = (name) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

// A textarea that suggests team members after "@" and inserts "@Full Name".
// Arrow keys move through the list, Enter or Tab picks, Esc closes it.
export const MentionTextarea = forwardRef(({ value, onChange, people = [], onKeyDown, className = '', ...props }, ref) => {
  const inner = useRef(null);
  useImperativeHandle(ref, () => inner.current);
  const [query, setQuery] = useState(null); // { text, start } while suggesting
  const [index, setIndex] = useState(0);

  const matches = query
    ? people.filter((p) => p.name.toLowerCase().includes(query.text.toLowerCase())).slice(0, 6)
    : [];
  const open = matches.length > 0;

  const detect = (text, caret) => {
    if (!people.length) { setQuery(null); return; }
    const before = text.slice(0, caret);
    const m = before.match(/(?:^|\s)@([^@\n]{0,30})$/);
    if (!m) { setQuery(null); return; }
    setQuery({ text: m[1], start: caret - m[1].length - 1 });
    setIndex(0);
  };

  const pick = (person) => {
    const el = inner.current;
    const caret = el.selectionStart;
    const next = `${value.slice(0, query.start)}@${person.name} ${value.slice(caret)}`;
    onChange({ target: { value: next } });
    setQuery(null);
    const pos = query.start + person.name.length + 2;
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos, pos); });
  };

  return (
    <div className="relative">
      {open && (
        <ul role="listbox" aria-label="Mention someone"
          className="absolute bottom-full left-0 mb-1 z-30 w-64 max-w-full bg-card border border-line rounded-lg shadow-lg py-1 text-[12.5px]">
          {matches.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === index}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(p); }}
                className={`w-full text-left px-2.5 py-1.5 flex items-center gap-2 ${i === index ? 'bg-paper-2' : 'hover:bg-paper-2'}`}>
                {p.avatarUrl
                  ? <img src={p.avatarUrl} alt="" className="w-5 h-5 rounded-full object-cover" />
                  : <span className="w-5 h-5 rounded-full bg-ink text-card text-[9px] font-semibold flex items-center justify-center">{initials(p.name)}</span>}
                <span className="truncate text-ink">{p.name}</span>
                <span className="ml-auto text-[10.5px] text-faint capitalize">{p.title || p.role}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        {...props}
        ref={inner}
        value={value}
        className={className}
        onChange={(e) => { onChange(e); detect(e.target.value, e.target.selectionStart); }}
        onClick={(e) => detect(e.currentTarget.value, e.currentTarget.selectionStart)}
        onBlur={(e) => { setQuery(null); props.onBlur?.(e); }}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => (i + 1) % matches.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => (i - 1 + matches.length) % matches.length); return; }
            if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') { e.preventDefault(); pick(matches[index]); return; }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQuery(null); return; }
          }
          onKeyDown?.(e);
        }}
      />
    </div>
  );
});

MentionTextarea.displayName = 'MentionTextarea';
