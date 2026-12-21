import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  LifeBuoy,
  Lock,
  MessageSquare,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatCurrencyNgn,
  PLAN_ORDER,
  SUBSCRIPTION_PLANS,
} from '../../shared/commercial';
import {
  getIdentityStatusLabel,
  getVerificationMeta,
  isVerifiedStatus,
  REQUIRED_ADDRESS_DOC_TYPES,
  VERIFICATION_DISCLAIMER,
} from '../../shared/verification';
import type {
  EnquiryRecord,
  PaymentOrder,
  PlanCode,
  SubscriptionRecord,
  SupportEnquiry,
  VendorProfile,
} from '../../shared/types';
import { PortalShell } from '../../components/PortalShell';

/* ---------- 1. LEADS & ENQUIRIES ---------- */
export function VendorLeadsPage() {
  const { vendorProfile, apiFetch } = useApp();
  const [enquiries, setEnquiries] = useState<EnquiryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLeads = async () => {
    if (!vendorProfile) return;
    setError('');
    try {
      const res = await apiFetch<{ enquiries: EnquiryRecord[] }>('/api/vendor/enquiries');
      setEnquiries(res.enquiries || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load enquiries.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLeads();
  }, [vendorProfile?.id]);

  const updateStatus = async (id: string, status: 'responded' | 'scheduled' | 'closed') => {
    try {
      await apiFetch(`/api/vendor/enquiries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadLeads();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update enquiry status.');
    }
  };

  return (
    <PortalShell title="Enquiries">
      <div className="space-y-5">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Lead Management</span>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">Enquiries &amp; Inspection Requests</h1>
        </div>
        {error && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{error}</div>}
        {loading ? (
          <div className="h-40 rounded-lg bg-white border border-[#DCE3F0] animate-pulse" />
        ) : enquiries.length === 0 ? (
          <div className="bg-white rounded-lg border border-[#DCE3F0] p-10 text-center space-y-2">
            <MessageSquare className="w-8 h-8 text-[#94A3B8] mx-auto" />
            <h2 className="font-display font-bold text-base text-[#0B1B48]">No Enquiries Yet</h2>
            <p className="text-xs text-[#5A6782]">When prospective buyers or tenants enquire about your listings, they appear here.</p>
          </div>
        ) : (
          <div className="bg-white rounded-lg border border-[#DCE3F0] divide-y divide-[#DCE3F0]">
            {enquiries.map((lead) => (
              <div key={lead.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-bold text-base text-[#0B1B48]">{lead.fullName}</span>
                    <span className="px-2 py-0.5 rounded bg-[#EEF2FA] text-[#1B3688] text-[10px] font-bold uppercase">{lead.status}</span>
                    {lead.propertyRef && <span className="font-mono text-[11px] text-[#5A6782]">{lead.propertyRef}</span>}
                  </div>
                  <div className="text-xs font-semibold text-[#334155]">{lead.propertyTitle || 'General Portfolio Enquiry'}</div>
                  <div className="text-xs text-[#5A6782]">{lead.phone} · {lead.email}</div>
                  {lead.message && <p className="text-xs text-[#334155] pt-1 max-w-2xl">{lead.message}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={`https://wa.me/${lead.phone.replace(/[^0-9]/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-md bg-[#E8C547] text-[#0B1B48] text-xs font-bold"
                  >
                    WhatsApp
                  </a>
                  {lead.status === 'new' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(lead.id, 'responded')}
                      className="px-3 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold hover:bg-[#F4F6FA]"
                    >
                      Mark Responded
                    </button>
                  )}
                  {lead.status !== 'scheduled' && lead.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(lead.id, 'scheduled')}
                      className="px-3 py-2 rounded-md border border-[#DCE3F0] text-xs font-bold hover:bg-[#F4F6FA]"
                    >
                      Inspection Scheduled
                    </button>
                  )}
                  {lead.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(lead.id, 'closed')}
                      className="px-3 py-2 rounded-md border border-[#DCE3F0] text-[#5A6782] text-xs font-bold hover:bg-[#F4F6FA]"
                    >
                      Close
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}

/* ---------- 2. SUBSCRIPTION & BILLING ---------- */
export function VendorBillingPage() {
  const { vendorProfile, refreshSession, apiFetch } = useApp();
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [usage, setUsage] = useState<{
    usedListings: number;
    maxListings: number | null;
    usedBoostedListings: number;
    maxBoostedListings: number;
  } | null>(null);
  const [pendingOrder, setPendingOrder] = useState<PaymentOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBilling = async () => {
    if (!vendorProfile) return;
    setError('');
    try {
      const res = await apiFetch<{
        subscription: SubscriptionRecord | null;
        orders: PaymentOrder[];
        usage: typeof usage;
      }>('/api/billing/overview');
      setSubscription(res.subscription);
      setOrders(res.orders || []);
      setUsage(res.usage || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load subscription details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBilling();
  }, [vendorProfile?.id]);

  const handleActivateBasic = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/billing/activate-free-basic', { method: 'POST' });
      await loadBilling();
      await refreshSession();
      setNotice('Founding Vendor Program (FREE) activated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to activate Basic plan.');
    } finally {
      setBusy(false);
    }
  };

  const handleOrderPlan = async (planCode: PlanCode) => {
    if (planCode === 'basic') {
      await handleActivateBasic();
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ order: PaymentOrder }>('/api/billing/orders', {
        method: 'POST',
        body: JSON.stringify({
          orderType: 'subscription',
          planCode,
          billingMonths: 1,
          paymentMethod: 'test_sandbox',
          idempotencyKey: `sub-${planCode}-${Date.now()}`,
        }),
      });
      setPendingOrder(res.order);
      setNotice(`Test checkout order ${res.order.reference} created. Confirm below to activate ${SUBSCRIPTION_PLANS[planCode].name}.`);
      await loadBilling();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create subscription order.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmTestOrder = async (ref: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/billing/sandbox-confirm/${ref}`, { method: 'POST' });
      setPendingOrder(null);
      await loadBilling();
      await refreshSession();
      setNotice('Subscription updated via Test Checkout.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm test checkout.');
    } finally {
      setBusy(false);
    }
  };

  const activePlan = subscription ? SUBSCRIPTION_PLANS[subscription.planCode] : null;

  return (
    <PortalShell title="Subscription">
      <div className="space-y-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Packages &amp; Billing</span>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">Subscription &amp; Usage</h1>
        </div>

        {error && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{error}</div>}
        {notice && <div className="p-3 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-xs font-bold text-[#15803D]">{notice}</div>}

        {pendingOrder && (
          <div className="p-4 rounded-lg bg-[#FEF9C3] border-2 border-[#E8C547] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#0B1B48]">
              <strong>Test Checkout Pending:</strong> Reference <span className="font-mono">{pendingOrder.reference}</span> ·{' '}
              <strong>{formatCurrencyNgn(pendingOrder.totalNgn)}</strong>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleConfirmTestOrder(pendingOrder.reference)}
              className="px-4 py-2 rounded-md bg-[#16A34A] text-white text-xs font-bold whitespace-nowrap"
            >
              Confirm Test Payment
            </button>
          </div>
        )}

        {/* Active Plan + Usage Meters */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6782]">Current Package</div>
            {loading ? (
              <div className="h-12 bg-[#F4F6FA] rounded animate-pulse" />
            ) : activePlan ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display font-extrabold text-2xl text-[#0B1B48]">{activePlan.name}</h2>
                  <span className="px-2 py-0.5 rounded bg-[#DCFCE7] text-[#15803D] text-[10px] font-bold uppercase">Active</span>
                </div>
                <p className="text-xs text-[#5A6782]">
                  {activePlan.isFree ? 'FREE (no recurring fee, no fake expiry)' : `${formatCurrencyNgn(activePlan.monthlyPriceNgn)} / month`}
                  {subscription?.expiresAt ? ` · Current cycle ends ${new Date(subscription.expiresAt).toLocaleDateString()}` : ''}
                </p>
              </>
            ) : (
              <p className="text-sm text-[#5A6782]">No active package yet. Activate Founding Vendor Program (FREE) or choose a paid plan below.</p>
            )}
          </div>
          <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-3 text-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A6782]">Allowance Usage</div>
            <div className="flex justify-between font-bold text-[#0B1B48]">
              <span>Active Listings</span>
              <span className="tabular-nums">
                {usage?.usedListings ?? 0} / {usage?.maxListings === null ? 'Unlimited' : usage?.maxListings ?? 0}
              </span>
            </div>
            <div className="flex justify-between font-bold text-[#0B1B48]">
              <span>Boosted Listings</span>
              <span className="tabular-nums">
                {usage?.usedBoostedListings ?? 0} / {usage?.maxBoostedListings ?? 0}
              </span>
            </div>
          </div>
        </div>

        {/* 3 Plans */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PLAN_ORDER.map((code) => {
            const p = SUBSCRIPTION_PLANS[code];
            const isCurrent = subscription?.planCode === code;
            return (
              <div
                key={code}
                className={`rounded-lg p-5 border flex flex-col justify-between ${
                  code === 'premium' ? 'bg-[#071336] text-white border-[#E8C547]' : 'bg-white text-[#0B1B48] border-[#DCE3F0]'
                }`}
              >
                <div>
                  <span className="inline-block px-2 py-0.5 rounded bg-[#E8C547]/40 text-[#0B1B48] text-[10px] font-bold uppercase mb-2">
                    {p.isFree ? 'Free Launch Tier' : p.popular ? 'Most Popular' : 'Agency & Developer'}
                  </span>
                  <h3 className="font-display font-bold text-lg">{p.name}</h3>
                  <div className={`font-display font-extrabold text-2xl mt-2 tabular-nums ${code === 'premium' ? 'text-[#E8C547]' : ''}`}>
                    {p.isFree ? 'FREE' : formatCurrencyNgn(p.monthlyPriceNgn)}
                    {!p.isFree && <span className="text-xs font-medium opacity-75"> / month</span>}
                  </div>
                  <p className={`text-[11px] mt-1 ${code === 'premium' ? 'text-slate-300' : 'text-[#5A6782]'}`}>
                    {p.maxListings === null ? 'Unlimited listings' : `Up to ${p.maxListings} listings`} · Up to {p.maxBoostedListings} boosted
                  </p>
                  <ul className="mt-4 space-y-1.5 text-xs border-t border-current/10 pt-3">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${code === 'premium' ? 'text-[#E8C547]' : 'text-[#16A34A]'}`} />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  disabled={busy || isCurrent}
                  onClick={() => handleOrderPlan(code)}
                  className={`mt-5 w-full py-2.5 rounded-md text-xs font-bold disabled:opacity-60 ${
                    code === 'premium'
                      ? 'bg-[#E8C547] text-[#0B1B48]'
                      : 'bg-[#0B1B48] text-white hover:bg-[#1B3688]'
                  }`}
                >
                  {isCurrent ? 'Current Plan' : p.isFree ? 'Activate Free Plan' : `Select ${p.shortName} (Test Checkout)`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Order History */}
        <div className="bg-white rounded-lg border border-[#DCE3F0] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE3F0]">
            <h2 className="font-display font-bold text-base text-[#0B1B48]">Payment &amp; Order History</h2>
          </div>
          {orders.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5A6782]">No orders recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F6FA] border-b border-[#DCE3F0] text-[#5A6782] uppercase">
                  <tr>
                    <th className="py-3 px-4">Reference</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Plan / Boost</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3F0]">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 px-4 font-mono font-bold">{o.reference}</td>
                      <td className="py-3 px-4 uppercase">{o.orderType}</td>
                      <td className="py-3 px-4 uppercase">{o.targetId || '—'}</td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums">{formatCurrencyNgn(o.totalNgn)}</td>
                      <td className="py-3 px-4 uppercase font-bold">
                        {o.status}
                        {o.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleConfirmTestOrder(o.reference)}
                            className="ml-2 text-[#1B3688] hover:underline"
                          >
                            Confirm Test
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-[#5A6782]">{new Date(o.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}

/* ---------- 3. VERIFIED AGENT PROGRAM / KYC ---------- */
export function VendorKycPage() {
  const { vendorProfile, canApplyCompanyVerification, refreshSession, apiFetch } = useApp();
  const [vendor, setVendor] = useState<VendorProfile | null>(vendorProfile);
  const [docs, setDocs] = useState<Array<{ id: string; docType: string; docLabel: string; fileName: string; fileUrl: string; status: string; uploadedAt: string }>>([]);
  const [addressDocType, setAddressDocType] = useState<string>(vendorProfile?.addressDocType || REQUIRED_ADDRESS_DOC_TYPES[0].value);
  const [rcNumber, setRcNumber] = useState(vendorProfile?.rcNumber || '');
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadKyc = async () => {
    if (!vendorProfile) return;
    try {
      const res = await apiFetch<{
        vendor: VendorProfile;
        documents: typeof docs;
      }>('/api/vendor/kyc');
      setVendor(res.vendor);
      setDocs(res.documents || []);
      setRcNumber((curr) => curr || res.vendor.rcNumber || '');
      if (res.vendor.addressDocType) setAddressDocType(res.vendor.addressDocType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load verification status.');
    }
  };

  useEffect(() => {
    loadKyc();
  }, [vendorProfile?.id]);

  const handleUploadDoc = async (docType: 'representative_id' | 'company_reg' | 'proof_of_address', file: File) => {
    setUploadingType(docType);
    setError('');
    setNotice('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('docType', docType);
      const label =
        docType === 'representative_id'
          ? 'Identity Verification Document'
          : docType === 'company_reg'
          ? 'Certificate of Incorporation (Color Scan)'
          : `Proof of Business Address (${REQUIRED_ADDRESS_DOC_TYPES.find((d) => d.value === addressDocType)?.label || addressDocType})`;
      form.append('docLabel', label);
      await apiFetch('/api/vendor/kyc/upload', { method: 'POST', body: form });
      setNotice('Document securely uploaded to private storage.');
      await loadKyc();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploadingType(null);
    }
  };

  const handleSubmitIdentity = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/vendor/verification/identity', { method: 'POST' });
      setNotice('Identity verification submitted for manual review.');
      await loadKyc();
      await refreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit identity verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitCompanyApplication = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/vendor/verification/application', {
        method: 'POST',
        body: JSON.stringify({
          addressDocType,
          rcNumber: rcNumber.trim(),
        }),
      });
      setNotice('Verified Agent application submitted for manual review by the TREMP team.');
      await loadKyc();
      await refreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit verification application.');
    } finally {
      setBusy(false);
    }
  };

  const vStatus = vendor?.verificationStatus || 'not_started';
  const vMeta = getVerificationMeta(vStatus);
  const identityStatus = vendor?.identityStatus || 'not_started';
  const profileComplete = Boolean(vendor?.businessName?.trim() && vendor?.address?.trim());
  const hasIdDoc = docs.some((d) => d.docType === 'representative_id');
  const hasCompanyDoc = docs.some((d) => d.docType === 'company_reg');
  const hasAddressDoc = docs.some((d) => d.docType === 'proof_of_address');

  return (
    <PortalShell title="Verification">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Verified Agent Program</span>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">Company Verification &amp; KYC</h1>
            <p className="text-xs sm:text-sm text-[#5A6782] mt-1">
              All verification reviews are conducted manually by the TREMP team. Uploading files does not auto-verify an account.
            </p>
          </div>
          <Link to="/how-to-become-verified" className="text-xs font-bold text-[#1B3688] hover:underline whitespace-nowrap">
            Read full verification rules →
          </Link>
        </div>

        {/* Status Card */}
        <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2.5 py-0.5 rounded text-xs font-bold uppercase ${vMeta.badgeClass}`}>{vMeta.label}</span>
              <span className="px-2.5 py-0.5 rounded bg-[#F4F6FA] border border-[#DCE3F0] text-xs font-semibold text-[#334155]">
                Identity: {getIdentityStatusLabel(identityStatus)}
              </span>
            </div>
            <p className="text-xs text-[#334155] mt-2">{vendor?.verificationNotes || vMeta.description}</p>
          </div>
          {isVerifiedStatus(vStatus) && (
            <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#DCFCE7] text-[#15803D] text-xs font-bold shrink-0">
              <ShieldCheck className="w-4 h-4" />
              <span>Verified Agent</span>
            </div>
          )}
        </div>

        {!canApplyCompanyVerification && (
          <div className="p-5 rounded-lg bg-[#FEF9C3] border border-[#E8C547] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#0B1B48]">
            <div>
              <strong>Company verification is open to Estate Agents &amp; Developers.</strong>{' '}
              Switch your Owner account type in My Profile to apply for the Verified Agent badge.
            </div>
            <Link to="/account/profile" className="px-4 py-2 rounded-md bg-[#0B1B48] text-white font-bold whitespace-nowrap">
              Open My Profile
            </Link>
          </div>
        )}

        {error && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{error}</div>}
        {notice && <div className="p-3 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-xs font-bold text-[#15803D]">{notice}</div>}

        {/* Post-Approval Lock & Free Business Website Tracker */}
        {isVerifiedStatus(vStatus) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-display font-bold text-sm text-[#0B1B48]">
                <Lock className="w-4 h-4 text-[#1B3688]" />
                <span>Verified Profile Lock</span>
              </div>
              <p className="text-[#5A6782]">
                Your verified company name (<strong>{vendor?.businessName}</strong>) and address are locked against direct edits to protect seekers. Need a correction? Submit a ticket via{' '}
                <Link to="/vendor/support" className="text-[#1B3688] font-bold hover:underline">Help &amp; Support</Link>.
              </p>
            </div>
            <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-display font-bold text-sm text-[#0B1B48]">
                <Globe className="w-4 h-4 text-[#16A34A]" />
                <span>Free Business Website</span>
              </div>
              <div className="font-bold text-[#0B1B48] uppercase text-[11px]">
                Status: {(vendor?.websiteStatus || 'not_requested').replace('_', ' ')}
              </div>
              {vendor?.websiteStatus === 'provisioned' && vendor.websiteUrl ? (
                <a href={vendor.websiteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#1B3688] font-bold hover:underline">
                  <span>{vendor.websiteUrl}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <p className="text-[#5A6782]">
                  {vendor?.websiteStatus === 'pending_provisioning'
                    ? 'Your free business website is queued for provisioning by the TREMP team.'
                    : 'Included with Verified Agent approval. Contact Help & Support to request provisioning.'}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Step A: Identity Verification */}
        <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-base text-[#0B1B48]">Step A · Identity Verification (Required First)</h2>
            <span className="text-xs font-bold text-[#1B3688]">{getIdentityStatusLabel(identityStatus)}</span>
          </div>
          <p className="text-xs text-[#5A6782]">
            Upload a clear color scan of an authorized representative&apos;s government-issued ID (passport, driver&apos;s license, or national ID).
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-[#DCE3F0] bg-[#F4F6FA] hover:bg-[#EEF2FA] text-xs font-bold cursor-pointer">
              <UploadCloud className="w-4 h-4 text-[#1B3688]" />
              <span>{uploadingType === 'representative_id' ? 'Uploading...' : hasIdDoc ? 'Replace ID Document' : 'Upload ID Document'}</span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadDoc('representative_id', f);
                }}
              />
            </label>
            <button
              type="button"
              disabled={busy || !hasIdDoc || identityStatus === 'approved'}
              onClick={handleSubmitIdentity}
              className="px-4 py-2 rounded-md bg-[#0B1B48] text-white text-xs font-bold disabled:opacity-50"
            >
              Submit Identity Verification
            </button>
          </div>
        </div>

        {/* Step B: Profile Completeness */}
        <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-[#0B1B48]">Step B · Complete Company Profile</h2>
            <p className="text-xs text-[#5A6782] mt-1">
              Company Name: <strong className="text-[#0B1B48]">{vendor?.businessName || 'Missing'}</strong> · Address:{' '}
              <strong className="text-[#0B1B48]">{vendor?.address || 'Missing'}</strong>
            </p>
          </div>
          {profileComplete ? (
            <span className="px-3 py-1 rounded bg-[#DCFCE7] text-[#15803D] text-xs font-bold">Complete</span>
          ) : (
            <Link to="/vendor/settings" className="px-4 py-2 rounded-md bg-[#E8C547] text-[#0B1B48] text-xs font-bold whitespace-nowrap">
              Complete Profile
            </Link>
          )}
        </div>

        {/* Step C: Company Documents */}
        {canApplyCompanyVerification && (
          <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-5">
            <div>
              <h2 className="font-display font-bold text-base text-[#0B1B48]">Step C · Upload Color Scans of Required Documents</h2>
              <p className="text-xs text-[#5A6782] mt-1">
                Submit <strong>clear color scans only</strong> (no photocopies, black-and-white scans, or screenshots). Both files are stored privately and visible only to you and TREMP compliance reviewers.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-3">
                <div className="text-xs font-bold text-[#0B1B48]">1. Company Registration (Certificate of Incorporation)</div>
                <p className="text-[11px] text-[#5A6782]">
                  Original or Certified True Copy (CTC). Must match your profile name. <strong>Business Name registrations are NOT accepted.</strong>
                </p>
                <input
                  type="text"
                  value={rcNumber}
                  onChange={(e) => setRcNumber(e.target.value)}
                  placeholder="RC Number (e.g. RC-1234567)"
                  className="w-full px-3 py-2 rounded-md bg-white border border-[#DCE3F0] text-xs font-mono"
                />
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-white border border-[#DCE3F0] hover:bg-[#EEF2FA] text-xs font-bold cursor-pointer">
                  <UploadCloud className="w-4 h-4 text-[#1B3688]" />
                  <span>{uploadingType === 'company_reg' ? 'Uploading...' : hasCompanyDoc ? 'Replace Certificate' : 'Upload Certificate'}</span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadDoc('company_reg', f);
                    }}
                  />
                </label>
              </div>

              <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-3">
                <div className="text-xs font-bold text-[#0B1B48]">2. Proof of Business Address (Select ONE)</div>
                <select
                  value={addressDocType}
                  onChange={(e) => setAddressDocType(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-white border border-[#DCE3F0] text-xs"
                >
                  {REQUIRED_ADDRESS_DOC_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label} ({t.maxAge})
                    </option>
                  ))}
                </select>
                {addressDocType === 'bank_reference' && (
                  <p className="text-[11px] text-[#1B3688]">
                    Please contact TREMP via{' '}
                    <Link to="/vendor/support" className="font-bold underline">Help &amp; Support</Link> before submitting a Bank Reference Letter so we can share the letter wording template.
                  </p>
                )}
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-white border border-[#DCE3F0] hover:bg-[#EEF2FA] text-xs font-bold cursor-pointer">
                  <UploadCloud className="w-4 h-4 text-[#1B3688]" />
                  <span>{uploadingType === 'proof_of_address' ? 'Uploading...' : hasAddressDoc ? 'Replace Address Proof' : 'Upload Address Proof'}</span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadDoc('proof_of_address', f);
                    }}
                  />
                </label>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || !hasCompanyDoc || !hasAddressDoc || identityStatus === 'not_started' || !profileComplete}
              onClick={handleSubmitCompanyApplication}
              className="px-5 py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold disabled:opacity-50"
            >
              {busy ? 'Submitting...' : 'Submit Verified Agent Application'}
            </button>
          </div>
        )}

        {/* Uploaded Private Docs */}
        <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-[#0B1B48]">Uploaded Private Documents ({docs.length})</h2>
          {docs.length === 0 ? (
            <p className="text-xs text-[#5A6782]">No verification documents uploaded yet.</p>
          ) : (
            <div className="divide-y divide-[#DCE3F0]">
              {docs.map((d) => (
                <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#1B3688] shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-[#0B1B48] truncate">{d.docLabel}</div>
                      <div className="text-[11px] text-[#5A6782] truncate">
                        {d.fileName} · Uploaded {new Date(d.uploadedAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#F4F6FA] text-[10px] font-bold uppercase">{d.status}</span>
                    <a
                      href={d.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#1B3688] font-bold hover:underline"
                    >
                      View
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Exact Required Disclaimer */}
        <div className="p-4 rounded-lg bg-[#F4F6FA] border border-[#DCE3F0] text-xs text-[#334155] flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#1B3688] shrink-0 mt-0.5" />
          <p>{VERIFICATION_DISCLAIMER}</p>
        </div>
      </div>
    </PortalShell>
  );
}

/* ---------- 4. BUSINESS SETTINGS ---------- */
export function VendorSettingsPage() {
  const { vendorProfile, refreshSession, apiFetch } = useApp();
  const [businessName, setBusinessName] = useState(vendorProfile?.businessName || '');
  const [address, setAddress] = useState(vendorProfile?.address || '');
  const [businessEmail, setBusinessEmail] = useState(vendorProfile?.businessEmail || '');
  const [businessPhone, setBusinessPhone] = useState(vendorProfile?.businessPhone || '');
  const [city, setCity] = useState(vendorProfile?.city || '');
  const [stateName, setStateName] = useState(vendorProfile?.state || '');
  const [country, setCountry] = useState(vendorProfile?.country || 'Nigeria');
  const [rcNumber, setRcNumber] = useState(vendorProfile?.rcNumber || '');
  const [bio, setBio] = useState(vendorProfile?.bio || '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!vendorProfile) return;
    setBusinessName(vendorProfile.businessName || '');
    setAddress(vendorProfile.address || '');
    setBusinessEmail(vendorProfile.businessEmail || '');
    setBusinessPhone(vendorProfile.businessPhone || '');
    setCity(vendorProfile.city || '');
    setStateName(vendorProfile.state || '');
    setCountry(vendorProfile.country || 'Nigeria');
    setRcNumber(vendorProfile.rcNumber || '');
    setBio(vendorProfile.bio || '');
  }, [vendorProfile?.id, vendorProfile?.businessName, vendorProfile?.address]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setError('');
    try {
      const payload: Record<string, unknown> = {
        businessEmail: businessEmail.trim(),
        businessPhone: businessPhone.trim(),
        city: city.trim(),
        state: stateName.trim(),
        country: country.trim() || 'Nigeria',
        rcNumber: rcNumber.trim(),
        bio: bio.trim(),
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
      setMsg('Business settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save business settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalShell title="Business Settings">
      <div className="max-w-3xl space-y-5">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Vendor Profile</span>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">Business Settings</h1>
        </div>

        {vendorProfile?.companyLocked && (
          <div className="p-4 rounded-lg bg-[#EEF2FA] border border-[#1B3688]/25 text-xs text-[#0B1B48] flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#1B3688] shrink-0 mt-0.5" />
            <div>
              <strong>Company name and business address are locked</strong> because your account is Verified. To request an update, contact the TREMP team via{' '}
              <Link to="/vendor/support" className="font-bold text-[#1B3688] hover:underline">Help &amp; Support</Link>.
            </div>
          </div>
        )}

        {error && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{error}</div>}
        {msg && <div className="p-3 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-xs font-bold text-[#15803D]">{msg}</div>}

        <form onSubmit={handleSave} className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold mb-1">Company / Display Name</label>
              <input
                type="text"
                disabled={Boolean(vendorProfile?.companyLocked)}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm disabled:opacity-60"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold mb-1">Full Business Address</label>
              <input
                type="text"
                disabled={Boolean(vendorProfile?.companyLocked)}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House/Suite/Shop No. and street name"
                className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Business Email</label>
              <input type="email" value={businessEmail} onChange={(e) => setBusinessEmail(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Business Phone / WhatsApp</label>
              <input type="tel" value={businessPhone} onChange={(e) => setBusinessPhone(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm" />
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
              <label className="block text-xs font-bold mb-1">RC Number (Optional)</label>
              <input type="text" value={rcNumber} onChange={(e) => setRcNumber(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold mb-1">About / Description</label>
              <textarea rows={4} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm" />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>
      </div>
    </PortalShell>
  );
}

/* ---------- 5. IN-APP HELP & SUPPORT ---------- */
export function VendorSupportPage() {
  const { user, apiFetch } = useApp();
  const [enquiries, setEnquiries] = useState<SupportEnquiry[]>([]);
  const [category, setCategory] = useState<SupportEnquiry['category']>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadTickets = async () => {
    try {
      const res = await apiFetch<{ enquiries: SupportEnquiry[] }>('/api/support/my-enquiries');
      setEnquiries(res.enquiries || []);
    } catch {
      setEnquiries([]);
    }
  };

  useEffect(() => {
    loadTickets();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setNotice('');
    setError('');
    try {
      await apiFetch('/api/support/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          fullName: user ? `${user.firstName} ${user.lastName}`.trim() : 'TREMP Vendor',
          email: user?.email || '',
          phone: user?.phone || '',
          category,
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      setSubject('');
      setMessage('');
      setNotice('Your support enquiry has been submitted to the TREMP team.');
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit support enquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PortalShell title="Help & Support">
      <div className="max-w-3xl space-y-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">In-App Support Desk</span>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">Help &amp; Support</h1>
          <p className="text-xs sm:text-sm text-[#5A6782] mt-1">
            Request a Bank Reference Letter wording template, ask about verification, report an issue, or request updates to locked company details.
          </p>
        </div>

        {error && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{error}</div>}
        {notice && <div className="p-3 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-xs font-bold text-[#15803D]">{notice}</div>}

        <form onSubmit={handleSubmit} className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-4">
          <div className="flex items-center gap-2 font-display font-bold text-sm text-[#0B1B48]">
            <LifeBuoy className="w-4 h-4 text-[#1B3688]" />
            <span>Submit a Support Enquiry</span>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportEnquiry['category'])}
              className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
            >
              <option value="general">General Enquiry</option>
              <option value="verification">Verified Agent Program &amp; KYC</option>
              <option value="bank_reference">Bank Reference Letter Request</option>
              <option value="company_update">Update Locked Company Name / Address</option>
              <option value="billing">Subscription &amp; Listing Boosts</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Subject *</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of your request"
              className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Message *</label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share details so the TREMP team can assist quickly..."
              className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold disabled:opacity-60"
          >
            {submitting ? 'Sending...' : 'Submit Enquiry'}
          </button>
        </form>

        <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-[#0B1B48]">Your Submitted Enquiries ({enquiries.length})</h2>
          {enquiries.length === 0 ? (
            <p className="text-xs text-[#5A6782]">You have not submitted any support enquiries yet.</p>
          ) : (
            <div className="divide-y divide-[#DCE3F0]">
              {enquiries.map((t) => (
                <div key={t.id} className="py-3 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#0B1B48]">{t.subject}</span>
                    <span className="px-2 py-0.5 rounded bg-[#EEF2FA] text-[#1B3688] text-[10px] font-bold uppercase">{t.status}</span>
                  </div>
                  <div className="text-[11px] text-[#5A6782] uppercase">{t.category.replace('_', ' ')} · {new Date(t.createdAt).toLocaleDateString()}</div>
                  <p className="text-[#334155]">{t.message}</p>
                  {t.adminNote && (
                    <div className="mt-1 p-2.5 rounded bg-[#F4F6FA] border border-[#DCE3F0] text-[#0B1B48]">
                      <strong>TREMP Team Response:</strong> {t.adminNote}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}
