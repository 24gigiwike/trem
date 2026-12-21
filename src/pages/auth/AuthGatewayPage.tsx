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

function normalizeRoleParam(raw: string | null): PublicAccountRole {
  if (raw === 'seeker' || raw === 'owner' || raw === 'estate_agent' || raw === 'developer') return raw;
  if (raw === 'vendor') return 'owner';
  if (raw === 'agency') return 'estate_agent';
  return 'estate_agent';
}

const ROLE_CARDS: Array<{
  role: PublicAccountRole;
  badge: string;
  title: string;
  desc: string;
  perks: string[];
  icon: typeof Search;
  highlight?: boolean;
}> = [
  {
    role: 'seeker',
    badge: 'Buyer / Renter',
    title: 'Property Seeker',
    desc: 'Discover verified homes, commercial spaces, land, and shortlets across Africa and send enquiries directly.',
    perks: ['Save favourite listings', 'Track property enquiries', 'Compare verified agents'],
    icon: Search,
  },
  {
    role: 'owner',
    badge: 'Private Owner',
    title: 'Owner',
    desc: 'List your personal properties directly on TREMP and switch to Estate Agent or Developer anytime inside My Profile.',
    perks: ['Start free on Basic (3 listings)', 'Direct buyer enquiries', 'Optional listing boosts'],
    icon: Home,
  },
  {
    role: 'estate_agent',
    badge: 'Recommended',
    title: 'Estate Agent',
    desc: 'For registered real estate agencies and agents building trust with buyers through manual company verification.',
    perks: ['Eligible for Verified Agent badge', 'Free business website after approval', 'Boost up to 20 listings (Premium)'],
    icon: Building2,
    highlight: true,
  },
  {
    role: 'developer',
    badge: 'Developer Firm',
    title: 'Developer',
    desc: 'Showcase residential estates, buy-and-build schemes, and commercial projects under your verified company profile.',
    perks: ['Eligible for Verified Agent badge', 'Unlimited listings on Premium', 'Direct buyer & investor enquiries'],
    icon: KeyRound,
  },
];

export function AuthGatewayPage() {
  const [searchParams] = useSearchParams();
  const initialRole = normalizeRoleParam(searchParams.get('role'));
  const initialMode = searchParams.get('mode') === 'login' ? 'login' : 'select';

  const [mode, setMode] = useState<'select' | 'login'>(initialMode);
  const [selectedRole, setSelectedRole] = useState<PublicAccountRole>(initialRole);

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
    if (user.role === 'seeker') {
      navigate(safeNext && !safeNext.startsWith('/vendor') && !safeNext.startsWith('/admin') ? safeNext : '/account');
      return;
    }
    navigate(safeNext && !safeNext.startsWith('/admin') ? safeNext : '/vendor/dashboard');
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
              Choose your account type to get started or sign in with your email and password.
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
                  Select how you intend to use TREMP. Owners can switch to Estate Agent or Developer later in My Profile.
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
                const isDark = card.highlight;
                return (
                  <div
                    key={card.role}
                    onClick={() => setSelectedRole(card.role)}
                    className={`cursor-pointer rounded-lg p-5 flex flex-col justify-between transition-colors ${
                      isDark
                        ? active
                          ? 'bg-[#0B1B48] text-white border-2 border-[#E8C547]'
                          : 'bg-[#0B1B48] text-white border border-white/15 opacity-95'
                        : active
                          ? 'bg-white border-2 border-[#0B1B48]'
                          : 'bg-white border border-[#DCE3F0] hover:border-[#0B1B48]/50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <div
                          className={`w-10 h-10 rounded-md flex items-center justify-center ${
                            isDark ? 'bg-white/10 text-[#E8C547]' : 'bg-[#EEF2FA] text-[#1B3688]'
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isDark ? 'bg-[#E8C547] text-[#0B1B48]' : 'bg-[#EEF2FA] text-[#1B3688]'
                          }`}
                        >
                          {card.badge}
                        </span>
                      </div>
                      <h3 className={`font-display font-bold text-lg ${isDark ? 'text-white' : 'text-[#0B1B48]'}`}>
                        {card.title}
                      </h3>
                      <p className={`text-xs mt-1.5 leading-relaxed ${isDark ? 'text-slate-300' : 'text-[#5A6782]'}`}>
                        {card.desc}
                      </p>
                      <div
                        className={`mt-4 pt-3 border-t space-y-1.5 text-xs ${
                          isDark ? 'border-white/15 text-slate-200' : 'border-[#DCE3F0] text-[#334155]'
                        }`}
                      >
                        {card.perks.map((perk) => (
                          <div key={perk} className="flex items-start gap-2">
                            <CheckCircle2
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${isDark ? 'text-[#E8C547]' : 'text-[#16A34A]'}`}
                            />
                            <span>{perk}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedRole(card.role)}
                      className={`mt-5 w-full py-2.5 rounded-md text-xs font-bold ${
                        isDark
                          ? 'bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48]'
                          : active
                            ? 'bg-[#0B1B48] text-white'
                            : 'bg-[#EEF2FA] text-[#0B1B48]'
                      }`}
                    >
                      {active ? `Selected: ${card.title}` : `Select ${card.title}`}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="bg-white rounded-lg border border-[#DCE3F0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#5A6782]">Selected Account Type</span>
                <div className="font-display font-bold text-base text-[#0B1B48]">
                  {ROLE_CARDS.find((r) => r.role === selectedRole)?.title}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <button type="button" onClick={() => setMode('login')} className="text-xs font-bold text-[#1B3688] hover:underline">
                  Already have an account? Sign In
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/auth/register?role=${selectedRole}`)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-xs font-bold"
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
                Sign in with your email and password to access your account or vendor workspace.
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
              <Link to={`/auth/register?role=${selectedRole}`} className="font-bold text-[#1B3688] hover:underline">
                Create Account →
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
