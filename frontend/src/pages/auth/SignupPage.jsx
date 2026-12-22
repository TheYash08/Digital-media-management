import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import AuthShell, { FormError } from '../../marketing/AuthShell';
import PasswordHint, { passwordIsOk } from '../../components/common/PasswordHint';

// Team members don't sign up here: the owner sends each one an invite link.
const ACCOUNT_TYPES = [
  ['freelancer', 'Freelancer', 'Just you, or a team of 2 or 3'],
  ['agency', 'Agency owner', 'A team of editors you run']
];

export const SignupPage = () => {
  const { signup, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirm: '',
    accountType: 'freelancer'
  });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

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
    setIsLoading(true);
    const { confirm, ...data } = form;
    const res = await signup(data);
    setIsLoading(false);
    if (res.success) navigate('/dashboard');
    else setError(res.message);
  };

  return (
    <AuthShell aside="Brief it, cut it, get it signed off.">
      <h1 className="mk-display text-[clamp(40px,5vw,56px)]">Create your studio</h1>
      <p className="text-mute text-[16px] mt-3">
        Free while pricing is being set. Already have an account? <Link to="/login" className="text-ink underline underline-offset-4 decoration-signal-500 decoration-2">Sign in</Link>
      </p>

      <div className="mt-8 space-y-4">
        {error && <FormError>{error}</FormError>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="su-name" className="mk-label">Your name</label>
            <input id="su-name" required autoComplete="name" value={form.name} onChange={set('name')} className="mk-field" />
          </div>
          <div>
            <label htmlFor="su-email" className="mk-label">Work email</label>
            <input id="su-email" required type="email" autoComplete="email" value={form.email} onChange={set('email')} placeholder="you@studio.com" className="mk-field" />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="su-pass" className="mk-label">Password</label>
              <input id="su-pass" required type="password" minLength={10} autoComplete="new-password" value={form.password} onChange={set('password')} placeholder="At least 10 characters" className="mk-field" />
            </div>
            <div>
              <label htmlFor="su-confirm" className="mk-label">Password again</label>
              <input id="su-confirm" required type="password" minLength={10} autoComplete="new-password" value={form.confirm} onChange={set('confirm')} className="mk-field" />
            </div>
          </div>
          {form.password && <PasswordHint password={form.password} name={form.name} email={form.email} />}

          <fieldset>
            <legend className="mk-label">You're a</legend>
            <div role="radiogroup" className="grid grid-cols-2 gap-2">
              {ACCOUNT_TYPES.map(([value, label, hint]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={form.accountType === value}
                  onClick={() => setForm((f) => ({ ...f, accountType: value }))}
                  className={`text-left rounded-xl border p-3.5 transition-colors ${form.accountType === value ? 'border-ink bg-ink text-white' : 'border-line hover:border-ink/50'}`}
                >
                  <div className="text-[15px] font-medium">{label}</div>
                  <div className={`text-[13px] leading-snug mt-0.5 ${form.accountType === value ? 'text-white/65' : 'text-mute'}`}>{hint}</div>
                </button>
              ))}
            </div>
            <p className="text-[13px] text-mute mt-2">
              Joining someone's team? Ask them for your invite link.
            </p>
          </fieldset>

          <button type="submit" disabled={isLoading} className="mk-btn mk-btn-ink w-full !h-12 !text-[16px] disabled:opacity-60">
            {isLoading ? 'Creating your studio…' : 'Create studio'}
          </button>
          <p className="text-[13.5px] text-mute">
            You're signed in right after. To see the owner's view first, use the owner demo on the <Link to="/login" className="underline underline-offset-2">sign-in page</Link>.
          </p>
        </form>
      </div>
    </AuthShell>
  );
};

export default SignupPage;
