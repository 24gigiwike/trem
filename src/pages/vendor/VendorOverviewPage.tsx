import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Eye, Megaphone, MessageSquare, PlusCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { EnquiryRecord, PropertyListing, SubscriptionRecord, VendorProfile } from '../../shared/types';
import {
  formatCurrencyNgn,
  getBoostPackagesForPlan,
  SUBSCRIPTION_PLANS,
} from '../../shared/commercial';
import { getVerificationMeta, isVerifiedStatus } from '../../shared/verification';
import { PortalShell } from '../../components/PortalShell';
import { SafeImage } from '../../components/SafeImage';
import { PriceDisplay } from '../../components/PriceDisplay';

interface VendorOverviewData {
  vendor: VendorProfile;
  subscription: SubscriptionRecord | null;
  allowances?: {
    planCode: string | null;
    maxListings: number | null;
    usedListings: number;
    maxBoostedListings: number;
    usedBoostedListings: number;
  };
  stats: {
    totalInventory: number;
    publishedCount: number;
    pendingCount: number;
    draftCount: number;
    totalPortfolioNgn: number;
    totalViews: number;
    totalLeads: number;
    promotedCount: number;
  };
  attentionProperties: PropertyListing[];
  topProperties: PropertyListing[];
  recentLeads: EnquiryRecord[];
}

export function VendorOverviewPage() {
  const { vendorProfile, user, canApplyCompanyVerification, apiFetch } = useApp();
  const [data, setData] = useState<VendorOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = async () => {
    if (!vendorProfile) return;
    setError('');
    try {
      const res = await apiFetch<VendorOverviewData>('/api/vendor/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [vendorProfile?.id]);

  const markLeadResponded = async (leadId: string) => {
    if (!vendorProfile) return;
    try {
      await apiFetch(`/api/vendor/enquiries/${leadId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'responded' }),
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update enquiry status.');
    }
  };

  const verStatus = data?.vendor?.verificationStatus || vendorProfile?.verificationStatus || 'not_started';
  const verMeta = getVerificationMeta(verStatus);
  const activePlan = data?.subscription ? SUBSCRIPTION_PLANS[data.subscription.planCode] : null;
  const planBoosts = getBoostPackagesForPlan(data?.subscription?.planCode);

  return (
    <PortalShell title="Overview">
      {error && (
        <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs font-semibold text-red-700">{error}</div>
      )}
      {loading || !data ? (
        <div className="space-y-4">
          <div className="h-36 rounded-lg bg-white border border-[#DCE3F0] animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 rounded-lg bg-white border border-[#DCE3F0] animate-pulse" />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Verification Alert */}
          {!isVerifiedStatus(verStatus) && canApplyCompanyVerification && (
            <div
              className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                verStatus === 'rejected'
                  ? 'bg-red-50 border-red-200'
                  : verStatus === 'under_review' || verStatus === 'submitted'
                  ? 'bg-[#EEF2FA] border-[#1B3688]/25'
                  : 'bg-[#FEF9C3] border-[#E8C547]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-[#0B1B48] shrink-0 mt-0.5" />
                <div>
                  <span className="font-display font-bold text-sm text-[#0B1B48]">
                    Verified Agent Status: {verMeta.label}
                  </span>
                  <p className="text-xs text-[#334155] mt-0.5">
                    {data.vendor?.verificationNotes || verMeta.description}
                  </p>
                </div>
              </div>
              <Link to="/vendor/verification" className="px-4 py-2 rounded-md bg-[#0B1B48] text-white text-xs font-bold whitespace-nowrap">
                {verMeta.actionLabel}
              </Link>
            </div>
          )}

          {/* No active plan prompt */}
          {!data.subscription && (
            <div className="p-4 rounded-lg bg-[#EEF2FA] border border-[#1B3688]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-sm text-[#0B1B48]">Choose a Vendor Package to Start Publishing</h2>
                <p className="text-xs text-[#5A6782] mt-0.5">
                  Activate the Free Founding Vendor Program (up to 3 listings) or select Standard / Premium for higher allowances.
                </p>
              </div>
              <Link to="/vendor/subscription" className="px-4 py-2 rounded-md bg-[#E8C547] text-[#0B1B48] text-xs font-bold whitespace-nowrap">
                Choose Package
              </Link>
            </div>
          )}

          {/* Welcome Hero Banner */}
          <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider mb-2">
                {vendorProfile?.rcNumber && (
                  <span className="px-2.5 py-0.5 rounded bg-[#E8C547]/40 text-[#0B1B48] font-mono">{vendorProfile.rcNumber}</span>
                )}
                <span className="px-2.5 py-0.5 rounded bg-[#0B1B48] text-white">
                  {activePlan ? `${activePlan.shortName.toUpperCase()}${activePlan.isFree ? ' (FREE)' : ' PLAN'}` : 'NO ACTIVE PLAN'}
                </span>
                {isVerifiedStatus(verStatus) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#DCFCE7] text-[#15803D]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Verified Agent
                  </span>
                )}
              </div>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">
                Welcome, {user?.firstName || data.vendor?.businessName || vendorProfile?.businessName}
              </h1>
              <p className="text-xs sm:text-sm text-[#5A6782] mt-1">
                {data.vendor?.businessName || vendorProfile?.businessName ? (
                  <>
                    <strong className="text-[#0B1B48]">{data.vendor?.businessName || vendorProfile?.businessName}</strong>
                    {' · '}
                  </>
                ) : null}
                Manage your listings, buyer enquiries, subscriptions, and listing boosts from one workspace.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <Link
                to="/vendor/promotions"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold"
              >
                <Megaphone className="w-4 h-4" />
                <span>Boost Listings</span>
              </Link>
              <Link
                to="/vendor/properties/new"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-xs font-bold"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Add New Property</span>
              </Link>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-lg border border-[#DCE3F0] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs font-bold text-[#5A6782]">
                <span>TOTAL INVENTORY</span>
                <Building2 className="w-4 h-4 text-[#1B3688]" />
              </div>
              <div className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48] mt-2 tabular-nums">
                {data.stats.totalInventory} Assets
              </div>
              <div className="text-[11px] text-[#5A6782] mt-2 tabular-nums">
                {data.stats.publishedCount} Active · {data.stats.pendingCount} Review · {data.stats.draftCount} Draft
              </div>
            </div>

            <div className="bg-white rounded-lg border border-[#DCE3F0] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs font-bold text-[#5A6782]">
                <span>PUBLISHED PORTFOLIO</span>
                <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
              </div>
              <PriceDisplay
                amountNgn={data.stats.totalPortfolioNgn}
                className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48] mt-2"
                usdClassName="text-[11px] font-medium text-[#5A6782] mt-0.5 tabular-nums"
              />
              <div className="text-[11px] text-[#5A6782] mt-1">Active listed valuation</div>
            </div>

            <div className="bg-white rounded-lg border border-[#DCE3F0] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs font-bold text-[#5A6782]">
                <span>TOTAL VIEWS</span>
                <Eye className="w-4 h-4 text-[#1B3688]" />
              </div>
              <div className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48] mt-2 tabular-nums">
                {data.stats.totalViews.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#16A34A] font-semibold mt-2">Across public marketplace</div>
            </div>

            <div className="bg-white rounded-lg border border-[#DCE3F0] p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs font-bold text-[#5A6782]">
                <span>BUYER ENQUIRIES</span>
                <MessageSquare className="w-4 h-4 text-[#E8C547]" />
              </div>
              <div className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48] mt-2 tabular-nums">
                {data.stats.totalLeads} Enquiries
              </div>
              <div className="text-[11px] text-[#5A6782] mt-2 tabular-nums">{data.stats.promotedCount} Active Boosts</div>
            </div>
          </div>

          {/* Main Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-6">
              {/* Attention Listings */}
              <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-base text-[#0B1B48]">Listings Requiring Attention</h2>
                  <Link to="/vendor/properties" className="text-xs font-bold text-[#1B3688] hover:underline">
                    Manage All →
                  </Link>
                </div>

                {data.attentionProperties.length === 0 ? (
                  <p className="text-xs text-[#5A6782] py-3">All submitted properties are published and active.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {data.attentionProperties.map((prop) => (
                      <div key={prop.id} className="p-3.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] flex items-center gap-3">
                        <SafeImage src={prop.images[0]} alt={prop.title} className="w-14 h-14 rounded-md object-cover shrink-0" />
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#FEF9C3] text-[#0B1B48]">
                            {prop.status.replace('_', ' ')}
                          </span>
                          <div className="font-display font-bold text-xs text-[#0B1B48] truncate mt-1">{prop.title}</div>
                          <Link to={`/vendor/properties/${prop.id}/edit`} className="text-[11px] font-bold text-[#1B3688] hover:underline">
                            Resume / Inspect →
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Inquiries */}
              <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-base text-[#0B1B48]">Recent Enquiries</h2>
                  <Link to="/vendor/enquiries" className="text-xs font-bold text-[#1B3688] hover:underline">
                    View All Enquiries →
                  </Link>
                </div>

                {data.recentLeads.length === 0 ? (
                  <p className="text-xs text-[#5A6782] py-4">No buyer enquiries received yet.</p>
                ) : (
                  <div className="divide-y divide-[#DCE3F0] border-t border-[#DCE3F0]">
                    {data.recentLeads.map((lead) => (
                      <div
                        key={lead.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-display font-bold text-sm text-[#0B1B48]">{lead.fullName}</span>
                            <span className="px-2 py-0.5 rounded bg-[#F4F6FA] border border-[#DCE3F0] text-[10px] font-bold uppercase text-[#1B3688]">
                              {lead.status}
                            </span>
                          </div>
                          <div className="text-xs text-[#334155] mt-0.5 truncate">
                            {lead.propertyRef ? `${lead.propertyRef} — ` : ''}{lead.propertyTitle}
                          </div>
                          <div className="text-[11px] text-[#5A6782] mt-0.5">
                            {lead.phone} · {lead.email}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={`https://wa.me/${lead.phone.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-md bg-[#E8C547] text-[#0B1B48] text-xs font-bold whitespace-nowrap"
                          >
                            Chat on WhatsApp
                          </a>
                          {lead.status === 'new' && (
                            <button
                              type="button"
                              onClick={() => markLeadResponded(lead.id)}
                              className="px-3 py-1.5 rounded-md bg-white border border-[#DCE3F0] text-[#0B1B48] text-xs font-semibold hover:bg-[#EEF2FA]"
                            >
                              Mark Responded
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Plan Allocation + Boost Options */}
            <aside className="lg:col-span-4 space-y-5">
              <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#5A6782]">Plan Allocation</span>
                  <span className="px-2 py-0.5 rounded bg-[#E8C547]/40 text-[#0B1B48] text-[10px] font-bold uppercase">
                    {activePlan ? activePlan.shortName : 'Inactive'}
                  </span>
                </div>
                <div className="font-display font-extrabold text-2xl text-[#0B1B48] tabular-nums">
                  {data.allowances?.usedListings ?? data.stats.publishedCount}
                  <span className="text-xs font-normal text-[#5A6782] ml-1.5">
                    {data.allowances?.maxListings === null
                      ? 'active / Unlimited'
                      : `/ ${data.allowances?.maxListings ?? activePlan?.maxListings ?? 0} listing allowance`}
                  </span>
                </div>
                {activePlan && (
                  <div className="space-y-0.5 text-xs text-[#5A6782]">
                    <p className="font-semibold text-[#0B1B48] tabular-nums">
                      {activePlan.isFree ? 'FREE (Founding Vendor Program)' : `${formatCurrencyNgn(activePlan.monthlyPriceNgn)} / month`}
                    </p>
                    <p>
                      {data.subscription?.expiresAt
                        ? `Current cycle through: ${new Date(data.subscription.expiresAt).toLocaleDateString()}`
                        : 'No recurring monthly expiry'}
                    </p>
                  </div>
                )}
                <Link
                  to="/vendor/subscription"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1B3688] hover:underline pt-1"
                >
                  <span>Manage Subscription</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-sm text-[#0B1B48]">Plan Boost Options</span>
                  <span className="text-[11px] font-bold text-[#1B3688]">
                    {activePlan ? activePlan.shortName : 'Select Plan'}
                  </span>
                </div>
                <p className="text-xs text-[#5A6782]">
                  Boosts are purchased separately from your monthly plan based on your package allowance.
                </p>
                {planBoosts.length === 0 ? (
                  <p className="text-xs text-[#5A6782] py-2">Activate a vendor package to unlock listing boost options.</p>
                ) : (
                  <div className="divide-y divide-[#DCE3F0] border-y border-[#DCE3F0]">
                    {planBoosts.map((pkg) => (
                      <div key={pkg.code} className="py-2.5 flex items-center justify-between text-xs gap-2">
                        <div className="font-bold text-[#0B1B48]">{pkg.name}</div>
                        <div className="text-right font-display font-bold text-[#0B1B48] tabular-nums whitespace-nowrap">
                          {formatCurrencyNgn(pkg.priceNgn)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <Link
                  to="/vendor/promotions"
                  className="block text-center py-2.5 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-xs font-bold"
                >
                  Promote Listings
                </Link>
              </div>
            </aside>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
