import React, { useState } from 'react';
import { useAuth, DEMO_ACCOUNTS } from '../../context/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Lock, 
  User, 
  ArrowRight, 
  Crown,
  Briefcase,
  UserCheck,
  AlertCircle
} from 'lucide-react';

export const LoginPage = () => {
  const { login, sessionError } = useAuth();
  const navigate = useNavigate();

  // 3 Credentials: ID, Password, Login As [Owner, Manager, Employee]
  const [identifier, setIdentifier] = useState('emp123');
  const [password, setPassword] = useState('password123');
  const [role, setRole] = useState('employee'); // 'owner' | 'manager' | 'employee'

  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    const res = await login(identifier, password, role);
    setIsLoading(false);

    if (res.success) {
      navigate('/dashboard');
    } else {
      setError(res.message || 'Invalid credentials or role selection');
    }
  };

  const handleQuickDemoSelect = async (demoAcc) => {
    const demoId = demoAcc.id || demoAcc.email;
    const demoPass = demoAcc.defaultPass || 'password123';
    const demoRole = demoAcc.role;

    setIdentifier(demoId);
    setPassword(demoPass);
    setRole(demoRole);
    setIsLoading(true);
    setError('');

    const res = await login(demoId, demoPass, demoRole);
    setIsLoading(false);

    if (res.success) {
      navigate('/dashboard');
    } else {
      setError(res.message || 'Login failed');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F8] flex flex-col justify-center items-center p-4 sm:p-6 text-[#111111]">
      <div className="max-w-[420px] w-full space-y-4">
        
        {/* Header Branding */}
        <div className="text-center space-y-1">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded bg-[#4C1D95] text-white font-bold text-base shadow-subtle mb-1">
            OM
          </div>
          <h1 className="text-xl font-bold text-[#111111] tracking-tight">
            Obsidian Media
          </h1>
          <p className="text-[12px] text-[#6B7280]">
            Internal Agency Operations & Task Management
          </p>
        </div>

        {/* Login Form Card */}
        <div className="bg-white rounded-md border border-[#E5E7EB] shadow-subtle p-6 space-y-4">
          <div className="border-b border-[#E5E7EB] pb-3">
            <h2 className="text-[14px] font-semibold text-[#111111]">Sign In</h2>
            <p className="text-[12px] text-[#6B7280]">Enter credentials to access your workspace portal</p>
          </div>

          {sessionError && !error && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-800 text-[12px] rounded flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span className="leading-tight">
                The server is waking up and didn't answer in time. Reload the page in a few seconds, or sign in again.
              </span>
            </div>
          )}

          {error && (
            <div className="p-2.5 bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-[12px] rounded flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-[#DC2626]" />
              <span className="leading-tight">{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5 text-[13px]">
            
            {/* Credential 1: User ID */}
            <div>
              <label className="block font-medium text-[#374151] text-[12px] mb-1">
                User ID <span className="text-[#6B7280] font-normal">/ Email</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. emp123 or name@obsidianmedia.test"
                  className="w-full text-[13px] pl-8 pr-3 py-2 rounded border border-[#E5E7EB] bg-white text-[#111111] focus:outline-none focus:border-[#4C1D95] focus:ring-1 focus:ring-[#4C1D95] transition-colors"
                />
              </div>
            </div>

            {/* Credential 2: Password */}
            <div>
              <label className="block font-medium text-[#374151] text-[12px] mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full text-[13px] pl-8 pr-3 py-2 rounded border border-[#E5E7EB] bg-white text-[#111111] focus:outline-none focus:border-[#4C1D95] focus:ring-1 focus:ring-[#4C1D95] transition-colors"
                />
              </div>
            </div>

            {/* Credential 3: Login As */}
            <div>
              <label className="block font-medium text-[#374151] text-[12px] mb-1">
                Login As
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                
                {/* Owner */}
                <button
                  type="button"
                  onClick={() => setRole('owner')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded border text-[12px] font-medium transition-colors ${
                    role === 'owner'
                      ? 'border-[#4C1D95] bg-[#F3E8FF] text-[#4C1D95] font-semibold'
                      : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Owner</span>
                </button>

                {/* Manager */}
                <button
                  type="button"
                  onClick={() => setRole('manager')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded border text-[12px] font-medium transition-colors ${
                    role === 'manager'
                      ? 'border-[#4C1D95] bg-[#F3E8FF] text-[#4C1D95] font-semibold'
                      : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>Manager</span>
                </button>

                {/* Employee */}
                <button
                  type="button"
                  onClick={() => setRole('employee')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded border text-[12px] font-medium transition-colors ${
                    role === 'employee'
                      ? 'border-[#4C1D95] bg-[#F3E8FF] text-[#4C1D95] font-semibold'
                      : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Employee</span>
                </button>

              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 bg-[#4C1D95] hover:bg-[#3B0764] text-white text-[13px] font-medium rounded shadow-subtle transition-colors disabled:opacity-50 pt-2"
            >
              <span>{isLoading ? 'Signing In...' : `Sign In (${role.toUpperCase()})`}</span>
              <ArrowRight className="w-4 h-4 text-white" />
            </button>
          </form>

          <div className="text-[12px] text-[#6B7280] text-center">
            New here?{' '}
            <Link to="/signup" className="font-semibold text-[#4C1D95] hover:underline">Create an account</Link>
          </div>

          {/* Quick Demo Credentials */}
          <div className="pt-3 border-t border-[#E5E7EB]">
            <span className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider block mb-2">
              Quick 1-Click Demo Accounts
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {DEMO_ACCOUNTS.slice(0, 3).map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => handleQuickDemoSelect(acc)}
                  disabled={isLoading}
                  className={`p-2 rounded border text-left transition-colors ${
                    identifier === acc.id && role === acc.role
                      ? 'border-[#4C1D95] bg-[#F3E8FF]'
                      : 'border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-[#111111] truncate">{acc.name.split(' ')[0]}</div>
                  <div className="text-[10px] text-[#6B7280] font-mono">{acc.id}</div>
                  <div className="text-[9px] text-[#4C1D95] font-medium uppercase mt-0.5">{acc.role}</div>
                </button>
              ))}
            </div>
          </div>

        </div>

        {/* Security / System Footer */}
        <div className="text-center text-[11px] text-[#9CA3AF]">
          Obsidian Media System • Strict Role Hierarchy
        </div>

      </div>
    </div>
  );
};

export default LoginPage;


