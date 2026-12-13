import React, { useState } from 'react';
import { useAuth, DEMO_ACCOUNTS } from '../../context/AuthContext';
import BrandMark from '../../components/common/BrandMark';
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
    <div className="min-h-screen bg-paper text-ink grid lg:grid-cols-[1.05fr_1fr]">
      {/* Left: the studio wall */}
      <aside className="hidden lg:flex relative flex-col justify-between bg-ink text-card p-12 overflow-hidden">
        <div className="absolute inset-y-0 left-0 w-6 reel-edge opacity-80" aria-hidden="true" />
        <div className="absolute inset-y-0 right-0 w-6 reel-edge opacity-80" aria-hidden="true" />
        <div className="flex items-center gap-3 pl-6">
          <BrandMark size={34} tone="light" />
          <div className="leading-none">
            <div className="font-display text-[19px] font-semibold tracking-tight">Obsidian</div>
            <div className="font-mono text-[9.5px] tracking-eyebrow text-card/45 mt-1">MEDIA · STUDIO OS</div>
          </div>
        </div>

        <div className="pl-6 pr-4 max-w-[520px]">
          <div className="font-mono text-[10.5px] tracking-eyebrow text-signal-400 mb-5 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-signal-500" /> REC · TODAY'S BOARD
          </div>
          <h1 className="font-display text-[46px] xl:text-[54px] leading-[0.98] font-semibold" style={{ letterSpacing: '-0.035em' }}>
            Every reel, every client, one board.
          </h1>
          <p className="text-card/55 text-[14px] mt-5 max-w-[400px] leading-relaxed">
            Brief your editors, see who has room, and know before the month ends whether each client got what they pay for.
          </p>
        </div>

        <div className="pl-6 grid grid-cols-3 gap-3 max-w-[520px]" aria-hidden="true">
          {[['12', 'reels owed'], ['7', 'delivered'], ['2', 'awaiting you']].map(([n, l]) => (
            <div key={l} className="border-t border-card/15 pt-3">
              <div className="font-display text-[28px] font-semibold num">{n}</div>
              <div className="font-mono text-[9.5px] tracking-eyebrow text-card/45 uppercase mt-1">{l}</div>
            </div>
          ))}
        </div>
      </aside>

      {/* Right: sign in */}
      <main className="flex flex-col justify-center items-center p-5 sm:p-10">
      <div className="max-w-[400px] w-full space-y-6">
        <div className="lg:hidden flex items-center gap-2.5">
          <BrandMark size={30} />
          <span className="font-display text-[18px] font-semibold tracking-tight">Obsidian</span>
        </div>

        <div>
          <div className="eyebrow mb-2">Sign in</div>
          <h2 className="font-display text-[30px] font-semibold leading-tight" style={{ letterSpacing: '-0.025em' }}>Back to the board.</h2>
          <p className="text-[13px] text-mute mt-1.5">Use your ID or email. New to the studio? <Link to="/signup" className="text-ink underline underline-offset-2">Create an account</Link>.</p>
        </div>

        <div className="space-y-4">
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
              <label className="block eyebrow mb-1.5">
                User ID <span className="text-[#6F6758] font-normal">/ Email</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#A29A89] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. emp123 or name@obsidianmedia.test"
                  className="w-full text-[13px] pl-8 pr-3 py-2 rounded-lg border border-line bg-card text-ink focus:outline-none focus:border-ink/60 transition-colors"
                />
              </div>
            </div>

            {/* Credential 2: Password */}
            <div>
              <label className="block eyebrow mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#A29A89] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full text-[13px] pl-8 pr-3 py-2 rounded-lg border border-line bg-card text-ink focus:outline-none focus:border-ink/60 transition-colors"
                />
              </div>
            </div>

            {/* Credential 3: Login As */}
            <div>
              <label className="block eyebrow mb-1.5">
                Login As
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                
                {/* Owner */}
                <button
                  type="button"
                  onClick={() => setRole('owner')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border text-[12.5px] font-medium transition-colors ${
                    role === 'owner'
                      ? 'border-ink bg-ink text-card'
                      : 'border-line bg-card text-ink-3 hover:border-ink/40'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Owner</span>
                </button>

                {/* Manager */}
                <button
                  type="button"
                  onClick={() => setRole('manager')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border text-[12.5px] font-medium transition-colors ${
                    role === 'manager'
                      ? 'border-ink bg-ink text-card'
                      : 'border-line bg-card text-ink-3 hover:border-ink/40'
                  }`}
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>Manager</span>
                </button>

                {/* Employee */}
                <button
                  type="button"
                  onClick={() => setRole('employee')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border text-[12.5px] font-medium transition-colors ${
                    role === 'employee'
                      ? 'border-ink bg-ink text-card'
                      : 'border-line bg-card text-ink-3 hover:border-ink/40'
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
              className="btn-ink w-full !py-2.5 !text-[13.5px]"
            >
              <span>{isLoading ? 'Signing in…' : `Sign in as ${role}`}</span>
              <ArrowRight className="w-4 h-4 text-white" />
            </button>
          </form>


          {/* Quick Demo Credentials */}
          <div className="pt-4 border-t border-line">
            <span className="eyebrow block mb-2">Or try a demo account</span>
            <div className="grid grid-cols-3 gap-1.5">
              {DEMO_ACCOUNTS.slice(0, 3).map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => handleQuickDemoSelect(acc)}
                  disabled={isLoading}
                  className={`p-2.5 rounded-lg border text-left transition-colors ${
                    identifier === acc.id && role === acc.role
                      ? 'border-[#17140F] bg-[#F0EADF]'
                      : 'border-[#E3DCCD] bg-[#F8F5EE] hover:bg-[#EEE9DE]'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-[#17140F] truncate">{acc.name.split(' ')[0]}</div>
                  <div className="text-[10px] text-[#6F6758] font-mono">{acc.id}</div>
                  <div className="text-[9px] text-[#17140F] font-medium uppercase mt-0.5">{acc.role}</div>
                </button>
              ))}
            </div>
          </div>

        </div>

      </div>
      </main>
    </div>
  );
};

export default LoginPage;


