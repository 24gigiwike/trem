import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatCurrencyNgn,
  PLAN_ORDER,
  SUBSCRIPTION_PLANS,
} from '../../shared/commercial';
import { getAccountTypeLabel, type PaymentOrder, type PlanCode } from '../../shared/types';
import { TremLogo } from '../../components/TremLogo';

const STEPS = [
  { num: 1, label: 'Welcome' },
  { num: 2, label: 'Account' },
  { num: 3, label: 'Profile' },
  { num: 4, label: 'Package' },
  { num: 5, label: 'Activation' },
  { num: 6, label: 'Verification' },
  { num: 7, label: 'Ready' },
];

export function VendorOnboardingPage() {
  const { user, vendorProfile, subscription, canApplyCompanyVerification, refreshSession, apiFetch } = useApp();
  const navigate = useNavigate();

  const initialStep = Math.min(Math.max(vendorProfile?.onboardingStep || 1, 1), 7);
  const [step, setStep] = useState(initialStep);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Step 3: Business profile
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

  // Step 4 & 5: Package selection + test checkout
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>(subscription?.planCode || 'basic');
  const [pendingOrder, setPendingOrder] = useState<PaymentOrder | null>(null);

  useEffect(() => {
    if (!vendorProfile) return;
    if (vendorProfile.onboardingStep && vendorProfile.onboardingStep > step) {
      setStep(Math.min(vendorProfile.onboardingStep, 7));
    }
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

  const persistStep = async (nextStep: number, extra: Record<string, unknown> = {}) => {
    await apiFetch('/api/vendor/profile', {
      method: 'PATCH',
      body: JSON.stringify({ onboardingStep: nextStep, ...extra }),
    });
    setStep(nextStep);
    await refreshSession();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim()) {
      setError('Please enter your display or company name.');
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
        onboardingStep: 4,
      };
      if (!vendorProfile?.companyLocked) {
        payload.businessName = businessName.trim();
        payload.address = address.trim();
      }
      await apiFetch('/api/vendor/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await refreshSession();
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save business profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<{ url: string }>('/api/uploads', {
        method: 'POST',
        body: form,
      });
      if (res.url) setLogoUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload logo image.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleActivateBasic = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/billing/activate-free-basic', { method: 'POST' });
      await persistStep(6);
      setNotice('Founding Vendor Program (FREE) activated — up to 3 active listings unlocked.');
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
      setNotice(`Test checkout order ${res.order.reference} created. Confirm below to activate your sandbox subscription.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate subscription order.');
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
      await persistStep(6);
      setNotice(`${SUBSCRIPTION_PLANS[selectedPlan].name} activated via Test Checkout.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm test checkout.');
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async (target: string) => {
    setSaving(true);
    setError('');
    try {
      await apiFetch('/api/vendor/profile', {
        method: 'PATCH',
        body: JSON.stringify({ onboardingStep: 7, onboardingCompleted: true }),
      });
      await refreshSession();
      navigate(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to finish onboarding.');
      setSaving(false);
    }
  };

  const plan = SUBSCRIPTION_PLANS[selectedPlan];

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#0B1B48] flex flex-col">
      <header className="h-16 bg-white border-b border-[#DCE3F0] px-4 sm:px-8 flex items-center justify-between">
        <Link to="/">
          <TremLogo subtitle="Vendor Onboarding" />
        </Link>
        <div className="flex items-center gap-3 text-xs">
          <span className="hidden sm:inline text-[#5A6782]">
            {user?.firstName} {user?.lastName} ({user ? getAccountTypeLabel(user.role) : ''})
          </span>
          <Link to="/vendor/dashboard" className="px-3 py-1.5 rounded-md border border-[#DCE3F0] font-bold hover:bg-[#F4F6FA]">
            Go to Workspace
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-[920px] w-full mx-auto px-4 py-8 sm:py-10 space-y-6">
        {/* Stepper */}
        <div className="bg-white rounded-lg border border-[#DCE3F0] p-4 overflow-x-auto">
          <div className="flex items-center justify-between min-w-[600px] gap-2">
            {STEPS.map((s) => {
              const active = step === s.num;
              const done = step > s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => (s.num <= Math.max(step, vendorProfile?.onboardingStep || 1) ? setStep(s.num) : undefined)}
                  className={`flex items-center gap-2 text-xs font-bold whitespace-nowrap ${
                    active ? 'text-[#0B1B48]' : done ? 'text-[#16A34A]' : 'text-[#94A3B8]'
                  }`}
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

        {error && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{error}</div>}
        {notice && <div className="p-3 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-xs font-bold text-[#15803D]">{notice}</div>}

        <div className="bg-white rounded-lg border border-[#DCE3F0] p-6 sm:p-8 space-y-6">
          {/* STEP 1: WELCOME */}
          {step === 1 && (
            <div className="space-y-5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#EEF2FA] text-[#1B3688] text-[11px] font-bold uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                Step 1 of 7 · Welcome to TREMP
              </span>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">
                Set up your {user ? getAccountTypeLabel(user.role) : 'Vendor'} workspace
              </h1>
              <p className="text-sm text-[#5A6782] leading-relaxed max-w-2xl">
                We will walk you through confirming your account details, completing your vendor profile, selecting a package (starting with the FREE Founding Vendor Program), and optionally preparing your account for Verified Agent status.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <Building2 className="w-5 h-5 text-[#1B3688] mb-2" />
                  <div className="font-bold text-[#0B1B48]">Resumable Setup</div>
                  <p className="text-[#5A6782] mt-1">Your progress saves automatically at every step.</p>
                </div>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <CreditCard className="w-5 h-5 text-[#1B3688] mb-2" />
                  <div className="font-bold text-[#0B1B48]">Start Free Today</div>
                  <p className="text-[#5A6782] mt-1">Founding Vendor Program offers 3 active listings at ₦0.</p>
                </div>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <ShieldCheck className="w-5 h-5 text-[#16A34A] mb-2" />
                  <div className="font-bold text-[#0B1B48]">Manual Trust Review</div>
                  <p className="text-[#5A6782] mt-1">Companies can apply for the Verified Agent badge after setup.</p>
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => persistStep(2)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold"
                >
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: ACCOUNT INFO */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 2 of 7 · Account Confirmation</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">Confirm your account information</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <div className="text-[11px] font-bold uppercase text-[#5A6782]">Full Name</div>
                  <div className="font-bold text-[#0B1B48] mt-1">{user?.firstName} {user?.lastName}</div>
                </div>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <div className="text-[11px] font-bold uppercase text-[#5A6782]">Account Type</div>
                  <div className="font-bold text-[#1B3688] mt-1">{user ? getAccountTypeLabel(user.role) : 'Vendor'}</div>
                </div>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <div className="text-[11px] font-bold uppercase text-[#5A6782]">Email Address</div>
                  <div className="font-semibold text-[#0B1B48] mt-1">{user?.email}</div>
                </div>
                <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
                  <div className="text-[11px] font-bold uppercase text-[#5A6782]">Phone Number</div>
                  <div className="font-semibold text-[#0B1B48] mt-1">{user?.phone || 'Not provided yet'}</div>
                </div>
              </div>
              <p className="text-xs text-[#5A6782]">
                Need to update your personal details or switch from Owner to Estate Agent / Developer? You can do that anytime inside{' '}
                <Link to="/account/profile" className="text-[#1B3688] font-bold hover:underline">My Profile</Link>.
              </p>
              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(1)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button type="button" onClick={() => persistStep(3)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold">
                  <span>Continue to Business Profile</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: BUSINESS PROFILE */}
          {step === 3 && (
            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 3 of 7 · Vendor Profile</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">Complete your business profile</h2>
                <p className="text-xs text-[#5A6782] mt-1">
                  If you plan to apply for Verified Agent status, ensure your company name matches your CAC Certificate of Incorporation and include your full street address (house/suite/shop number &amp; street name).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1">Business / Display Name *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(vendorProfile?.companyLocked)}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Business Email</label>
                  <input
                    type="email"
                    value={businessEmail}
                    onChange={(e) => setBusinessEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Business Phone / WhatsApp</label>
                  <input
                    type="tel"
                    value={businessPhone}
                    onChange={(e) => setBusinessPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1">Full Business Address (House/Suite/Shop No. &amp; Street)</label>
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
                  <label className="block text-xs font-bold mb-1">Logo Upload (Optional)</label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-md border border-dashed border-[#94A3B8] bg-[#F4F6FA] text-xs font-semibold cursor-pointer hover:bg-[#EEF2FA]">
                    <UploadCloud className="w-4 h-4 text-[#1B3688]" />
                    <span>{uploadingLogo ? 'Uploading...' : logoUrl ? 'Replace Logo' : 'Upload Image'}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1">Short Description</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Briefly describe your properties, markets served, or specialties..."
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(2)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold disabled:opacity-60">
                  <span>{saving ? 'Saving...' : 'Save & Choose Package'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: CHOOSE PACKAGE */}
          {step === 4 && (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 4 of 7 · Vendor Packages</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">Select your listing package</h2>
                <p className="text-xs text-[#5A6782] mt-1">
                  Listing boosts are billed separately and depend on your active package allowance.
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
                          {!p.isFree && <span className="text-xs font-medium text-[#5A6782]"> / mo</span>}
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

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(3)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button type="button" onClick={() => persistStep(5)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold">
                  <span>Continue to Activation</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 5: ACTIVATION / TEST CHECKOUT */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 5 of 7 · Package Activation</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">
                  {plan.isFree ? 'Activate your FREE Founding Vendor Program' : `Test Checkout: ${plan.name}`}
                </h2>
              </div>

              <div className="p-5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold uppercase text-[#5A6782]">{plan.name}</div>
                  <div className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1 tabular-nums">
                    {plan.isFree ? '₦0 (FREE)' : `${formatCurrencyNgn(plan.monthlyPriceNgn)} / month`}
                  </div>
                  <div className="text-xs text-[#5A6782] mt-1">
                    {plan.maxListings === null ? 'Unlimited active listings' : `Up to ${plan.maxListings} active listings`} · Up to {plan.maxBoostedListings} boosted
                  </div>
                </div>
                {subscription?.planCode === selectedPlan && (
                  <span className="px-3 py-1 rounded bg-[#DCFCE7] text-[#15803D] text-xs font-bold">Already Active</span>
                )}
              </div>

              {plan.isFree ? (
                <div className="space-y-4">
                  <p className="text-xs text-[#5A6782]">
                    No payment is required. Clicking below immediately activates the Founding Vendor Program on your account with no fake monthly expiry.
                  </p>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleActivateBasic}
                    className="w-full py-3 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-sm font-bold disabled:opacity-60"
                  >
                    {saving ? 'Activating...' : 'Activate Free Founding Vendor Program'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-md bg-[#FEF9C3] border border-[#E8C547] text-xs text-[#0B1B48]">
                    <strong>Test / Sandbox Checkout:</strong> Live card/bank processing is not yet connected in this environment. Orders are confirmed via server-verified test webhook simulation so you can test the full workflow end-to-end.
                  </div>

                  {!pendingOrder ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleCreatePaidOrder}
                      className="w-full py-3 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-sm font-bold disabled:opacity-60"
                    >
                      {saving ? 'Creating Order...' : `Create Test Checkout Order (${formatCurrencyNgn(plan.monthlyPriceNgn)})`}
                    </button>
                  ) : (
                    <div className="p-4 rounded-md bg-white border-2 border-[#0B1B48] space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#5A6782]">Order Reference</span>
                        <span className="font-mono font-bold text-[#0B1B48]">{pendingOrder.reference}</span>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleConfirmTestPayment}
                        className="w-full py-3 rounded-md bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold disabled:opacity-60"
                      >
                        {saving ? 'Confirming...' : `Confirm Test Payment (${formatCurrencyNgn(pendingOrder.totalNgn)})`}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(4)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button type="button" onClick={() => persistStep(6)} className="text-xs font-bold text-[#5A6782] hover:text-[#0B1B48] hover:underline">
                  Skip for now →
                </button>
              </div>
            </div>
          )}

          {/* STEP 6: VERIFICATION INTRO */}
          {step === 6 && (
            <div className="space-y-5">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Step 6 of 7 · Verification &amp; Trust</span>
                <h2 className="font-display font-extrabold text-2xl text-[#0B1B48] mt-1">
                  {canApplyCompanyVerification ? 'Verified Agent Program (Optional)' : 'Identity & Account Status'}
                </h2>
              </div>

              {canApplyCompanyVerification ? (
                <div className="p-5 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] space-y-3 text-xs text-[#334155]">
                  <div className="flex items-center gap-2 font-display font-bold text-sm text-[#0B1B48]">
                    <ShieldCheck className="w-5 h-5 text-[#16A34A]" />
                    <span>How company verification works</span>
                  </div>
                  <p>
                    1. Submit your <strong>Identity Verification</strong> first.<br />
                    2. Ensure your company name matches your CAC Certificate of Incorporation and your full street address is saved.<br />
                    3. Upload clear <strong>color scans</strong> (no photocopies, B&amp;W, or screenshots) of your Certificate of Incorporation (no Business Name registrations) and ONE Proof of Business Address.
                  </p>
                  <p className="text-[#5A6782]">
                    All applications are manually reviewed by the TREMP team. Approved companies receive the Verified Agent badge and can request a free business website.
                  </p>
                  <div className="pt-1 flex flex-wrap gap-3">
                    <Link to="/how-to-become-verified" className="text-[#1B3688] font-bold hover:underline">
                      Read full Verified Agent guide →
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="p-5 rounded-lg bg-[#EEF2FA] border border-[#1B3688]/20 text-xs text-[#334155] space-y-2">
                  <div className="flex items-center gap-2 font-display font-bold text-sm text-[#0B1B48]">
                    <UserCheck className="w-5 h-5 text-[#1B3688]" />
                    <span>Owner Account Ready</span>
                  </div>
                  <p>
                    The Verified Agent Program is open to registered <strong>Estate Agents</strong> and <strong>Developers</strong>. As an Owner you can list and manage properties directly — or switch your account type anytime in My Profile.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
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
                      Start Verification Now
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => persistStep(7)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B1B48] text-white text-xs font-bold"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 7: READY */}
          {step === 7 && (
            <div className="space-y-5 text-center py-4">
              <div className="w-12 h-12 rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">Your TREMP workspace is ready</h2>
              <p className="text-sm text-[#5A6782] max-w-lg mx-auto">
                Your profile and setup preferences are saved. Start publishing your first property listing or open your vendor dashboard.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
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
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
