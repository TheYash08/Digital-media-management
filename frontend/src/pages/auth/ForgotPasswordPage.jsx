import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import AuthShell, { FormError } from '../../marketing/AuthShell';

export const ForgotPasswordPage = () => {
  const { forgotPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await forgotPassword(email.trim());
    setBusy(false);
    if (res.success) setSent(res.message); else setError(res.message);
  };

  return (
    <AuthShell aside="Back at your desk in a minute.">
      <h1 className="mk-display text-[clamp(36px,4.5vw,52px)]">{sent ? 'Check your email' : 'Forgot your password?'}</h1>
      {sent ? (
        <>
          <p role="status" className="text-mute text-base mt-3">{sent} The link works for 30 minutes.</p>
          <button type="button" onClick={() => setSent('')} className="mt-6 text-ink underline underline-offset-4 decoration-purple decoration-2">Try another address</button>
        </>
      ) : (
        <>
          <p className="text-mute text-base mt-3">Enter the email you sign in with. We’ll send you a link to choose a new password.</p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            {error && <FormError>{error}</FormError>}
            <div>
              <label htmlFor="forgot-email" className="mk-label">Email</label>
              <input id="forgot-email" type="email" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@studio.com" className="mk-field" />
            </div>
            <button type="submit" disabled={busy} className="mk-btn mk-btn-ink w-full !h-12 !text-base disabled:opacity-60">{busy ? 'Sending…' : 'Send the link'}</button>
          </form>
        </>
      )}
      <p className="text-mute text-read mt-6"><Link to="/login" className="text-ink underline underline-offset-4 decoration-purple decoration-2">Back to sign in</Link></p>
    </AuthShell>
  );
};

export default ForgotPasswordPage;
