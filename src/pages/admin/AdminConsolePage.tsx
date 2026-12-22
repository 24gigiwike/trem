import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  LifeBuoy,
  Lock,
  LogOut,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  AuditLogEntry,
  LegalDocStatus,
  PaymentOrder,
  PaymentOrderStatus,
  PlanCode,
  PropertyLegalDocument,
  PropertyListing,
  SupportEnquiry,
  UserAccount,
  WebsiteProvisionStatus,
} from '../../shared/types';
import { formatCurrencyNgn, PLAN_ORDER, SUBSCRIPTION_PLANS } from '../../shared/commercial';
import { getIdentityStatusLabel, getVerificationMeta } from '../../shared/verification';
import { getLegalDocStatusMeta } from '../../shared/legalDocs';
import { TremLogo } from '../../components/TremLogo';
import { PriceDisplay } from '../../components/PriceDisplay';

interface AdminListingRow extends PropertyListing {
  legalDocuments?: PropertyLegalDocument[];
}

interface AdminVendorRow {
  id: string;
  businessName: string;
  representativeName: string;
  entityType: string;
  email: string;
  phone: string;
  address?: string;
  country?: string;
  rcNumber: string;
  scumlNumber: string;
  verificationStatus: string;
  verificationNotes?: string;
  verificationReference?: string;
  identityStatus?: string;
  identityNotes?: string;
  companyLocked?: boolean;
  addressDocType?: string;
  websiteStatus?: WebsiteProvisionStatus;
  websiteUrl?: string;
  documents: Array<{ id: string; docType?: string; docLabel: string; fileName: string; fileUrl?: string; status: string }>;
}

export function AdminConsolePage() {
  const { adminUser, isDemoMode, apiFetch, setAdminSession, logoutAdmin } = useApp();
  const navigate = useNavigate();
  const [confirmReset, setConfirmReset] = useState(false);

  const [adminStatus, setAdminStatus] = useState<{ envConfigured: boolean; claimed: boolean } | null>(null);
  const [adminEmail, setAdminEmail] = useState('admin@tremp.africa');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<'overview' | 'vendors' | 'listings' | 'users' | 'commercial' | 'support' | 'audit'>('overview');
  const [metrics, setMetrics] = useState({
    usersCount: 0,
    vendorsPending: 0,
    listingsPending: 0,
    listingsPublished: 0,
    revenueNgn: 0,
    enquiriesCount: 0,
    openSupportCount: 0,
  });
  const [vendors, setVendors] = useState<AdminVendorRow[]>([]);
  const [listings, setListings] = useState<AdminListingRow[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [orders, setOrders] = useState<Array<PaymentOrder & { business_name?: string }>>([]);
  const [supportTickets, setSupportTickets] = useState<SupportEnquiry[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);

  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [legalDocNotes, setLegalDocNotes] = useState<Record<string, string>>({});
  const [previewLegalDoc, setPreviewLegalDoc] = useState<{ title: string; fileName: string; mimeType: string; url: string } | null>(null);
  const [websiteStatuses, setWebsiteStatuses] = useState<Record<string, WebsiteProvisionStatus>>({});
  const [websiteUrls, setWebsiteUrls] = useState<Record<string, string>>({});
  const [overrideNames, setOverrideNames] = useState<Record<string, string>>({});
  const [overrideAddresses, setOverrideAddresses] = useState<Record<string, string>>({});
  const [planChoices, setPlanChoices] = useState<Record<string, PlanCode>>({});
  const [supportNotes, setSupportNotes] = useState<Record<string, string>>({});
  const [actionMsg, setActionMsg] = useState('');
  const [actionErr, setActionErr] = useState('');

  const isAdmin = adminUser?.role === 'admin';

  useEffect(() => {
    apiFetch<{ envConfigured: boolean; claimed: boolean }>('/api/auth/admin-status')
      .then(setAdminStatus)
      .catch(() => {});
  }, [apiFetch]);

  const loadAdminData = () => {
    if (!isAdmin) return;
    Promise.all([
      apiFetch<{ metrics: typeof metrics }>('/api/admin/overview'),
      apiFetch<{ vendors: AdminVendorRow[] }>('/api/admin/vendors'),
      apiFetch<{ listings: AdminListingRow[] }>('/api/admin/listings'),
      apiFetch<{ users: UserAccount[] }>('/api/admin/users'),
      apiFetch<{ orders: Array<PaymentOrder & { business_name?: string }> }>('/api/admin/commercial'),
      apiFetch<{ enquiries: SupportEnquiry[] }>('/api/admin/support'),
      apiFetch<{ logs: AuditLogEntry[] }>('/api/admin/audit-logs'),
    ])
      .then(([m, v, l, u, c, s, a]) => {
        setMetrics(m.metrics);
        setVendors(v.vendors || []);
        setListings(l.listings || []);
        setUsers(u.users || []);
        setOrders(c.orders || []);
        setSupportTickets(s.enquiries || []);
        setLogs(a.logs || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadAdminData();
  }, [isAdmin]);

  const handleAdminAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await apiFetch<{ token: string; user: UserAccount }>('/api/auth/admin-access', {
        method: 'POST',
        body: JSON.stringify({ email: adminEmail, passcode }),
      });
      setAdminSession(res.token, res.user);
      setPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const runAction = async (fn: () => Promise<void>, successText: string) => {
    setActionErr('');
    setActionMsg('');
    try {
      await fn();
      setActionMsg(successText);
      loadAdminData();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleIdentityDecision = (vendorId: string, decision: 'approved' | 'rejected') =>
    runAction(async () => {
      await apiFetch(`/api/admin/vendors/${vendorId}/identity`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: reviewNotes[vendorId]?.trim() || (decision === 'approved' ? 'Identity verified.' : 'Clearer ID scan required.'),
        }),
      });
    }, `Identity verification marked ${decision}.`);

  const handleVerifyVendor = (
    vendor: AdminVendorRow,
    decision: 'under_review' | 'additional_info_required' | 'approved' | 'rejected'
  ) =>
    runAction(async () => {
      await apiFetch(`/api/admin/vendors/${vendor.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes:
            reviewNotes[vendor.id]?.trim() ||
            (decision === 'approved'
              ? 'Approved by TREMP Verification Team.'
              : decision === 'additional_info_required'
              ? 'Please upload clearer color scans matching your profile details.'
              : decision === 'under_review'
              ? 'Application is under manual review.'
              : 'Verification application rejected.'),
          websiteStatus: websiteStatuses[vendor.id] || vendor.websiteStatus || (decision === 'approved' ? 'pending_provisioning' : 'not_requested'),
          websiteUrl: websiteUrls[vendor.id] ?? vendor.websiteUrl ?? '',
          overrideBusinessName: overrideNames[vendor.id]?.trim() || undefined,
          overrideAddress: overrideAddresses[vendor.id]?.trim() || undefined,
        }),
      });
    }, `Vendor verification updated to "${getVerificationMeta(decision).label}".`);

  const handleSaveVendorOverride = (vendor: AdminVendorRow) =>
    runAction(async () => {
      await apiFetch(`/api/admin/vendors/${vendor.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          decision: vendor.verificationStatus === 'verified' ? 'approved' : vendor.verificationStatus,
          notes: reviewNotes[vendor.id]?.trim() || vendor.verificationNotes || '',
          websiteStatus: websiteStatuses[vendor.id] || vendor.websiteStatus || 'not_requested',
          websiteUrl: websiteUrls[vendor.id] ?? vendor.websiteUrl ?? '',
          overrideBusinessName: overrideNames[vendor.id]?.trim() || undefined,
          overrideAddress: overrideAddresses[vendor.id]?.trim() || undefined,
        }),
      });
    }, 'Vendor profile override and website status saved.');

  const handleAssignPlan = (vendorId: string) => {
    const planCode = planChoices[vendorId] || 'basic';
    return runAction(async () => {
      await apiFetch(`/api/admin/vendors/${vendorId}/subscription`, {
        method: 'POST',
        body: JSON.stringify({ planCode }),
      });
    }, `Assigned ${SUBSCRIPTION_PLANS[planCode].name} to vendor.`);
  };

  const handleModerateListing = (propertyId: string, status: 'published' | 'rejected' | 'suspended') =>
    runAction(async () => {
      await apiFetch(`/api/admin/listings/${propertyId}/moderate`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
    }, `Listing updated to ${status}.`);

  const handleReviewLegalDocs = (propertyId: string, status: LegalDocStatus) =>
    runAction(async () => {
      await apiFetch(`/api/admin/listings/${propertyId}/legal-docs/review`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          note: legalDocNotes[propertyId]?.trim() || '',
        }),
      });
    }, `Property legal documentation marked "${getLegalDocStatusMeta(status).label}".`);

  const handleToggleBoost = (propertyId: string, active: boolean) =>
    runAction(async () => {
      await apiFetch(`/api/admin/properties/${propertyId}/boost`, {
        method: 'POST',
        body: JSON.stringify({ active }),
      });
    }, active ? 'Listing boost enabled.' : 'Listing boost removed.');

  const handleUpdateOrderStatus = (orderId: string, status: PaymentOrderStatus) =>
    runAction(async () => {
      await apiFetch(`/api/admin/payments/${orderId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
    }, `Payment order marked ${status}.`);

  const handleUpdateSupport = (id: string, status: SupportEnquiry['status']) =>
    runAction(async () => {
      await apiFetch(`/api/admin/support/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminNote: supportNotes[id]?.trim() || '' }),
      });
    }, `Support enquiry marked ${status}.`);

  const handleUserStatus = (userId: string, status: 'active' | 'suspended') =>
    runAction(async () => {
      await apiFetch(`/api/admin/users/${userId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
    }, `User account marked ${status}.`);

  const handleResetDemoData = async () => {
    setActionErr('');
    setActionMsg('');
    try {
      await apiFetch('/api/admin/demo/reset', {
        method: 'POST',
        body: JSON.stringify({ confirm: 'RESET_DEMO_DATA' }),
      });
      setConfirmReset(false);
      await logoutAdmin();
      navigate('/');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to reset demo data.');
    }
  };

  if (!isAdmin) {
    const firstRunClaim = adminStatus && !adminStatus.envConfigured && !adminStatus.claimed;
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex flex-col justify-center items-center px-4">
        <div className="w-full max-w-md bg-white rounded-lg border border-[#DCE3F0] p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <TremLogo subtitle="Admin Governance" />
            <Link to="/" className="text-xs font-bold text-[#1B3688] hover:underline">Marketplace</Link>
          </div>
          <div>
            <h1 className="font-display font-extrabold text-xl text-[#0B1B48]">
              {firstRunClaim ? 'Claim Platform Administrator Console' : 'Platform Administrator Sign-In'}
            </h1>
            <p className="text-xs text-[#5A6782] mt-1">
              {firstRunClaim
                ? 'First-run setup: choose an administrator passcode (minimum 8 characters) to lock and claim admin governance.'
                : 'Enter the server-configured or claimed administrator passcode.'}
            </p>
          </div>
          <form onSubmit={handleAdminAccess} className="space-y-4">
            <div>
              <label className="block text-xs font-bold mb-1">Administrator Email</label>
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">
                {firstRunClaim ? 'Create Admin Passcode (min 8 chars)' : 'Administrator Passcode'}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-sm"
              />
            </div>
            {authError && <p className="text-xs font-bold text-red-600">{authError}</p>}
            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold"
            >
              {authLoading ? 'Authenticating...' : firstRunClaim ? 'Claim & Open Admin Console' : 'Access Admin Console'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#0B1B48]">
      <header className="bg-[#071336] text-white h-16 px-4 sm:px-8 flex items-center justify-between">
        <Link to="/">
          <TremLogo dark subtitle="Admin Governance" />
        </Link>
        <div className="flex items-center gap-3">
          <Link to="/" className="text-xs font-semibold text-slate-300 hover:text-white">Public Site</Link>
          <button
            type="button"
            onClick={async () => {
              await logoutAdmin();
              navigate('/');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs font-bold"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1320px] mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'overview', label: 'Overview', icon: ClipboardList },
            { key: 'vendors', label: `Verification (${metrics.vendorsPending} Pending)`, icon: ShieldCheck },
            { key: 'listings', label: `Listings (${metrics.listingsPending} Pending)`, icon: Building2 },
            { key: 'users', label: `Users (${metrics.usersCount})`, icon: Users },
            { key: 'commercial', label: 'Payments & Orders', icon: CreditCard },
            { key: 'support', label: `Support (${metrics.openSupportCount} Open)`, icon: LifeBuoy },
            { key: 'audit', label: 'Audit Logs', icon: ClipboardList },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key as typeof tab)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-bold border ${
                  tab === t.key ? 'bg-[#0B1B48] text-white border-[#0B1B48]' : 'bg-white text-[#334155] border-[#DCE3F0]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {actionErr && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{actionErr}</div>}
        {actionMsg && <div className="p-3 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-xs font-bold text-[#15803D]">{actionMsg}</div>}

        {tab === 'overview' && (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { label: 'Total Registered Users', val: metrics.usersCount },
              { label: 'Pending / Review Verifications', val: metrics.vendorsPending },
              { label: 'Pending Listing Moderations', val: metrics.listingsPending },
              { label: 'Published Active Listings', val: metrics.listingsPublished },
              { label: 'Total Buyer Enquiries', val: metrics.enquiriesCount },
              { label: 'Open Support Tickets', val: metrics.openSupportCount },
            ].map((m) => (
              <div key={m.label} className="bg-white rounded-lg border border-[#DCE3F0] p-5">
                <div className="text-xs font-bold text-[#5A6782]">{m.label}</div>
                <div className="font-display font-extrabold text-3xl text-[#0B1B48] mt-1 tabular-nums">{m.val}</div>
              </div>
            ))}
            <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 lg:col-span-3">
              <div className="text-xs font-bold text-[#5A6782]">Verified Successful Revenue</div>
              <PriceDisplay
                amountNgn={metrics.revenueNgn}
                className="font-display font-extrabold text-3xl text-[#0B1B48] mt-1"
                usdClassName="text-xs font-medium text-[#5A6782] mt-1 tabular-nums"
              />
            </div>
            {isDemoMode && (
              <div className="bg-[#FEF9C3]/60 rounded-lg border border-[#E8C547] p-5 lg:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-[#0B1B48]">
                  <strong>Local Demo Data Controls (Admin Only):</strong> Permanently clears all locally stored demo accounts, properties, orders, and verification records. Requires explicit confirmation and never runs automatically.
                </div>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="px-4 py-2 rounded-md bg-white border border-red-300 text-red-700 text-xs font-bold whitespace-nowrap hover:bg-red-50"
                  >
                    Reset Demo Data
                  </button>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-3 py-2 rounded-md bg-white border border-[#DCE3F0] text-xs font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleResetDemoData}
                      className="px-4 py-2 rounded-md bg-red-600 text-white text-xs font-bold whitespace-nowrap"
                    >
                      Confirm Full Reset
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'vendors' && (
          <div className="bg-white rounded-lg border border-[#DCE3F0] divide-y divide-[#DCE3F0]">
            {vendors.map((v) => {
              const meta = getVerificationMeta(v.verificationStatus);
              return (
                <div key={v.id} className="p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display font-bold text-base">{v.businessName}</span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${meta.badgeClass}`}>{meta.label}</span>
                        <span className="px-2 py-0.5 rounded bg-[#F4F6FA] border border-[#DCE3F0] text-[10px] font-bold text-[#334155]">
                          ID: {getIdentityStatusLabel(v.identityStatus)}
                        </span>
                        {v.companyLocked && (
                          <span className="px-2 py-0.5 rounded bg-[#FEF9C3] text-[#0B1B48] text-[10px] font-bold uppercase">Locked</span>
                        )}
                      </div>
                      <div className="text-xs text-[#5A6782]">
                        {v.representativeName} ({v.entityType}) · {v.email} · {v.phone}
                      </div>
                      <div className="text-xs text-[#334155]">
                        Address: {v.address || '—'} · Country: {v.country || 'Nigeria'} · RC: <span className="font-mono">{v.rcNumber || 'N/A'}</span>
                      </div>
                      {v.addressDocType && (
                        <div className="text-[11px] font-semibold text-[#1B3688]">
                          Selected Address Proof Type: {v.addressDocType.replace('_', ' ')}
                        </div>
                      )}
                      {v.verificationNotes && (
                        <div className="text-xs text-[#334155]">Notes: {v.verificationNotes}</div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleIdentityDecision(v.id, 'approved')}
                        className="px-2.5 py-1.5 rounded-md bg-[#EEF2FA] border border-[#DCE3F0] text-[#15803D] text-[11px] font-bold"
                      >
                        Approve ID
                      </button>
                      <button
                        type="button"
                        onClick={() => handleIdentityDecision(v.id, 'rejected')}
                        className="px-2.5 py-1.5 rounded-md bg-white border border-[#DCE3F0] text-red-600 text-[11px] font-bold"
                      >
                        Reject ID
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyVendor(v, 'under_review')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#EEF2FA] text-[#1B3688] text-[11px] font-bold"
                      >
                        <Clock className="w-3.5 h-3.5" /> Under Review
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyVendor(v, 'additional_info_required')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#FEF9C3] text-[#0B1B48] text-[11px] font-bold"
                      >
                        <HelpCircle className="w-3.5 h-3.5" /> Request Info
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyVendor(v, 'approved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#16A34A] text-white text-[11px] font-bold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve Verified Agent
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyVendor(v, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-red-600 text-white text-[11px] font-bold"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </div>
                  </div>

                  {/* Private Uploaded Docs */}
                  {v.documents && v.documents.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[#DCE3F0]">
                      {v.documents.map((doc) => (
                        <a
                          key={doc.id}
                          href={doc.fileUrl || `/api/vendor/kyc/documents/${doc.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] hover:bg-[#EEF2FA] text-[11px] font-bold text-[#1B3688]"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{doc.docLabel}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Reviewer Notes, Website Provisioning, Locked Name/Address Override, Plan Assignment */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-[#DCE3F0] text-xs">
                    <input
                      type="text"
                      value={reviewNotes[v.id] ?? ''}
                      onChange={(e) => setReviewNotes((p) => ({ ...p, [v.id]: e.target.value }))}
                      placeholder="Reviewer note / feedback"
                      className="md:col-span-4 px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]"
                    />
                    <select
                      value={websiteStatuses[v.id] || v.websiteStatus || 'not_requested'}
                      onChange={(e) => setWebsiteStatuses((p) => ({ ...p, [v.id]: e.target.value as WebsiteProvisionStatus }))}
                      className="md:col-span-2 px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]"
                    >
                      <option value="not_requested">Site: Not Requested</option>
                      <option value="pending_provisioning">Site: Pending</option>
                      <option value="provisioned">Site: Provisioned</option>
                    </select>
                    <input
                      type="url"
                      value={websiteUrls[v.id] ?? v.websiteUrl ?? ''}
                      onChange={(e) => setWebsiteUrls((p) => ({ ...p, [v.id]: e.target.value }))}
                      placeholder="Provisioned website URL (optional)"
                      className="md:col-span-4 px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveVendorOverride(v)}
                      className="md:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-md bg-[#0B1B48] text-white font-bold"
                    >
                      <Globe className="w-3.5 h-3.5" /> Save Site / Note
                    </button>

                    <input
                      type="text"
                      value={overrideNames[v.id] ?? ''}
                      onChange={(e) => setOverrideNames((p) => ({ ...p, [v.id]: e.target.value }))}
                      placeholder="Admin override: company name"
                      className="md:col-span-4 px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]"
                    />
                    <input
                      type="text"
                      value={overrideAddresses[v.id] ?? ''}
                      onChange={(e) => setOverrideAddresses((p) => ({ ...p, [v.id]: e.target.value }))}
                      placeholder="Admin override: business address"
                      className="md:col-span-4 px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]"
                    />
                    <select
                      value={planChoices[v.id] || 'basic'}
                      onChange={(e) => setPlanChoices((p) => ({ ...p, [v.id]: e.target.value as PlanCode }))}
                      className="md:col-span-2 px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]"
                    >
                      {PLAN_ORDER.map((pc) => (
                        <option key={pc} value={pc}>{SUBSCRIPTION_PLANS[pc].shortName}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleAssignPlan(v.id)}
                      className="md:col-span-2 px-3 py-2 rounded-md bg-[#EEF2FA] border border-[#DCE3F0] text-[#0B1B48] font-bold"
                    >
                      Assign Plan
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'listings' && (
          <div className="bg-white rounded-lg border border-[#DCE3F0] divide-y divide-[#DCE3F0]">
            {listings.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5A6782]">No property listings submitted yet.</div>
            ) : (
              listings.map((p) => {
                const legalMeta = getLegalDocStatusMeta(p.legalDocStatus);
                const docs = p.legalDocuments || [];
                return (
                  <div key={p.id} className="p-5 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-[#1B3688]">{p.refCode}</span>
                          <span className="px-2 py-0.5 rounded bg-[#EEF2FA] font-bold uppercase text-[10px]">{p.status}</span>
                          <span className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${legalMeta.badgeClass}`}>
                            Title Docs: {legalMeta.label}
                          </span>
                          {p.isPromoted && <span className="px-2 py-0.5 rounded bg-[#E8C547] text-[#0B1B48] font-bold uppercase text-[10px]">Boosted</span>}
                          <span className="text-[#5A6782]">by {p.vendorName}</span>
                        </div>
                        <div className="font-display font-bold text-base mt-1">{p.title}</div>
                        <div className="text-xs text-[#5A6782] flex flex-wrap items-center gap-1.5 mt-0.5">
                          <PriceDisplay amountNgn={p.priceNgn} inlineUsd className="font-semibold text-[#0B1B48]" usdClassName="text-[#5A6782]" />
                          <span>· {[p.buildingNumber, p.city, p.state, p.country].filter(Boolean).join(', ')}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button type="button" onClick={() => handleToggleBoost(p.id, !p.isPromoted)} className="inline-flex items-center gap-1 px-3 py-2 rounded-md bg-[#FEF9C3] text-[#0B1B48] text-xs font-bold">
                          <Sparkles className="w-3.5 h-3.5" /> {p.isPromoted ? 'Remove Boost' : 'Boost'}
                        </button>
                        <button type="button" onClick={() => handleModerateListing(p.id, 'published')} className="px-3.5 py-2 rounded-md bg-[#16A34A] text-white text-xs font-bold">
                          Approve Listing
                        </button>
                        <button type="button" onClick={() => handleModerateListing(p.id, 'rejected')} className="px-3.5 py-2 rounded-md bg-amber-500 text-white text-xs font-bold">
                          Reject
                        </button>
                        <button type="button" onClick={() => handleModerateListing(p.id, 'suspended')} className="px-3.5 py-2 rounded-md bg-red-600 text-white text-xs font-bold">
                          Suspend
                        </button>
                      </div>
                    </div>

                    {/* Separate Property Legal Documentation Review Panel */}
                    <div className="p-3.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-[#0B1B48]">
                          <Lock className="w-3.5 h-3.5 text-[#1B3688]" />
                          <span>Private Property Legal Documentation ({docs.length} file{docs.length === 1 ? '' : 's'})</span>
                        </div>
                        <span className="text-[11px] text-[#5A6782]">
                          Independent from Verified Agent company verification
                        </span>
                      </div>

                      {docs.length === 0 ? (
                        <div className="text-[11px] text-[#5A6782]">No legal title documents uploaded for this property.</div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {docs.map((doc) => (
                            <button
                              key={doc.id}
                              type="button"
                              onClick={() =>
                                setPreviewLegalDoc({
                                  title: doc.docLabel,
                                  fileName: doc.fileName,
                                  mimeType: doc.mimeType,
                                  url: doc.fileUrl || `/api/vendor/properties/${p.id}/legal-docs/${doc.id}/file`,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-[#DCE3F0] hover:bg-[#EEF2FA] text-[11px] font-bold text-[#1B3688]"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{doc.docLabel}</span>
                              <span className="text-[10px] font-normal text-[#5A6782]">({doc.fileName})</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          ))}
                        </div>
                      )}

                      {p.legalDocNote && (
                        <div className="text-[11px] text-[#334155]">
                          <strong>Current Reviewer Note:</strong> {p.legalDocNote}
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={legalDocNotes[p.id] ?? ''}
                          onChange={(e) => setLegalDocNotes((prev) => ({ ...prev, [p.id]: e.target.value }))}
                          placeholder="Legal document reviewer note (optional)"
                          className="flex-1 px-3 py-1.5 rounded-md bg-white border border-[#DCE3F0] text-xs"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleReviewLegalDocs(p.id, 'awaiting_review')}
                            className="px-2.5 py-1.5 rounded-md bg-[#FEF9C3] text-[#854D0E] text-[11px] font-bold"
                          >
                            Awaiting Review
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewLegalDocs(p.id, 'under_review')}
                            className="px-2.5 py-1.5 rounded-md bg-[#EEF2FA] text-[#1B3688] text-[11px] font-bold"
                          >
                            Under Review
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewLegalDocs(p.id, 'additional_documents_required')}
                            className="px-2.5 py-1.5 rounded-md bg-amber-100 text-amber-800 text-[11px] font-bold"
                          >
                            Request More Docs
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewLegalDocs(p.id, 'approved')}
                            className="px-2.5 py-1.5 rounded-md bg-[#16A34A] text-white text-[11px] font-bold"
                          >
                            Approve Docs
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewLegalDocs(p.id, 'rejected')}
                            className="px-2.5 py-1.5 rounded-md bg-red-600 text-white text-[11px] font-bold"
                          >
                            Reject Docs
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'users' && (
          <div className="bg-white rounded-lg border border-[#DCE3F0] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4F6FA] border-b border-[#DCE3F0] text-[#5A6782] uppercase">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3F0]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-bold">{u.firstName} {u.lastName}</td>
                    <td className="py-3 px-4">{u.email}</td>
                    <td className="py-3 px-4 uppercase font-bold text-[#1B3688]">{u.role}</td>
                    <td className="py-3 px-4 uppercase font-bold">{u.status}</td>
                    <td className="py-3 px-4 text-right">
                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => handleUserStatus(u.id, u.status === 'active' ? 'suspended' : 'active')}
                          className="px-3 py-1 rounded bg-[#EEF2FA] text-[#0B1B48] font-bold"
                        >
                          {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'commercial' && (
          <div className="bg-white rounded-lg border border-[#DCE3F0] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4F6FA] border-b border-[#DCE3F0] text-[#5A6782] uppercase">
                <tr>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Vendor</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3F0]">
                {orders.map((o) => {
                  const total = Number((o as unknown as { total_ngn: number }).total_ngn ?? o.totalNgn);
                  return (
                    <tr key={o.id}>
                      <td className="py-3 px-4 font-mono font-bold">{o.reference}</td>
                      <td className="py-3 px-4">{o.business_name}</td>
                      <td className="py-3 px-4 uppercase">{(o as unknown as { order_type: string }).order_type || o.orderType}</td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums">{formatCurrencyNgn(total)}</td>
                      <td className="py-3 px-4">
                        <select
                          value={o.status}
                          onChange={(e) => handleUpdateOrderStatus(o.id, e.target.value as PaymentOrderStatus)}
                          className="px-2 py-1 rounded bg-[#F4F6FA] border border-[#DCE3F0] text-xs font-bold uppercase"
                        >
                          <option value="pending">pending</option>
                          <option value="successful">successful</option>
                          <option value="failed">failed</option>
                          <option value="cancelled">cancelled</option>
                          <option value="refunded">refunded</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'support' && (
          <div className="bg-white rounded-lg border border-[#DCE3F0] divide-y divide-[#DCE3F0]">
            {supportTickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5A6782]">No support enquiries submitted yet.</div>
            ) : (
              supportTickets.map((t) => (
                <div key={t.id} className="p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-display font-bold text-sm text-[#0B1B48]">{t.subject}</span>
                      <span className="ml-2 px-2 py-0.5 rounded bg-[#EEF2FA] text-[#1B3688] text-[10px] font-bold uppercase">{t.category.replace('_', ' ')}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-[#F4F6FA] font-bold uppercase text-[10px]">{t.status}</span>
                  </div>
                  <div className="text-[#5A6782]">{t.fullName} ({t.email}) · {new Date(t.createdAt).toLocaleString()}</div>
                  <p className="text-[#334155]">{t.message}</p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={supportNotes[t.id] ?? t.adminNote ?? ''}
                      onChange={(e) => setSupportNotes((p) => ({ ...p, [t.id]: e.target.value }))}
                      placeholder="Reply / admin note..."
                      className="flex-1 px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]"
                    />
                    <button type="button" onClick={() => handleUpdateSupport(t.id, 'in_progress')} className="px-3 py-2 rounded-md bg-[#EEF2FA] font-bold">
                      In Progress
                    </button>
                    <button type="button" onClick={() => handleUpdateSupport(t.id, 'resolved')} className="px-3 py-2 rounded-md bg-[#16A34A] text-white font-bold">
                      Resolve
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'audit' && (
          <div className="bg-white rounded-lg border border-[#DCE3F0] divide-y divide-[#DCE3F0]">
            {logs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5A6782]">No administrative actions logged yet.</div>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="p-4 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#0B1B48]">{l.action}</span>
                    <span className="text-[#5A6782] ml-2">
                      {l.targetType} ({l.targetId}) {l.details && `· ${l.details}`}
                    </span>
                  </div>
                  <span className="text-[#5A6782] tabular-nums">{new Date(l.createdAt).toLocaleString()}</span>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {previewLegalDoc && (
        <div
          className="fixed inset-0 z-50 bg-[#071336]/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewLegalDoc.title}`}
        >
          <div className="bg-white rounded-lg border border-[#DCE3F0] w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE3F0] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase text-[#1B3688]">{previewLegalDoc.title} · Admin Private Review</div>
                <div className="text-sm font-bold text-[#0B1B48] truncate">{previewLegalDoc.fileName}</div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewLegalDoc(null)}
                className="p-1.5 rounded-md hover:bg-[#F4F6FA] text-[#5A6782]"
                aria-label="Close document preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#F4F6FA] p-4 flex items-center justify-center min-h-[320px]">
              {previewLegalDoc.mimeType === 'application/pdf' || previewLegalDoc.url.startsWith('data:application/pdf') ? (
                <iframe
                  src={previewLegalDoc.url}
                  title={previewLegalDoc.fileName}
                  className="w-full h-[65vh] rounded border border-[#DCE3F0] bg-white"
                />
              ) : (
                <img
                  src={previewLegalDoc.url}
                  alt={previewLegalDoc.fileName}
                  className="max-w-full max-h-[65vh] object-contain rounded border border-[#DCE3F0] bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
