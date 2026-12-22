import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useApp, type PublicAccountRole } from '../../context/AppContext';
import type { UserAccount } from '../../shared/types';
import { TremLogo } from '../../components/TremLogo';

function normalizeRoleParam(raw: string | null): PublicAccountRole | null {
  if (raw === 'seeker' || raw === 'owner' || raw === 'estate_agent' || raw === 'developer') return raw;
  if (raw === 'vendor') return 'owner';
  if (raw === 'agency') return 'estate_agent';
  return null;
}

const ROLE_CARDS: Array<{
  role: PublicAccountRole;
  title: string;
  desc: string;
  perks: string[];
  icon: typeof Search;
}> = [
  {
    role: 'seeker',
    title: 'Property Seeker',
    desc: 'For people looking to discover, explore and enquire about properties.',
    perks: ['Save favourite listings', 'Track property enquiries', 'Compare verified agents'],
    icon: Search,
  },
  {
    role: 'owner',
    title: 'Owner',
    desc: 'For individuals who own properties and want to advertise them on TREMP.',
    perks: ['Start free on Basic (3 listings)', 'Direct buyer enquiries', 'Optional listing boosts'],
    icon: Home,
  },
  {
    role: 'estate_agent',
    title: 'Estate Agent',
    desc: 'For real estate professionals and companies marketing properties to potential buyers and renters.',
    perks: ['Eligible for Verified Agent badge', 'Dedicated company profile', 'Multi-listing boost allowances'],
    icon: Building2,
  },
  {
    role: 'developer',
    title: 'Developer',
    desc: 'For property developers and development companies showcasing their projects and properties.',
    perks: ['Eligible for Verified Agent badge', 'Showcase estates & projects', 'Direct buyer & investor enquiries'],
    icon: KeyRound,
  },
];

export function AuthGatewayPage() {
  const [searchParams] = useSearchParams();
  const initialRole = normalizeRoleParam(searchParams.get('role'));
  const initialMode = searchParams.get('mode') === 'login' ? 'login' : 'select';

  const [mode, setMode] = useState<'select' | 'login'>(initialMode);
  const [selectedRole, setSelectedRole] = useState<PublicAccountRole | null>(initialRole);
  const [roleError, setRoleError] = useState('');

  const { login } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  const nextUrl = searchParams.get('next');

  const routeAfterAccess = (user: UserAccount) => {
    const safeNext =
      nextUrl && nextUrl.startsWith('/') && !nextUrl.startsWith('//') ? nextUrl : null;
    if (user.role === 'admin') {
      navigate(safeNext && safeNext.startsWith('/admin') ? safeNext : '/admin');
      return;
    }
    const validRoles = ['seeker', 'owner', 'estate_agent', 'developer', 'vendor', 'agency'];
    if (!validRoles.includes(user.role)) {
      navigate('/onboarding?step=2');
      return;
    }
    if (user.role === 'seeker') {
      navigate(safeNext && !safeNext.startsWith('/vendor') && !safeNext.startsWith('/admin') ? safeNext : '/account');
      return;
    }
    navigate(safeNext && !safeNext.startsWith('/admin') ? safeNext : '/vendor/dashboard');
  };

  const handleContinueToRegister = () => {
    if (!selectedRole) {
      setRoleError('Please select an account type before continuing.');
      return;
    }
    setRoleError('');
    navigate(`/auth/register?role=${selectedRole}`);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setAuthError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setAuthError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    setAuthError('');
    try {
      const authedUser = await login(trimmedEmail, password, rememberMe);
      routeAfterAccess(authedUser);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#0B1B48] flex flex-col">
      <header className="bg-white border-b border-[#DCE3F0] h-16 px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link to="/">
            <TremLogo />
          </Link>
          <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5A6782]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1B3688]" />
            <span>TREMP Account Portal</span>
          </span>
        </div>

        <Link to="/" className="text-xs font-bold text-[#0B1B48] hover:underline whitespace-nowrap">
          Return to Marketplace
        </Link>
      </header>

      <div className="bg-[#071336] text-white border-b border-white/10">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-block border-l-2 border-[#E8C547] pl-2.5 text-[#E8C547] text-[10px] font-bold uppercase tracking-wider mb-2">
              Africa-Focused Real Estate Marketplace · Global Access
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl">Welcome to TREMP</h1>
            <p className="text-sm text-slate-300 mt-1 max-w-xl">
              {mode === 'login'
                ? 'Sign in with your email and password to return to your account.'
                : 'Select your account type to get started or sign in to an existing account.'}
            </p>
          </div>

          <div className="inline-flex bg-[#0B1B48] p-1 rounded-md border border-white/15 self-start shrink-0">
            <button
              type="button"
              onClick={() => setMode('select')}
              className={`px-4 py-2 rounded text-xs font-bold transition-colors ${
                mode === 'select' ? 'bg-[#E8C547] text-[#0B1B48]' : 'text-slate-300 hover:text-white'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`px-4 py-2 rounded text-xs font-bold transition-colors ${
                mode === 'login' ? 'bg-[#E8C547] text-[#0B1B48]' : 'text-slate-300 hover:text-white'
              }`}
            >
              Sign In
            </button>
          </div>
        </div>
      </div>

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-8">
        {mode === 'select' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Account Type</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48]">Choose Your Account Type</h2>
                <p className="text-xs text-[#5A6782] mt-0.5">
                  Please explicitly select how you want to use TREMP. No account type is preselected for you.
                </p>
              </div>
              <Link
                to="/how-to-become-verified"
                className="px-3 py-1.5 rounded-md bg-white border border-[#DCE3F0] text-[#1B3688] text-xs font-bold hover:border-[#0B1B48]"
              >
                How Verification Works
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {ROLE_CARDS.map((card) => {
                const Icon = card.icon;
                const active = selectedRole === card.role;
                return (
                  <div
                    key={card.role}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedRole(card.role);
                      setRoleError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedRole(card.role);
                        setRoleError('');
                      }
                    }}
                    aria-pressed={active}
                    className={`cursor-pointer rounded-lg p-5 flex flex-col justify-between transition-colors ${
                      active
                        ? 'bg-[#0B1B48] text-white border-2 border-[#E8C547]'
                        : 'bg-white border border-[#DCE3F0] hover:border-[#0B1B48]/60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <div
                          className={`w-10 h-10 rounded-md flex items-center justify-center ${
                            active ? 'bg-white/10 text-[#E8C547]' : 'bg-[#EEF2FA] text-[#1B3688]'
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        {active && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#E8C547] text-[#0B1B48]">
                            Selected
                          </span>
                        )}
                      </div>
                      <h3 className={`font-display font-bold text-lg ${active ? 'text-white' : 'text-[#0B1B48]'}`}>
                        {card.title}
                      </h3>
                      <p className={`text-xs mt-1.5 leading-relaxed ${active ? 'text-slate-200' : 'text-[#5A6782]'}`}>
                        {card.desc}
                      </p>
                      <div
                        className={`mt-4 pt-3 border-t space-y-1.5 text-xs ${
                          active ? 'border-white/15 text-slate-200' : 'border-[#DCE3F0] text-[#334155]'
                        }`}
                      >
                        {card.perks.map((perk) => (
                          <div key={perk} className="flex items-start gap-2">
                            <CheckCircle2
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${active ? 'text-[#E8C547]' : 'text-[#16A34A]'}`}
                            />
                            <span>{perk}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedRole(card.role);
                        setRoleError('');
                      }}
                      className={`mt-5 w-full py-2.5 rounded-md text-xs font-bold transition-colors ${
                        active ? 'bg-[#E8C547] text-[#0B1B48]' : 'bg-[#EEF2FA] text-[#0B1B48] hover:bg-[#DCE3F0]'
                      }`}
                    >
                      {active ? `Selected: ${card.title}` : `Select ${card.title}`}
                    </button>
                  </div>
                );
              })}
            </div>

            {roleError && (
              <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {roleError}
              </p>
            )}

            <div className="bg-white rounded-lg border border-[#DCE3F0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#5A6782]">Selected Account Type</span>
                <div className="font-display font-bold text-base text-[#0B1B48]">
                  {selectedRole
                    ? ROLE_CARDS.find((r) => r.role === selectedRole)?.title
                    : 'None selected yet — choose an option above'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <button type="button" onClick={() => setMode('login')} className="text-xs font-bold text-[#1B3688] hover:underline">
                  Already have an account? Sign In
                </button>
                <button
                  type="button"
                  onClick={handleContinueToRegister}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-xs font-bold disabled:opacity-50"
                >
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {mode === 'login' && (
          <div className="max-w-md mx-auto bg-white rounded-lg border border-[#DCE3F0] p-6 sm:p-8 space-y-5">
            <div>
              <h2 className="font-display font-extrabold text-2xl text-[#0B1B48]">Sign In to TREMP</h2>
              <p className="text-xs text-[#5A6782] mt-1">
                Sign in with your email and password. You will be taken straight to your saved account workspace.
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#0B1B48] mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email address"
                  autoComplete="email"
                  className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-[#0B1B48]">Password *</label>
                  <Link to="/forgot-password" className="text-[11px] font-bold text-[#1B3688] hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6782] hover:text-[#0B1B48]"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="accent-[#0B1B48]"
                />
                <span>Keep me signed in on this device (30 days)</span>
              </label>

              {authError && (
                <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold disabled:opacity-60"
              >
                {submitting ? 'Signing In...' : 'Sign In'}
              </button>
            </form>

            <div className="pt-4 border-t border-[#DCE3F0] flex items-center justify-between text-xs">
              <span className="text-[#5A6782]">New to TREMP?</span>
              <Link
                to={selectedRole ? `/auth/register?role=${selectedRole}` : '/auth/register'}
                className="font-bold text-[#1B3688] hover:underline"
              >
                Create Account →
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
