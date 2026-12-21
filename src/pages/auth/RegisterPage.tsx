import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useApp, type PublicAccountRole } from '../../context/AppContext';
import { getAccountTypeLabel } from '../../shared/types';
import { TremLogo } from '../../components/TremLogo';

function normalizeRoleParam(raw: string | null): PublicAccountRole {
  if (raw === 'seeker' || raw === 'owner' || raw === 'estate_agent' || raw === 'developer') return raw;
  if (raw === 'vendor') return 'owner';
  if (raw === 'agency') return 'estate_agent';
  return 'estate_agent';
}

export function RegisterPage() {
  const [searchParams] = useSearchParams();
  const [role, setRole] = useState<PublicAccountRole>(normalizeRoleParam(searchParams.get('role')));

  const { register } = useApp();
  const navigate = useNavigate();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) {
      setError('Please enter your first and last name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!phone.trim()) {
      setError('Please provide your phone number.');
      return;
    }
    if (role !== 'seeker' && role !== 'owner' && !businessName.trim()) {
      setError('Please provide your registered business or company name.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptTerms || !acceptPrivacy) {
      setError('Please accept the Terms of Service and Privacy Policy to continue.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const createdUser = await register({
        firstName,
        lastName,
        fullName: `${firstName.trim()} ${lastName.trim()}`,
        email,
        phone,
        password,
        role,
        businessName: role !== 'seeker' ? businessName.trim() || undefined : undefined,
      });

      if (createdUser.role === 'seeker') {
        navigate('/account');
      } else {
        navigate('/vendor/onboarding');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create your account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#0B1B48] flex flex-col">
      <header className="bg-white border-b border-[#DCE3F0] h-16 px-4 sm:px-8 flex items-center justify-between">
        <Link to="/">
          <TremLogo />
        </Link>
        <Link to="/" className="text-xs font-bold text-[#0B1B48] hover:underline">
          Return to Marketplace
        </Link>
      </header>

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <div className="text-xs text-[#5A6782]">
              TREMP Account / <span className="font-semibold text-[#0B1B48]">{getAccountTypeLabel(role)} Signup</span>
            </div>
            <h1 className="font-display font-extrabold text-3xl text-[#0B1B48] mt-1">Create Your TREMP Account</h1>
            <p className="text-xs sm:text-sm text-[#5A6782] mt-1">
              Sign up with your email and password to access your dedicated workspace.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-md border border-[#DCE3F0] text-xs">
            <span className="font-bold text-[#0B1B48]">Account Type:</span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as PublicAccountRole)}
              className="font-bold text-[#1B3688] bg-transparent focus:outline-none"
            >
              <option value="seeker">Property Seeker</option>
              <option value="owner">Owner</option>
              <option value="estate_agent">Estate Agent</option>
              <option value="developer">Developer</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white rounded-lg border border-[#DCE3F0] p-6 sm:p-8">
            <form onSubmit={handleRegister} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <h2 className="font-display font-bold text-sm text-[#0B1B48]">Account Details</h2>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1">First Name *</label>
                      <input
                        type="text"
                        required
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="First name"
                        className="w-full px-3 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Last Name *</label>
                      <input
                        type="text"
                        required
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Last name"
                        className="w-full px-3 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                      />
                    </div>
                  </div>

                  {role !== 'seeker' && (
                    <div>
                      <label className="block text-xs font-bold mb-1">
                        {role === 'owner'
                          ? 'Display / Portfolio Name (optional)'
                          : role === 'developer'
                            ? 'Company / Developer Name *'
                            : 'Company / Agency Name *'}
                      </label>
                      <input
                        type="text"
                        required={role !== 'owner'}
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder={
                          role === 'owner' ? 'Optional owner display name' : 'Registered company name (matches CAC)'
                        }
                        className="w-full px-3 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold mb-1">Email Address *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email address"
                      autoComplete="email"
                      className="w-full px-3 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1">Phone Number *</label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. +234 800 000 0000"
                      className="w-full px-3 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <h2 className="font-display font-bold text-sm text-[#0B1B48]">Security & Consent</h2>

                  <div>
                    <label className="block text-xs font-bold mb-1">Password *</label>
                    <div className="relative">
                      <input
                        type={showPwd ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        autoComplete="new-password"
                        className="w-full px-3 py-2.5 pr-10 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwd((v) => !v)}
                        aria-label={showPwd ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6782]"
                      >
                        {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1">Confirm Password *</label>
                    <div className="relative">
                      <input
                        type={showConfirmPwd ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        autoComplete="new-password"
                        className="w-full px-3 py-2.5 pr-10 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPwd((v) => !v)}
                        aria-label={showConfirmPwd ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6782]"
                      >
                        {showConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-xs text-[#5A6782] leading-relaxed">
                    {role === 'seeker'
                      ? 'Property Seeker accounts can save listings and send enquiries directly to vendors.'
                      : role === 'owner'
                        ? 'Owner accounts can start free on the Founding Vendor (Basic) plan. Switch to Estate Agent or Developer inside My Profile to apply for company verification.'
                        : 'New Estate Agent and Developer accounts start as Not Started until identity verification and company documents are manually reviewed.'}
                  </div>

                  <div className="space-y-2 pt-1 text-xs text-[#334155]">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptTerms}
                        onChange={(e) => setAcceptTerms(e.target.checked)}
                        className="mt-0.5 accent-[#0B1B48]"
                      />
                      <span>
                        I agree to the{' '}
                        <Link to="/legal" className="text-[#1B3688] font-bold hover:underline">
                          Terms of Service
                        </Link>
                        .
                      </span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptPrivacy}
                        onChange={(e) => setAcceptPrivacy(e.target.checked)}
                        className="mt-0.5 accent-[#0B1B48]"
                      />
                      <span>
                        I acknowledge the{' '}
                        <Link to="/legal" className="text-[#1B3688] font-bold hover:underline">
                          Privacy Policy
                        </Link>
                        .
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              {error && (
                <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {error}
                </p>
              )}

              <div className="pt-4 border-t border-[#DCE3F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <Link to={`/auth?mode=login&role=${role}`} className="text-xs font-bold text-[#1B3688] hover:underline">
                  Already have an account? Sign In →
                </Link>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-xs font-bold whitespace-nowrap disabled:opacity-60"
                >
                  <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>

          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-[#0B1B48] text-white rounded-lg p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#E8C547] font-display font-bold text-base">
                <ShieldCheck className="w-5 h-5" />
                <span>Verified Agent Program</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Registered Estate Agent and Developer firms can apply for manual company verification after identity confirmation.
              </p>
              <Link
                to="/how-to-become-verified"
                className="inline-block px-4 py-2 rounded-md bg-[#E8C547] text-[#0B1B48] text-xs font-bold"
              >
                Read Verification Guide
              </Link>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
