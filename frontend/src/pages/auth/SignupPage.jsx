import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DEPARTMENT_OPTIONS } from '../../components/team/AddMemberModal';
import { AlertCircle, ArrowRight, Briefcase, UserCheck } from 'lucide-react';

const inputClass =
  'w-full text-[13px] px-3 py-2 rounded border border-[#E5E7EB] bg-white text-[#111111] focus:outline-none focus:border-[#4C1D95] focus:ring-1 focus:ring-[#4C1D95] transition-colors';

export const SignupPage = () => {
  const { signup, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirm: '',
    role: 'manager',
    department: 'video_editing'
  });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('Passwords do not match.');
      return;
    }
    setIsLoading(true);
    const { confirm, ...data } = form;
    const res = await signup(data);
    setIsLoading(false);
    if (res.success) {
      navigate('/dashboard');
    } else {
      setError(res.message);
    }
  };

  const roleButton = (value, label, Icon, hint) => (
    <button
      type="button"
      onClick={() => setForm((f) => ({ ...f, role: value }))}
      className={`flex flex-col items-start gap-0.5 py-2 px-2.5 rounded border text-left transition-colors ${
        form.role === value
          ? 'border-[#4C1D95] bg-[#F3E8FF] text-[#4C1D95]'
          : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563] hover:bg-[#F3F4F6]'
      }`}
    >
      <span className="flex items-center gap-1.5 text-[12px] font-semibold">
        <Icon className="w-3.5 h-3.5" />
        {label}
      </span>
      <span className="text-[10.5px] text-[#6B7280] leading-tight">{hint}</span>
    </button>
  );

  return (
    <div className="min-h-screen bg-[#F7F7F8] flex flex-col justify-center items-center p-4 sm:p-6 text-[#111111]">
      <div className="max-w-[420px] w-full space-y-4">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded bg-[#4C1D95] text-white font-bold text-base shadow-subtle mb-1">
            OM
          </div>
          <h1 className="text-xl font-bold text-[#111111] tracking-tight">Obsidian Media</h1>
          <p className="text-[12px] text-[#6B7280]">Create an account to try the workspace</p>
        </div>

        <div className="bg-white rounded-md border border-[#E5E7EB] shadow-subtle p-6 space-y-4">
          <div className="border-b border-[#E5E7EB] pb-3">
            <h2 className="text-[14px] font-semibold text-[#111111]">Sign Up</h2>
            <p className="text-[12px] text-[#6B7280]">You'll be signed in right after</p>
          </div>

          {error && (
            <div className="p-2.5 bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-[12px] rounded flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-[#DC2626]" />
              <span className="leading-tight">{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3 text-[13px]">
            <div>
              <label className="block font-medium text-[#374151] text-[12px] mb-1">Full Name</label>
              <input required value={form.name} onChange={set('name')} placeholder="e.g. Dr. Anjali Desai" className={inputClass} />
            </div>

            <div>
              <label className="block font-medium text-[#374151] text-[12px] mb-1">Email</label>
              <input
                required
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={set('email')}
                placeholder="you@example.com"
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium text-[#374151] text-[12px] mb-1">Password</label>
                <input
                  required
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={set('password')}
                  placeholder="8+ characters"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block font-medium text-[#374151] text-[12px] mb-1">Confirm</label>
                <input
                  required
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  value={form.confirm}
                  onChange={set('confirm')}
                  placeholder="Repeat password"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-[#374151] text-[12px] mb-1">Join As</label>
              <div className="grid grid-cols-2 gap-1.5">
                {roleButton('manager', 'Manager', Briefcase, 'Create, assign and approve tasks')}
                {roleButton('employee', 'Employee', UserCheck, 'Work on tasks assigned to you')}
              </div>
            </div>

            <div>
              <label className="block font-medium text-[#374151] text-[12px] mb-1">Department</label>
              <select value={form.department} onChange={set('department')} className={inputClass}>
                {DEPARTMENT_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 bg-[#4C1D95] hover:bg-[#3B0764] text-white text-[13px] font-medium rounded shadow-subtle transition-colors disabled:opacity-50"
            >
              <span>{isLoading ? 'Creating account...' : 'Create Account'}</span>
              <ArrowRight className="w-4 h-4 text-white" />
            </button>
          </form>

          <div className="pt-3 border-t border-[#E5E7EB] text-[12px] text-[#6B7280] text-center">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-[#4C1D95] hover:underline">Sign in</Link>
          </div>
        </div>

        <div className="text-center text-[11px] text-[#9CA3AF]">
          Want to see the Owner view? Use the Owner demo account on the sign-in page.
        </div>
      </div>
    </div>
  );
};

export default SignupPage;
