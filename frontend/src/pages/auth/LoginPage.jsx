import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, DEMO_ACCOUNTS } from '../../context/AuthContext';
import { roleLabel } from '../../utils/roles';
import AuthShell, { FormError } from '../../marketing/AuthShell';

export const LoginPage = () => {
  const { login, sessionError, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const from = useLocation().state; // after choosing a new password
  const [identifier, setIdentifier] = useState(from?.email || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [demoBusy, setDemoBusy] = useState('');

  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    const res = await login(identifier, password);
    setIsLoading(false);
    if (res.success) navigate('/dashboard');
    else setError(res.message || 'Email or password is incorrect.');
  };

  // Fills the form with a seeded demo account and signs in with it.
  const handleQuickDemoSelect = async (demoAcc) => {
    const demoId = demoAcc.id || demoAcc.email;
    const demoPass = demoAcc.defaultPass || 'password123';

    setIdentifier(demoId);
    setPassword(demoPass);
    setIsLoading(true);
    setDemoBusy(demoId);
    setError('');

    const res = await login(demoId, demoPass);
    setIsLoading(false);
    setDemoBusy('');
    if (res.success) navigate('/dashboard');
    else setError(res.message || 'Sign-in failed. Try again in a few seconds.');
  };

  return (
    <AuthShell aside="Your board is where you left it.">
      <h1 className="mk-display text-[clamp(40px,5vw,56px)]">Sign in</h1>
      <p className="text-mute text-base mt-3">
        New to Velnox? <Link to="/signup" className="text-ink underline underline-offset-4 decoration-purple decoration-2">Create your studio</Link>
      </p>

      <div className="mt-8 space-y-4">
        {sessionError && !error && (
          <FormError tone="warn">The server is waking up and didn't answer in time. Reload in a few seconds, or sign in again.</FormError>
        )}
        {error && <FormError>{error}</FormError>}
        {from?.message && !error && <p role="status" className="rounded-xl px-4 py-3 text-body bg-ok-soft text-ok">{from.message}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-id" className="mk-label">Email</label>
            <input
              id="login-id"
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@studio.com"
              className="mk-field"
            />
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="login-pass" className="mk-label">Password</label>
              <Link to="/forgot-password" className="text-small text-mute hover:text-ink underline underline-offset-4">Forgot password?</Link>
            </div>
            <input
              id="login-pass"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mk-field"
            />
          </div>

          <button type="submit" disabled={isLoading} className="mk-btn mk-btn-ink w-full !h-12 !text-base disabled:opacity-60">
            {isLoading && !demoBusy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="pt-6 mt-2 border-t border-line">
          <h2 className="text-read font-semibold">Or open the demo studio</h2>
          <p className="text-body text-mute mt-0.5">Shared demo data, no sign-up.</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {DEMO_ACCOUNTS.slice(0, 3).map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => handleQuickDemoSelect(acc)}
                disabled={isLoading}
                className="text-left rounded-xl border border-line hover:border-ink p-3 transition-colors disabled:opacity-60"
              >
                <div className="text-body font-semibold capitalize">{demoBusy === acc.id ? 'Opening…' : roleLabel(acc.role)}</div>
                <div className="text-small text-mute truncate">{acc.name.split(' ')[0]}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </AuthShell>
  );
};

export default LoginPage;
