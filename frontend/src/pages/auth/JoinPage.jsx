import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { inviteService } from '../../services/userService';
import AuthShell, { FormError } from '../../marketing/AuthShell';
import PasswordHint, { passwordIsOk } from '../../components/common/PasswordHint';

const ROLE_LABEL = { manager: 'a Project Leader', employee: 'an editor' };

// An invited team member opens their link here. The owner already filled in
// their details; they can change them, then pick a password and are signed in.
export const JoinPage = () => {
  const { token } = useParams();
  const { acceptInvite, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ name: '', email: '', title: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    let cancelled = false;
    inviteService.getByToken(token)
      .then((res) => {
        if (cancelled) return;
        setInvite(res.invite);
        setForm((f) => ({ ...f, name: res.invite.name || '', email: res.invite.email || '', title: res.invite.title || '' }));
      })
      .catch((err) => { if (!cancelled) setLoadError(err.message || 'This invite link does not work.'); });
    return () => { cancelled = true; };
  }, [token]);

  // Someone already signed in (and not because they just joined) is sent on.
  if (isAuthenticated && !joined && !isSaving) {
    return (
      <AuthShell aside="Your team is waiting.">
        <h1 className="mk-display text-[clamp(36px,4.5vw,52px)]">You're signed in</h1>
        <p className="text-mute text-[16px] mt-3">
          You're signed in as {user?.name}. To accept this invite as someone else, sign out first.
        </p>
        <Link to="/dashboard" className="mk-btn mk-btn-ink mt-8 !h-12 !text-[16px] inline-flex">Open the app</Link>
      </AuthShell>
    );
  }
  if (joined) return <Navigate to="/dashboard" replace />;

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('The two passwords are different. Type the same one in both boxes.');
      return;
    }
    if (!passwordIsOk(form.password, form)) {
      setError('Your password needs at least 10 characters, a letter and a number, and not your name or email.');
      return;
    }
    setIsSaving(true);
    const { confirm, ...data } = form;
    const res = await acceptInvite(token, data);
    setIsSaving(false);
    if (res.success) {
      setJoined(true);
      navigate('/dashboard', { replace: true });
    } else {
      setError(res.message);
    }
  };

  if (loadError) {
    return (
      <AuthShell aside="Links keep your team private.">
        <h1 className="mk-display text-[clamp(36px,4.5vw,52px)]">This link doesn't work</h1>
        <p className="text-mute text-[16px] mt-3">{loadError}</p>
        <p className="text-mute text-[15px] mt-6">
          Already joined? <Link to="/login" className="text-ink underline underline-offset-4 decoration-signal-500 decoration-2">Sign in</Link>
        </p>
      </AuthShell>
    );
  }

  if (!invite) {
    return (
      <AuthShell aside="Your team is waiting.">
        <div className="space-y-3" aria-busy="true" aria-label="Loading your invite">
          <div className="h-12 w-3/4 rounded-lg bg-paper-2 animate-pulse" />
          <div className="h-5 w-1/2 rounded bg-paper-2 animate-pulse" />
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell aside="Your team is waiting.">
      <h1 className="mk-display text-[clamp(36px,4.5vw,52px)]">Join the team</h1>
      <p className="text-mute text-[16px] mt-3">
        {invite.invitedByName || 'Your team'} invited you to join as {ROLE_LABEL[invite.role] || 'a team member'}.
        Check your details, then pick a password.
      </p>

      <div className="mt-8 space-y-4">
        {error && <FormError>{error}</FormError>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="jn-name" className="mk-label">Your name</label>
            <input id="jn-name" required autoComplete="name" value={form.name} onChange={set('name')} className="mk-field" />
          </div>
          <div>
            <label htmlFor="jn-email" className="mk-label">Email</label>
            <input id="jn-email" required type="email" autoComplete="email" value={form.email} onChange={set('email')} className="mk-field" />
          </div>
          <div>
            <label htmlFor="jn-title" className="mk-label">Job title</label>
            <input id="jn-title" autoComplete="organization-title" value={form.title} onChange={set('title')} placeholder="e.g. Video Editor" className="mk-field" />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="jn-pass" className="mk-label">Password</label>
              <input id="jn-pass" required type="password" minLength={10} autoComplete="new-password" value={form.password} onChange={set('password')} placeholder="At least 10 characters" className="mk-field" />
            </div>
            <div>
              <label htmlFor="jn-confirm" className="mk-label">Password again</label>
              <input id="jn-confirm" required type="password" minLength={10} autoComplete="new-password" value={form.confirm} onChange={set('confirm')} className="mk-field" />
            </div>
          </div>
          {form.password && <PasswordHint password={form.password} name={form.name} email={form.email} />}

          <button type="submit" disabled={isSaving} className="mk-btn mk-btn-ink w-full !h-12 !text-[16px] disabled:opacity-60">
            {isSaving ? 'Joining…' : 'Join the team'}
          </button>
          <p className="text-[13.5px] text-mute">You can change these details later from your Profile.</p>
        </form>
      </div>
    </AuthShell>
  );
};

export default JoinPage;
