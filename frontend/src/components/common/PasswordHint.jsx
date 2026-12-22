import React from 'react';
import { Check } from 'lucide-react';

// The same rules the server checks (backend/src/services/passwords.js), shown
// as a checklist while someone types. The server still has the final say.
export const MIN_PASSWORD = 10;

export const passwordChecks = (password = '', { name = '', email = '' } = {}) => {
  const lower = password.toLowerCase();
  const personal = [
    ...String(email).toLowerCase().split('@')[0].split(/[^a-z0-9]+/),
    ...String(name).toLowerCase().split(/\s+/)
  ].filter((part) => part.length >= 4);
  return [
    { label: `At least ${MIN_PASSWORD} characters`, ok: password.length >= MIN_PASSWORD },
    { label: 'A letter and a number', ok: /[A-Za-z]/.test(password) && /[0-9]/.test(password) },
    { label: 'Not your name or email', ok: password.length > 0 && !personal.some((part) => lower.includes(part)) }
  ];
};

export const passwordIsOk = (password, who) => passwordChecks(password, who).every((c) => c.ok);

const PasswordHint = ({ password, name, email }) => (
  <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]" aria-live="polite">
    {passwordChecks(password, { name, email }).map((c) => (
      <li key={c.label} className={`inline-flex items-center gap-1 ${c.ok ? 'text-emerald-700' : 'text-gray-500'}`}>
        <Check className={`w-3.5 h-3.5 ${c.ok ? 'opacity-100' : 'opacity-30'}`} aria-hidden="true" />
        <span>{c.label}</span>
        <span className="sr-only">{c.ok ? '(done)' : '(not yet)'}</span>
      </li>
    ))}
  </ul>
);

export default PasswordHint;
