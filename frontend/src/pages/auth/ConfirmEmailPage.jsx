import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import AuthShell, { FormError } from '../../marketing/AuthShell';

// Opened from the email. It takes a click, because some mail services open
// every link by themselves to check it.
export const ConfirmEmailPage = () => {
  const token = useLocation().hash.slice(1);
  const { isAuthenticated, refreshUser } = useAuth();
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/auth/confirm-email', { token });
      await refreshUser();
      setDone(res.message);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <AuthShell aside="Nearly there.">
      <h1 className="mk-display text-[clamp(36px,4.5vw,52px)]">{done ? 'All set' : 'Confirm your email'}</h1>
      <p role="status" className="text-mute text-base mt-3">{done || 'Click the button to show this address is yours.'}</p>
      {error && <div className="mt-6"><FormError>{error}{isAuthenticated && ' You can send a new link from inside Velnox.'}</FormError></div>}
      {done || error
        ? <Link to={isAuthenticated ? '/dashboard' : '/login'} className="mk-btn mk-btn-ink mt-8 !h-12 !text-base inline-flex">{isAuthenticated ? 'Open Velnox' : 'Sign in'}</Link>
        : <button type="button" onClick={confirm} disabled={busy} className="mk-btn mk-btn-ink mt-8 !h-12 !text-base disabled:opacity-60">{busy ? 'Confirming…' : 'Confirm my email'}</button>}
    </AuthShell>
  );
};

export default ConfirmEmailPage;
