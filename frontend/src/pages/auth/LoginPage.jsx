import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth, DEMO_ACCOUNTS } from '../../context/AuthContext';
import { roleLabel } from '../../utils/roles';
import AuthShell, { FormError } from '../../marketing/AuthShell';

export const LoginPage = () => {
  const { login, sessionError, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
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
      <p className="text-mute text-[16px] mt-3">
        New to Velnox? <Link to="/signup" className="text-ink underline underline-offset-4 decoration-signal-500 decoration-2">Create your studio</Link>
      </p>

      <div className="mt-8 space-y-4">
        {sessionError && !error && (
          <FormError tone="warn">The server is waking up and didn't answer in time. Reload in a few seconds, or sign in again.</FormError>
        )}
        {error && <FormError>{error}</FormError>}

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
            <label htmlFor="login-pass" className="mk-label">Password</label>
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

          <button type="submit" disabled={isLoading} className="mk-btn mk-btn-ink w-full !h-12 !text-[16px] disabled:opacity-60">
            {isLoading && !demoBusy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="pt-6 mt-2 border-t border-line">
          <h2 className="text-[15px] font-medium">Or open the demo studio</h2>
          <p className="text-[14px] text-mute mt-0.5">Shared demo data, no sign-up.</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {DEMO_ACCOUNTS.slice(0, 3).map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => handleQuickDemoSelect(acc)}
                disabled={isLoading}
                className="text-left rounded-xl border border-line hover:border-ink p-3 transition-colors disabled:opacity-60"
              >
                <div className="text-[14.5px] font-medium capitalize">{demoBusy === acc.id ? 'Opening…' : roleLabel(acc.role)}</div>
                <div className="text-[13px] text-mute truncate">{acc.name.split(' ')[0]}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </AuthShell>
  );
};

export default LoginPage;
