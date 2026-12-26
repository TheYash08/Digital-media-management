import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import AuthShell, { FormError } from '../../marketing/AuthShell';
import PasswordHint, { passwordIsOk } from '../../components/common/PasswordHint';

// Opened from the email. The link's token is after the "#", so it never
// reaches a server by itself.
export const ResetPasswordPage = () => {
  const token = useLocation().hash.slice(1);
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [email, setEmail] = useState(null); // null while checking the link
  const [dead, setDead] = useState('');
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.post('/auth/reset-password', { token })
      .then((r) => { if (alive) setEmail(r.email); })
      .catch((err) => { if (alive) setDead(err.message); });
    return () => { alive = false; };
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) { setError('The two passwords are different. Type the same one in both boxes.'); return; }
    if (!passwordIsOk(form.password, { email })) { setError('Your password needs at least 10 characters, a letter and a number, and not your name or email.'); return; }
    setBusy(true);
    try {
      const res = await api.post('/auth/reset-password', { token, password: form.password });
      logout(); // an older sign-in on this computer has just ended too
      navigate('/login', { replace: true, state: { message: res.message, email: res.email } });
    } catch (err) {
      setBusy(false);
      if (err.status === 404) setDead(err.message); else setError(err.message);
    }
  };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (dead) {
    return (
      <AuthShell aside="Links only work once.">
        <h1 className="mk-display text-[clamp(36px,4.5vw,52px)]">This link doesn’t work</h1>
        <p className="text-mute text-base mt-3">{dead}</p>
        <Link to="/forgot-password" className="mk-btn mk-btn-ink mt-8 !h-12 !text-base inline-flex">Get a new link</Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell aside="A fresh start.">
      <h1 className="mk-display text-[clamp(36px,4.5vw,52px)]">Choose a new password</h1>
      <p className="text-mute text-base mt-3 min-h-6">{email ? <>For {email}. You’ll be signed out everywhere else.</> : 'Checking your link…'}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        {error && <FormError>{error}</FormError>}
        <input type="email" autoComplete="username" value={email || ''} readOnly hidden />
        <div>
          <label htmlFor="reset-new" className="mk-label">New password</label>
          <input id="reset-new" type="password" required minLength={10} autoComplete="new-password" value={form.password} onChange={set('password')} className="mk-field" />
          {form.password && <div className="mt-2"><PasswordHint password={form.password} email={email || ''} /></div>}
        </div>
        <div>
          <label htmlFor="reset-again" className="mk-label">New password again</label>
          <input id="reset-again" type="password" required minLength={10} autoComplete="new-password" value={form.confirm} onChange={set('confirm')} className="mk-field" />
        </div>
        <button type="submit" disabled={busy || !email} className="mk-btn mk-btn-ink w-full !h-12 !text-base disabled:opacity-60">{busy ? 'Saving…' : 'Save new password'}</button>
      </form>
    </AuthShell>
  );
};

export default ResetPasswordPage;
