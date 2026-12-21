import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react';
import { TremLogo } from '../../components/TremLogo';

export function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TREMP-Client' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        devMode?: boolean;
        devResetToken?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not process password reset request.');
      }
      setNotice(data.message || 'If an account matches that email, reset instructions have been prepared.');
      if (data.devMode && data.devResetToken) {
        setDevResetToken(data.devResetToken);
        setResetToken(data.devResetToken);
      }
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start password recovery.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TREMP-Client' },
        body: JSON.stringify({ token: resetToken.trim(), newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Invalid or expired reset token.');
      }
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password.');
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
        <Link to="/login" className="text-xs font-bold text-[#1B3688] hover:underline">
          Back to Sign In
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white rounded-lg border border-[#DCE3F0] p-6 sm:p-8 space-y-5">
          {step === 'request' && (
            <>
              <div className="space-y-1">
                <div className="w-10 h-10 rounded-md bg-[#EEF2FA] text-[#1B3688] flex items-center justify-center mb-3">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h1 className="font-display font-extrabold text-2xl text-[#0B1B48]">Reset Your Password</h1>
                <p className="text-xs text-[#5A6782]">
                  Enter your registered email address to generate a secure password reset token.
                </p>
              </div>
              <form onSubmit={handleRequest} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your account email"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
                {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold disabled:opacity-60"
                >
                  {submitting ? 'Preparing Reset...' : 'Send Reset Token'}
                </button>
              </form>
            </>
          )}

          {step === 'reset' && (
            <>
              <div className="space-y-1">
                <h1 className="font-display font-extrabold text-2xl text-[#0B1B48]">Set a New Password</h1>
                {notice && <p className="text-xs text-[#5A6782]">{notice}</p>}
              </div>

              {devResetToken && (
                <div className="p-3 rounded-md bg-[#FEF9C3] border border-[#E8C547] text-[11px] text-[#854D0E] space-y-1">
                  <div className="font-bold uppercase tracking-wider">Development Recovery Mode</div>
                  <p>
                    Outbound email is not connected in this environment. Use the generated single-use token below (expires in 30 minutes):
                  </p>
                  <div className="font-mono break-all bg-white/70 px-2 py-1 rounded border border-[#E8C547]/60 text-[#0B1B48]">
                    {devResetToken}
                  </div>
                </div>
              )}

              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold mb-1">Reset Token *</label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste your reset token"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">New Password *</label>
                  <div className="relative">
                    <input
                      type={showPwd ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6782]"
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Confirm New Password *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
                {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold disabled:opacity-60"
                >
                  {submitting ? 'Updating Password...' : 'Reset Password'}
                </button>
              </form>
            </>
          )}

          {step === 'done' && (
            <div className="text-center space-y-4 py-4">
              <div className="w-12 h-12 rounded-md bg-[#DCFCE7] text-[#15803D] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h1 className="font-display font-extrabold text-xl text-[#0B1B48]">Password Updated</h1>
              <p className="text-xs text-[#5A6782]">
                Your password has been reset and previous sessions were signed out for security. Sign in with your new password.
              </p>
              <Link
                to="/login"
                className="inline-block w-full py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold"
              >
                Go to Sign In
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
