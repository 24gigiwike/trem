import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Megaphone, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { BoostPackageCode, PaymentOrder, PropertyListing } from '../../shared/types';
import {
  calculateBoostQuote,
  formatCurrencyNgn,
  getBoostPackagesForPlan,
  SUBSCRIPTION_PLANS,
} from '../../shared/commercial';
import { PortalShell } from '../../components/PortalShell';
import { SafeImage } from '../../components/SafeImage';

interface CampaignRow {
  id: string;
  propertyId: string;
  packageCode: string;
  propertyTitle: string;
  refCode: string;
  startsAt: string;
  expiresAt: string | null;
  status: string;
  impressionsBoosted: number;
}

export function VendorPromotionPage() {
  const { vendorProfile, subscription, apiFetch } = useApp();
  const [searchParams] = useSearchParams();
  const preselectId = searchParams.get('propertyId') || '';

  const [properties, setProperties] = useState<PropertyListing[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(preselectId ? [preselectId] : []);
  const [selectedPackage, setSelectedPackage] = useState<BoostPackageCode | null>(null);
  const [pendingOrder, setPendingOrder] = useState<PaymentOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const activePlanCode = subscription?.planCode || null;
  const activePlan = activePlanCode ? SUBSCRIPTION_PLANS[activePlanCode] : null;
  const allowedPackages = getBoostPackagesForPlan(activePlanCode);

  useEffect(() => {
    if (allowedPackages.length > 0 && !allowedPackages.some((p) => p.code === selectedPackage)) {
      setSelectedPackage(allowedPackages[0].code);
    }
  }, [activePlanCode]);

  const loadData = async () => {
    if (!vendorProfile) return;
    setLoading(true);
    try {
      const [propsRes, billingRes] = await Promise.all([
        apiFetch<{ properties: PropertyListing[] }>('/api/vendor/properties'),
        apiFetch<{ promotions: CampaignRow[] }>('/api/billing/overview'),
      ]);
      const published = (propsRes.properties || []).filter((p) => p.status === 'published');
      setProperties(published);
      setCampaigns(billingRes.promotions || []);
      if (preselectId && published.some((p) => p.id === preselectId)) {
        setSelectedIds((prev) => (prev.includes(preselectId) ? prev : [preselectId]));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load promotion data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [vendorProfile?.id]);

  const quote = activePlanCode && selectedPackage ? calculateBoostQuote(activePlanCode, selectedPackage) : null;
  const requiredCount = quote?.pkg.listingCount ?? 0;

  const toggleProperty = (id: string) => {
    setError('');
    setPendingOrder(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (requiredCount > 0 && prev.length >= requiredCount) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const handleSelectPackage = (code: BoostPackageCode) => {
    setSelectedPackage(code);
    setPendingOrder(null);
    setError('');
    const pkg = allowedPackages.find((p) => p.code === code);
    if (pkg && selectedIds.length > pkg.listingCount) {
      setSelectedIds((prev) => prev.slice(0, pkg.listingCount));
    }
  };

  const handleCreateBoostOrder = async () => {
    if (!activePlanCode || !selectedPackage || !quote) return;
    if (selectedIds.length !== requiredCount) {
      setError(`Select exactly ${requiredCount} published listing(s) for the "${quote.pkg.name}" boost package.`);
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ order: PaymentOrder }>('/api/billing/orders', {
        method: 'POST',
        body: JSON.stringify({
          orderType: 'boost',
          packageCode: selectedPackage,
          propertyIds: selectedIds,
          paymentMethod: 'test_sandbox',
          idempotencyKey: `boost-${selectedPackage}-${Date.now()}`,
        }),
      });
      setPendingOrder(res.order);
      setNotice(`Test boost order ${res.order.reference} created. Confirm below to activate boosts for your selected listings.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create boost order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmTestBoost = async () => {
    if (!pendingOrder) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/billing/sandbox-confirm/${pendingOrder.reference}`, { method: 'POST' });
      setPendingOrder(null);
      setSelectedIds([]);
      setNotice('Boost package activated via Test Checkout! Selected listings are now promoted.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm boost checkout.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PortalShell title="Listing Promotions">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">Listing Boost System</span>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48]">Promote Listings</h1>
            <p className="text-xs sm:text-sm text-[#5A6782] mt-1">
              Boost packages are billed separately from your subscription and strictly match your active plan allowance.
            </p>
          </div>
          {activePlan && (
            <div className="px-3.5 py-2 rounded-md bg-white border border-[#DCE3F0] text-xs font-bold text-[#0B1B48]">
              Active Plan: <span className="text-[#1B3688]">{activePlan.name}</span> (max {activePlan.maxBoostedListings} boosted)
            </div>
          )}
        </div>

        {!activePlan && (
          <div className="p-5 rounded-lg bg-[#FEF9C3] border border-[#E8C547] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-sm text-[#0B1B48]">Active Vendor Package Required</h2>
              <p className="text-xs text-[#334155] mt-0.5">
                Activate the Free Founding Vendor Program or a paid monthly package before boosting listings.
              </p>
            </div>
            <Link to="/vendor/subscription" className="px-4 py-2 rounded-md bg-[#0B1B48] text-white text-xs font-bold whitespace-nowrap">
              Manage Subscription
            </Link>
          </div>
        )}

        {error && <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs font-bold text-red-700">{error}</div>}
        {notice && <div className="p-3 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-xs font-bold text-[#15803D]">{notice}</div>}

        {activePlan && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-6">
              {/* Step 1: Select Boost Package */}
              <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-base text-[#0B1B48]">
                    1. Choose a Boost Package ({activePlan.shortName} Plan)
                  </h2>
                  <Link to="/vendor/subscription" className="text-xs font-bold text-[#1B3688] hover:underline">
                    Upgrade for more boost slots →
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {allowedPackages.map((pkg) => {
                    const selected = selectedPackage === pkg.code;
                    return (
                      <button
                        key={pkg.code}
                        type="button"
                        onClick={() => handleSelectPackage(pkg.code)}
                        className={`text-left p-4 rounded-md border-2 transition-colors ${
                          selected ? 'border-[#0B1B48] bg-[#EEF2FA]/60' : 'border-[#DCE3F0] bg-white hover:border-[#94A3B8]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-bold text-sm text-[#0B1B48]">{pkg.name}</span>
                          {selected && <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />}
                        </div>
                        <div className="font-display font-extrabold text-xl text-[#0B1B48] mt-1 tabular-nums">
                          {formatCurrencyNgn(pkg.priceNgn)}
                        </div>
                        <div className="text-[11px] text-[#5A6782] mt-1">
                          Applies to {pkg.listingCount} published listing{pkg.listingCount === 1 ? '' : 's'} · Separate from subscription
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Select Eligible Listings */}
              <div className="bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-base text-[#0B1B48]">
                    2. Select Eligible Published Listings
                  </h2>
                  <span className="text-xs font-bold text-[#1B3688] tabular-nums">
                    {selectedIds.length} / {requiredCount} selected
                  </span>
                </div>

                {loading ? (
                  <div className="h-32 rounded-md bg-[#F4F6FA] animate-pulse" />
                ) : properties.length === 0 ? (
                  <div className="p-6 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-center text-xs text-[#5A6782] space-y-2">
                    <p>You have no published properties eligible for boosting yet.</p>
                    <Link to="/vendor/properties/new" className="inline-block px-4 py-2 rounded-md bg-[#0B1B48] text-white font-bold">
                      Add a Property
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {properties.map((prop) => {
                      const checked = selectedIds.includes(prop.id);
                      return (
                        <label
                          key={prop.id}
                          className={`flex items-center justify-between gap-3 p-3.5 rounded-md border cursor-pointer transition-colors ${
                            checked ? 'border-[#0B1B48] bg-[#EEF2FA]/50' : 'border-[#DCE3F0] bg-white hover:bg-[#F4F6FA]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleProperty(prop.id)}
                              className="w-4 h-4 accent-[#0B1B48] shrink-0"
                            />
                            <SafeImage src={prop.images[0]} alt={prop.title} className="w-14 h-12 rounded object-cover shrink-0" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase">
                                <span className="font-mono text-[#1B3688]">{prop.refCode}</span>
                                {prop.isPromoted && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#E8C547] text-[#0B1B48]">Currently Boosted</span>
                                )}
                              </div>
                              <div className="font-display font-bold text-sm text-[#0B1B48] truncate">{prop.title}</div>
                              <div className="text-[11px] text-[#5A6782] truncate">{prop.city}, {prop.state}</div>
                            </div>
                          </div>
                          <div className="text-right text-xs font-bold text-[#0B1B48] tabular-nums shrink-0">
                            {formatCurrencyNgn(prop.priceNgn)}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Order Summary */}
            <aside className="lg:col-span-4 bg-white rounded-lg border border-[#DCE3F0] p-5 space-y-4 sticky top-20">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#1B3688]" />
                <h2 className="font-display font-bold text-base text-[#0B1B48]">Boost Summary</h2>
              </div>

              <div className="space-y-2 text-xs border-y border-[#DCE3F0] py-3">
                <div className="flex justify-between">
                  <span className="text-[#5A6782]">Plan</span>
                  <span className="font-bold text-[#0B1B48]">{activePlan.shortName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A6782]">Boost Package</span>
                  <span className="font-bold text-[#0B1B48]">{quote ? quote.pkg.name : '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A6782]">Selected Listings</span>
                  <span className="font-bold text-[#0B1B48] tabular-nums">
                    {selectedIds.length} / {requiredCount}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#DCE3F0] text-sm">
                  <span className="font-bold text-[#0B1B48]">Total Due</span>
                  <span className="font-display font-extrabold text-[#0B1B48] tabular-nums">
                    {quote ? formatCurrencyNgn(quote.totalNgn) : '₦0'}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-md bg-[#FEF9C3] border border-[#E8C547] text-[11px] text-[#0B1B48]">
                <strong>Test Checkout Mode:</strong> No real card is charged. Boosts only activate after server-side order confirmation.
              </div>

              {!pendingOrder ? (
                <button
                  type="button"
                  disabled={submitting || !quote || selectedIds.length !== requiredCount}
                  onClick={handleCreateBoostOrder}
                  className="w-full py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold disabled:opacity-50"
                >
                  {submitting ? 'Creating Order...' : 'Proceed to Test Checkout'}
                </button>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-mono text-center text-[#5A6782]">Ref: {pendingOrder.reference}</div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleConfirmTestBoost}
                    className="w-full py-2.5 rounded-md bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold disabled:opacity-50"
                  >
                    {submitting ? 'Activating...' : `Confirm Test Payment (${formatCurrencyNgn(pendingOrder.totalNgn)})`}
                  </button>
                </div>
              )}

              <p className="text-[11px] text-[#5A6782]">
                Exact boost duration rules are configured by the TREMP platform team.
              </p>
            </aside>
          </div>
        )}

        {/* Campaign History */}
        <div className="bg-white rounded-lg border border-[#DCE3F0] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE3F0] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#E8C547]" />
            <h2 className="font-display font-bold text-base text-[#0B1B48]">Boost Campaign History</h2>
          </div>
          {campaigns.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5A6782]">No boosted listings yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F6FA] border-b border-[#DCE3F0] text-[#5A6782] uppercase">
                  <tr>
                    <th className="py-3 px-4">Listing</th>
                    <th className="py-3 px-4">Package</th>
                    <th className="py-3 px-4">Started</th>
                    <th className="py-3 px-4">Expiry</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3F0]">
                  {campaigns.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0B1B48]">{c.propertyTitle}</div>
                        <div className="font-mono text-[11px] text-[#5A6782]">{c.refCode}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold uppercase">{c.packageCode.replace('_', ' ')}</td>
                      <td className="py-3 px-4 tabular-nums">{new Date(c.startsAt).toLocaleDateString()}</td>
                      <td className="py-3 px-4 text-[#5A6782]">
                        {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : 'Configurable'}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-[#DCFCE7] text-[#15803D] text-[10px] font-bold uppercase">
                          {c.status}
                        </span>
                      </td>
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
