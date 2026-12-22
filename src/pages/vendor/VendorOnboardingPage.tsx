import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Building2,
  CheckCircle2,
  Compass,
  CreditCard,
  FileText,
  Home,
  KeyRound,
  Search,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  UserCheck,
} from 'lucide-react';
import { useApp, type PublicAccountRole } from '../../context/AppContext';
import {
  formatCurrencyNgn,
  PLAN_ORDER,
  SUBSCRIPTION_PLANS,
} from '../../shared/commercial';
import { getAccountTypeLabel, type PaymentOrder, type PlanCode } from '../../shared/types';
import { TremLogo } from '../../components/TremLogo';
import { SafeImage } from '../../components/SafeImage';

const ACCOUNT_TYPE_OPTIONS: Array<{
  role: PublicAccountRole;
  title: string;
  desc: string;
  icon: typeof Search;
}> = [
  {
    role: 'seeker',
    title: 'Property Seeker',
    desc: 'For people looking to discover, explore and enquire about properties.',
    icon: Search,
  },
  {
    role: 'owner',
    title: 'Owner',
    desc: 'For individuals who own properties and want to advertise them on TREMP.',
    icon: Home,
  },
  {
    role: 'estate_agent',
    title: 'Estate Agent',
    desc: 'For real estate professionals and companies marketing properties to potential buyers and renters.',
    icon: Building2,
  },
  {
    role: 'developer',
    title: 'Developer',
    desc: 'For property developers and development companies showcasing their projects and properties.',
    icon: KeyRound,
  },
];

export function VendorOnboardingPage() {
  const {
    user,
    vendorProfile,
    subscription,
    isVendor,
    canApplyCompanyVerification,
    refreshSession,
    updateProfile,
    upgradeAccountType,
    apiFetch,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const savedStep = user?.onboardingStep || vendorProfile?.onboardingStep || 1;
  const requestedStepParam = Number(searchParams.get('step'));
  const initialStep =
    requestedStepParam >= 1 && requestedStepParam <= 7
      ? requestedStepParam
      : Math.min(Math.max(savedStep, 1), 7);

  const [step, setStep] = useState(initialStep);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Step 2: Account type (explicitly chosen if missing)
  const validRole =
    user?.role && ['seeker', 'owner', 'estate_agent', 'developer', 'vendor', 'agency'].includes(user.role);
  const normalizedCurrentRole: PublicAccountRole | null =
    user?.role === 'seeker' || user?.role === 'owner' || user?.role === 'estate_agent' || user?.role === 'developer'
      ? user.role
      : user?.role === 'vendor'
        ? 'owner'
        : user?.role === 'agency'
          ? 'estate_agent'
          : null;
  const [selectedAccountType, setSelectedAccountType] = useState<PublicAccountRole | null>(normalizedCurrentRole);

  // Step 3: Personal profile
  const [firstName, setFirstName] = useState(user?.firstName || '');
  const [lastName, setLastName] = useState(user?.lastName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Step 4: Role-specific business/developer/owner profile
  const [businessName, setBusinessName] = useState(vendorProfile?.businessName || '');
  const [bio, setBio] = useState(vendorProfile?.bio || '');
  const [businessEmail, setBusinessEmail] = useState(vendorProfile?.businessEmail || user?.email || '');
  const [businessPhone, setBusinessPhone] = useState(vendorProfile?.businessPhone || user?.phone || '');
  const [address, setAddress] = useState(vendorProfile?.address || '');
  const [city, setCity] = useState(vendorProfile?.city || 'Lagos');
  const [stateName, setStateName] = useState(vendorProfile?.state || 'Lagos');
  const [country, setCountry] = useState(vendorProfile?.country || 'Nigeria');
  const [logoUrl, setLogoUrl] = useState(vendorProfile?.logoUrl || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Step 5: Package selection + clearly labelled demo checkout
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>(subscription?.planCode || 'basic');
  const [pendingOrder, setPendingOrder] = useState<PaymentOrder | null>(null);

  useEffect(() => {
    if (!user) return;
    setFirstName((prev) => prev || user.firstName || '');
    setLastName((prev) => prev || user.lastName || '');
    setPhone((prev) => prev || user.phone || '');
    setAvatarUrl((prev) => prev || user.avatarUrl || '');
    if (normalizedCurrentRole && !selectedAccountType) {
      setSelectedAccountType(normalizedCurrentRole);
    }
  }, [user?.id, user?.avatarUrl, normalizedCurrentRole]);

  useEffect(() => {
    if (!vendorProfile) return;
    setBusinessName((prev) => prev || vendorProfile.businessName || '');
    setBio((prev) => prev || vendorProfile.bio || '');
    setBusinessEmail((prev) => prev || vendorProfile.businessEmail || user?.email || '');
    setBusinessPhone((prev) => prev || vendorProfile.businessPhone || user?.phone || '');
    setAddress((prev) => prev || vendorProfile.address || '');
    setCity((prev) => prev || vendorProfile.city || 'Lagos');
    setStateName((prev) => prev || vendorProfile.state || 'Lagos');
    setCountry((prev) => prev || vendorProfile.country || 'Nigeria');
    setLogoUrl((prev) => prev || vendorProfile.logoUrl || '');
  }, [vendorProfile?.id]);

  const roleIsSeeker = !isVendor;
  const STEPS = [
    { num: 1, label: 'Account' },
    { num: 2, label: 'Type' },
    { num: 3, label: 'Personal' },
    { num: 4, label: roleIsSeeker ? 'Discover' : user?.role === 'owner' ? 'Owner Setup' : 'Company' },
    { num: 5, label: roleIsSeeker ? 'Tools' : 'Package' },
    { num: 6, label: 'Verification' },
    { num: 7, label: 'Complete' },
  ];

  const persistProgress = async (nextStep: number, completed = false) => {
    if (user) {
      await updateProfile({
        firstName: firstName.trim() || user.firstName,
        lastName: lastName.trim() || user.lastName,
        phone: phone.trim() || user.phone,
        avatarUrl: avatarUrl || undefined,
        onboardingStep: nextStep,
        onboardingCompleted: completed || user.onboardingCompleted,
      });
    }
    if (isVendor && vendorProfile) {
      await apiFetch('/api/vendor/profile', {
        method: 'PATCH',
        body: JSON.stringify({ onboardingStep: nextStep, onboardingCompleted: completed }),
      });
    }
    setStep(nextStep);
    await refreshSession();
  };

  const handleConfirmAccountType = async () => {
    if (!selectedAccountType) {
      setError('Please select an account type before continuing.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (selectedAccountType !== normalizedCurrentRole) {
        await upgradeAccountType(selectedAccountType);
      }
      await persistProgress(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your account type.');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file (JPG, PNG, or WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Profile photo must be 5MB or smaller.');
      return;
    }
    setUploadingAvatar(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<{ url?: string; fileUrl?: string }>('/api/uploads', {
        method: 'POST',
        body: form,
      });
      const uploaded = res.url || res.fileUrl;
      if (uploaded) setAvatarUrl(uploaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload profile photograph.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSavePersonalProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) {
      setError('Please provide your first and last name.');
      return;
    }
    if (!phone.trim()) {
      setError('Please provide your phone number.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await persistProgress(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save personal details.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file (JPG, PNG, or WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Logo image must be 5MB or smaller.');
      return;
    }
    setUploadingLogo(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<{ url?: string; fileUrl?: string }>('/api/uploads', {
        method: 'POST',
        body: form,
      });
      const uploaded = res.url || res.fileUrl;
      if (uploaded) setLogoUrl(uploaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload logo image.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveVendorProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (roleIsSeeker) {
      await persistProgress(5);
      return;
    }
    const isFirm = user?.role === 'estate_agent' || user?.role === 'developer' || user?.role === 'agency';
    if (isFirm && !businessName.trim()) {
      setError('Please enter your business or company name.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload: Record<string, unknown> = {
        bio: bio.trim(),
        businessEmail: businessEmail.trim(),
        businessPhone: businessPhone.trim(),
        city: city.trim(),
        state: stateName.trim(),
        country: country.trim() || 'Nigeria',
        logoUrl: logoUrl.trim(),
        onboardingStep: 5,
      };
      if (!vendorProfile?.companyLocked) {
        if (businessName.trim()) payload.businessName = businessName.trim();
        payload.address = address.trim();
      }
      await apiFetch('/api/vendor/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await persistProgress(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile information.');
    } finally {
      setSaving(false);
    }
  };

  const handleActivateBasic = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/billing/activate-free-basic', { method: 'POST' });
      await persistProgress(6);
      setNotice('Founding Vendor Basic (FREE) activated — up to 3 active listings unlocked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to activate Basic plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePaidOrder = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ order: PaymentOrder }>('/api/billing/orders', {
        method: 'POST',
        body: JSON.stringify({
          orderType: 'subscription',
          planCode: selectedPlan,
          billingMonths: 1,
          paymentMethod: 'test_sandbox',
          idempotencyKey: `onb-${selectedPlan}-${Date.now()}`,
        }),
      });
      setPendingOrder(res.order);
      setNotice(`Demo checkout order ${res.order.reference} created. Confirm below to simulate activation.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate demo checkout order.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmTestPayment = async () => {
    if (!pendingOrder) return;
    setSaving(true);
    setError('');
    try {
      await apiFetch(`/api/billing/sandbox-confirm/${pendingOrder.reference}`, { method: 'POST' });
      setPendingOrder(null);
      await persistProgress(6);
      setNotice(`${SUBSCRIPTION_PLANS[selectedPlan].name} activated via demo test payment (no real funds collected).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm demo test payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async (target: string) => {
    setSaving(true);
    setError('');
    try {
      await persistProgress(7, true);
      navigate(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to finish onboarding.');
      setSaving(false);
    }
  };

  const plan = SUBSCRIPTION_PLANS[selectedPlan];
  const progressPct = Math.round((step / 7) * 100);
  const maxReachable = Math.max(step, savedStep, 1);

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#0B1B48] flex flex-col">
      <header className="h-16 bg-white border-b border-[#DCE3F0] px-4 sm:px-8 flex items-center justify-between gap-3">
        <Link to="/">
          <TremLogo subtitle="Onboarding" />
        </Link>
        <div className="flex items-center gap-3 text-xs">
          <span className="hidden sm:inline text-[#5A6782]">
            {user?.firstName} {user?.lastName} ({user ? getAccountTypeLabel(user.role) : ''})
          </span>
          <Link
            to={roleIsSeeker ? '/account' : '/vendor/dashboard'}
            className="px-3 py-1.5 rounded-md border border-[#DCE3F0] font-bold hover:bg-[#F4F6FA] whitespace-nowrap"
          >
            {roleIsSeeker ? 'Go to My Account' : 'Go to Workspace'}
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-[960px] w-full mx-auto px-4 py-6 sm:py-10 space-y-6">
        {/* Progress Indicator */}
        <div className="bg-white rounded-lg border border-[#DCE3F0] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[#0B1B48]">Onboarding Progress · Step {step} of 7</span>
            <span className="font-mono font-bold text-[#1B3688] tabular-nums">{progressPct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-[#EEF2FA] overflow-hidden">
            <div className="h-full bg-[#E8C547] transition-all duration-300" style={{ width: `${progressPct}%` }} />
          </div>
          <div className="overflow-x-auto pb-1">
            <div className="flex items-center justify-between min-w-[600px] gap-2">
              {STEPS.map((s) => {
                const active = step === s.num;
                const done = step > s.num;
                const reachable = s.num <= maxReachable;
                return (
                  <button
                    key={s.num}
                    type="button"
                    disabled={!reachable}
                    onClick={() => reachable && setStep(s.num)}
                    className={`flex items-center gap-2 text-xs font-bold whitespace-nowrap ${
                      active ? 'text-[#0B1B48]' : done ? 'text-[#16A34A]' : 'text-[#94A3B8]'
                    } disabled:cursor-default`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                        active
                          ? 'bg-[#0B1B48] text-white'
                          : done
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : 'bg-[#F4F6FA] text-[#94A3B8] border border-[#DCE3F0]'
                      }`}
                    >
                      {done ? '✓' : s.num}
                    </span>
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {error && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{error}</div>}
        {notice && <div className="p-3 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-xs font-bold text-[#15803D]">{notice}</div>}

        <div className="bg-white rounded-lg border border-[#DCE3F0] p-6 sm:p-8 space-y-6">
          {/* STEP 1: ACCOUNT CREATION SUMMARY (never re-registers) */}
          {step === 1 && (
            <div className="space-y-5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#DCFCE7] text-[#15803D] text-[11px] font-bold uppercase tracking-wider">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Step 1 of 7 · Account Created
              </span>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">
                Welcome, {user?.firstName || 'Member'} — your TREMP account is active
              </h1>
              <p className="text-sm text-[#5A6782] leading-relaxed max-w-2xl">
                Navigating back will never duplicate your account. Review your registration details below and continue to personalize your TREMP experience.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <div className="font-bold uppercase text-[10px] text-[#5A6782]">Full Name</div>
                  <div className="font-bold text-sm text-[#0B1B48] mt-1">{user?.firstName} {user?.lastName}</div>
                </div>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <div className="font-bold uppercase text-[10px] text-[#5A6782]">Email</div>
                  <div className="font-semibold text-sm text-[#0B1B48] mt-1 break-all">{user?.email}</div>
                </div>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <div className="font-bold uppercase text-[10px] text-[#5A6782]">Phone</div>
                  <div className="font-semibold text-sm text-[#0B1B48] mt-1">{user?.phone || 'Add in Step 3'}</div>
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => persistProgress(2)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold"
                >
                  <span>Continue to Account Type</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: ACCOUNT TYPE CONFIRMATION / REQUIRED SELECTION */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 2 of 7 · Account Type</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">
                  {validRole ? 'Confirm your selected account type' : 'Please select your account type'}
                </h2>
                <p className="text-xs text-[#5A6782] mt-1">
                  TREMP adapts the rest of your onboarding strictly to the account type you choose.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {ACCOUNT_TYPE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = selectedAccountType === opt.role;
                  return (
                    <button
                      key={opt.role}
                      type="button"
                      disabled={Boolean(vendorProfile?.companyLocked)}
                      onClick={() => {
                        setSelectedAccountType(opt.role);
                        setError('');
                      }}
                      className={`text-left p-4 rounded-lg border-2 transition-colors space-y-1.5 ${
                        active
                          ? 'border-[#E8C547] bg-[#0B1B48] text-white'
                          : 'border-[#DCE3F0] bg-[#F4F6FA]/60 text-[#0B1B48] hover:border-[#0B1B48]/50'
                      } disabled:opacity-70`}
                    >
                      <div className="flex items-center justify-between">
                        <div className={`w-8 h-8 rounded-md flex items-center justify-center ${active ? 'bg-white/10 text-[#E8C547]' : 'bg-white text-[#1B3688]'}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        {active && (
                          <span className="px-2 py-0.5 rounded bg-[#E8C547] text-[#0B1B48] text-[10px] font-bold uppercase">
                            Selected
                          </span>
                        )}
                      </div>
                      <div className="font-display font-bold text-base">{opt.title}</div>
                      <p className={`text-xs leading-relaxed ${active ? 'text-slate-200' : 'text-[#5A6782]'}`}>
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(1)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving || !selectedAccountType}
                  onClick={handleConfirmAccountType}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold disabled:opacity-50"
                >
                  <span>{saving ? 'Saving...' : 'Confirm & Continue'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: PERSONAL PROFILE */}
          {step === 3 && (
            <form onSubmit={handleSavePersonalProfile} className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 3 of 7 · Personal Profile</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">Confirm your personal details</h2>
                <p className="text-xs text-[#5A6782] mt-1">
                  Account Type: <strong className="text-[#0B1B48]">{user ? getAccountTypeLabel(user.role) : ''}</strong>
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0]">
                <div className="w-16 h-16 rounded-full bg-white border border-[#DCE3F0] overflow-hidden flex items-center justify-center shrink-0">
                  {avatarUrl ? (
                    <SafeImage src={avatarUrl} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <UserCheck className="w-7 h-7 text-[#1B3688]" />
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[#0B1B48]">Profile Photograph (Optional)</div>
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-white border border-[#DCE3F0] text-xs font-bold cursor-pointer hover:bg-[#EEF2FA]">
                    <UploadCloud className="w-3.5 h-3.5 text-[#1B3688]" />
                    <span>{uploadingAvatar ? 'Uploading...' : avatarUrl ? 'Replace Photo' : 'Upload Photo'}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleAvatarUpload} />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Last Name *</label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Email Address</label>
                  <input
                    type="email"
                    disabled
                    value={user?.email || ''}
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#EEF2FA] border border-[#DCE3F0] text-sm text-[#5A6782]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(2)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold disabled:opacity-60">
                  <span>{saving ? 'Saving...' : 'Save & Continue'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: ACCOUNT-SPECIFIC ONBOARDING */}
          {step === 4 && roleIsSeeker && (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 4 of 7 · Property Discovery</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">Discover verified properties across Africa</h2>
                <p className="text-sm text-[#5A6782] mt-1">
                  As a Property Seeker, you are never asked to complete vendor registration or pay subscription fees.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-1.5">
                  <Compass className="w-5 h-5 text-[#1B3688]" />
                  <div className="font-bold text-[#0B1B48]">Explore Listings</div>
                  <p className="text-[#5A6782]">Filter residential, commercial, land banking, buy-and-build, rentals, and shortlets.</p>
                </div>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-1.5">
                  <Bookmark className="w-5 h-5 text-[#1B3688]" />
                  <div className="font-bold text-[#0B1B48]">Save Favourites</div>
                  <p className="text-[#5A6782]">Bookmark properties to compare pricing, locations, and amenities anytime.</p>
                </div>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-1.5">
                  <Search className="w-5 h-5 text-[#1B3688]" />
                  <div className="font-bold text-[#0B1B48]">Direct Enquiries</div>
                  <p className="text-[#5A6782]">Schedule inspections and track all your enquiries inside My Account.</p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(3)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button type="button" onClick={() => persistProgress(5)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold">
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 4 && !roleIsSeeker && (
            <form onSubmit={handleSaveVendorProfile} className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">
                  Step 4 of 7 · {user?.role === 'owner' ? 'Property Owner Profile' : user?.role === 'developer' ? 'Developer Company Profile' : 'Estate Agent Profile'}
                </span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">
                  {user?.role === 'owner'
                    ? 'Set up your property owner profile'
                    : user?.role === 'developer'
                      ? 'Tell buyers about your development company'
                      : 'Complete your agency / professional profile'}
                </h2>
                <p className="text-xs text-[#5A6782] mt-1">
                  {user?.role === 'owner'
                    ? 'You can advertise personal properties directly on TREMP and review available vendor packages next.'
                    : 'Provide accurate contact and business details. If applying for Verified Agent status later, ensure the company name matches your CAC registration.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1">
                    {user?.role === 'owner' ? 'Display / Portfolio Name (Optional)' : user?.role === 'developer' ? 'Developer / Company Name *' : 'Agency / Business Name *'}
                  </label>
                  <input
                    type="text"
                    required={user?.role !== 'owner'}
                    disabled={Boolean(vendorProfile?.companyLocked)}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Contact Email</label>
                  <input type="email" value={businessEmail} onChange={(e) => setBusinessEmail(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Contact Phone / WhatsApp</label>
                  <input type="tel" value={businessPhone} onChange={(e) => setBusinessPhone(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1">
                    {user?.role === 'owner' ? 'Correspondence Address (Optional)' : 'Business Address (House/Suite/Shop No. & Street)'}
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(vendorProfile?.companyLocked)}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g. Suite 14, Plot 22 Admiralty Way, Lekki Phase 1"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">City</label>
                  <input type="text" value={city} onChange={(e) => setCity(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">State / Region</label>
                  <input type="text" value={stateName} onChange={(e) => setStateName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Country</label>
                  <input type="text" value={country} onChange={(e) => setCountry(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">{user?.role === 'owner' ? 'Profile Image (Optional)' : 'Company Logo (Optional)'}</label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-md border border-dashed border-[#94A3B8] bg-[#F4F6FA] text-xs font-semibold cursor-pointer hover:bg-[#EEF2FA]">
                    <UploadCloud className="w-4 h-4 text-[#1B3688]" />
                    <span>{uploadingLogo ? 'Uploading...' : logoUrl ? 'Replace Image' : 'Upload Image'}</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1">
                    {user?.role === 'developer' ? 'Development Profile & Track Record' : 'Short Profile Overview'}
                  </label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={
                      user?.role === 'developer'
                        ? 'Describe your estates, projects, delivery focus, and regions served...'
                        : 'Briefly describe your properties, markets served, or specialties...'
                    }
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(3)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold disabled:opacity-60">
                  <span>{saving ? 'Saving...' : 'Save & Choose Package'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 5: SEEKER TOOLS / VENDOR PACKAGE SELECTION */}
          {step === 5 && roleIsSeeker && (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 5 of 7 · Seeker Access</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">Your saved properties &amp; enquiries hub</h2>
                <p className="text-sm text-[#5A6782] mt-1">
                  Everything you save or enquire about is kept privately in your personal account. No paid plan is required for Property Seekers.
                </p>
              </div>
              <div className="p-4 rounded-md bg-[#EEF2FA] border border-[#1B3688]/20 text-xs text-[#334155] flex flex-wrap items-center justify-between gap-3">
                <span>Planning to sell or advertise a property later? You can switch to Owner, Estate Agent, or Developer anytime inside <strong>My Profile</strong>.</span>
                <Sparkles className="w-5 h-5 text-[#1B3688] shrink-0" />
              </div>
              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(4)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button type="button" onClick={() => persistProgress(6)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold">
                  <span>Continue to Verification Guide</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 5 && !roleIsSeeker && (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 5 of 7 · Vendor Packages</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">Choose your vendor package</h2>
                <p className="text-xs text-[#5A6782] mt-1">
                  Start free on Founding Vendor Basic with no payment required, or preview a paid plan using clearly labelled demo checkout.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {PLAN_ORDER.map((code) => {
                  const p = SUBSCRIPTION_PLANS[code];
                  const selected = selectedPlan === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setSelectedPlan(code);
                        setPendingOrder(null);
                      }}
                      className={`text-left p-5 rounded-lg border-2 transition-colors flex flex-col justify-between ${
                        selected ? 'border-[#0B1B48] bg-[#EEF2FA]/50' : 'border-[#DCE3F0] bg-white hover:border-[#94A3B8]'
                      }`}
                    >
                      <div>
                        <span className="inline-block px-2 py-0.5 rounded bg-[#E8C547]/40 text-[#0B1B48] text-[10px] font-bold uppercase mb-2">
                          {p.isFree ? 'Free Launch Tier' : p.popular ? 'Most Popular' : 'Agency & Developer'}
                        </span>
                        <h3 className="font-display font-bold text-base text-[#0B1B48]">{p.name}</h3>
                        <div className="font-display font-extrabold text-2xl text-[#0B1B48] mt-2 tabular-nums">
                          {p.isFree ? 'FREE' : formatCurrencyNgn(p.monthlyPriceNgn)}
                          {!p.isFree && <span className="text-xs font-medium text-[#5A6782]"> / month</span>}
                        </div>
                        <p className="text-[11px] text-[#5A6782] mt-1">
                          {p.maxListings === null ? 'Unlimited listings' : `Up to ${p.maxListings} listings`} · Up to {p.maxBoostedListings} boosted
                        </p>
                        <ul className="mt-3 space-y-1.5 text-[11px] text-[#334155] border-t border-[#DCE3F0] pt-3">
                          {p.features.map((f) => (
                            <li key={f} className="flex items-start gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0 mt-0.5" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className={`mt-4 text-xs font-bold ${selected ? 'text-[#1B3688]' : 'text-[#5A6782]'}`}>
                        {selected ? 'Selected Package' : 'Select'}
                      </div>
                    </button>
                  );
                })}
              </div>

              {plan.isFree ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleActivateBasic}
                  className="w-full py-3 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-sm font-bold disabled:opacity-60"
                >
                  {saving ? 'Activating...' : 'Activate Free Founding Vendor Basic'}
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-md bg-[#FEF9C3] border border-[#E8C547] text-xs text-[#0B1B48]">
                    <strong>Demo Payment Flow (No real money charged):</strong> Live payment processing is not yet connected. Confirming below simulates activation for investor demonstration only.
                  </div>
                  {!pendingOrder ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleCreatePaidOrder}
                      className="w-full py-3 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-sm font-bold disabled:opacity-60"
                    >
                      {saving ? 'Creating Order...' : `Start Demo Checkout (${formatCurrencyNgn(plan.monthlyPriceNgn)}/month)`}
                    </button>
                  ) : (
                    <div className="p-4 rounded-md bg-white border-2 border-[#0B1B48] space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#5A6782]">Demo Order Reference</span>
                        <span className="font-mono font-bold text-[#0B1B48]">{pendingOrder.reference}</span>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleConfirmTestPayment}
                        className="w-full py-3 rounded-md bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold disabled:opacity-60"
                      >
                        {saving ? 'Confirming...' : `Confirm Demo Payment (${formatCurrencyNgn(pendingOrder.totalNgn)})`}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(4)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button type="button" onClick={() => persistProgress(6)} className="text-xs font-bold text-[#5A6782] hover:text-[#0B1B48] hover:underline">
                  Skip for now →
                </button>
              </div>
            </div>
          )}

          {/* STEP 6: VERIFICATION INTRODUCTION (3 DISTINCT PROCESSES) */}
          {step === 6 && (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 6 of 7 · Verification Explained</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">
                  Three separate verification processes on TREMP
                </h2>
                <p className="text-xs text-[#5A6782] mt-1">
                  These checks serve different purposes and use separate document submissions — they are never combined into a single form.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] space-y-2">
                  <UserCheck className="w-5 h-5 text-[#1B3688]" />
                  <h3 className="font-display font-bold text-sm text-[#0B1B48]">1. Personal Identity Verification</h3>
                  <p className="text-[#5A6782] leading-relaxed">
                    Confirms the individual account holder or company representative using a valid government-issued ID before company verification begins.
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] space-y-2">
                  <ShieldCheck className="w-5 h-5 text-[#16A34A]" />
                  <h3 className="font-display font-bold text-sm text-[#0B1B48]">2. Company Verification / Verified Agent</h3>
                  <p className="text-[#5A6782] leading-relaxed">
                    Open to registered Estate Agents and Developers. Requires CAC Certificate of Incorporation and Proof of Business Address, manually reviewed by TREMP.
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] space-y-2">
                  <FileText className="w-5 h-5 text-[#E8C547]" />
                  <h3 className="font-display font-bold text-sm text-[#0B1B48]">3. Property Legal Documentation</h3>
                  <p className="text-[#5A6782] leading-relaxed">
                    Submitted per property listing in Step 5 of the enlistment wizard (Deed of Conveyance, Power of Attorney, C of O, Governor&apos;s Consent, Gazette, Survey Plan).
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-md bg-[#EEF2FA] border border-[#1B3688]/20 text-xs text-[#334155]">
                Uploading a document never automatically marks an account or property as verified. Authorized TREMP administrators review every submission manually.
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button type="button" onClick={() => setStep(5)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <div className="flex flex-wrap gap-2">
                  {canApplyCompanyVerification && (
                    <button
                      type="button"
                      onClick={() => handleFinish('/vendor/verification')}
                      className="px-4 py-2.5 rounded-md bg-[#EEF2FA] border border-[#DCE3F0] text-[#0B1B48] text-xs font-bold"
                    >
                      Start Company Verification
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => persistProgress(7)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 7: ONBOARDING COMPLETION */}
          {step === 7 && (
            <div className="space-y-5 text-center py-4">
              <div className="w-12 h-12 rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">
                Welcome, {user?.firstName || 'Member'}!
              </h2>
              <p className="text-sm text-[#5A6782] max-w-lg mx-auto">
                Your <strong>{user ? getAccountTypeLabel(user.role) : 'TREMP'}</strong> setup is complete and saved to your account.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {roleIsSeeker ? (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleFinish('/explore')}
                      className="px-5 py-3 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-xs font-bold"
                    >
                      Explore Properties
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleFinish('/account')}
                      className="px-5 py-3 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold"
                    >
                      Open My Account
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleFinish('/vendor/properties/new')}
                      className="px-5 py-3 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-xs font-bold"
                    >
                      Add First Property
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleFinish('/vendor/dashboard')}
                      className="px-5 py-3 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold"
                    >
                      Open Vendor Dashboard
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
