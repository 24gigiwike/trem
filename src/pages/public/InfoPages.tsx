import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck,
  FileWarning,
  Globe,
  LifeBuoy,
  ShieldCheck,
  Sparkles,
  CalendarCheck2,
} from 'lucide-react';
import {
  BOOST_PACKAGES_BY_PLAN,
  formatCurrencyNgn,
  PLAN_ORDER,
  SUBSCRIPTION_PLANS,
} from '../../shared/commercial';
import { REQUIRED_ADDRESS_DOC_TYPES, VERIFICATION_DISCLAIMER } from '../../shared/verification';

export function PricingPage() {
  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 space-y-14">
      <div className="text-center max-w-2xl mx-auto">
        <span className="text-xs font-bold uppercase tracking-wider text-[#1B3688]">Vendor Subscription Packages</span>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#0B1B48] mt-1">
          Simple Packages & Boost Pricing
        </h1>
        <p className="text-sm text-[#5A6782] mt-2">
          Start free on the Founding Vendor Program (Basic), or upgrade as your property portfolio grows. Boost packages are completely optional and separate from your subscription.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {PLAN_ORDER.map((code) => {
          const plan = SUBSCRIPTION_PLANS[code];
          const isPremium = code === 'premium';
          const isStandard = code === 'standard';
          return (
            <div
              key={code}
              className={`rounded-lg p-6 sm:p-7 flex flex-col justify-between ${
                isPremium
                  ? 'bg-[#0B1B48] text-white border-2 border-[#E8C547]'
                  : isStandard
                    ? 'bg-white text-[#0B1B48] border-2 border-[#0B1B48]'
                    : 'bg-white text-[#0B1B48] border border-[#DCE3F0]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-bold uppercase tracking-wider ${isPremium ? 'text-[#E8C547]' : 'text-[#1B3688]'}`}>
                    {plan.audience}
                  </span>
                  {plan.isFree && (
                    <span className="px-2 py-0.5 rounded bg-[#DCFCE7] text-[#15803D] text-[10px] font-bold uppercase">
                      Free
                    </span>
                  )}
                  {isStandard && (
                    <span className="px-2 py-0.5 rounded bg-[#EEF2FA] text-[#1B3688] text-[10px] font-bold uppercase">
                      Popular
                    </span>
                  )}
                </div>
                <h2 className="font-display font-extrabold text-xl mt-2">{plan.name}</h2>
                <p className={`text-xs mt-1 leading-relaxed ${isPremium ? 'text-slate-300' : 'text-[#5A6782]'}`}>
                  {plan.tagline}
                </p>

                <div
                  className={`mt-5 rounded-md p-4 border ${
                    isPremium ? 'bg-[#071336] border-white/15' : 'bg-[#F4F6FA] border-[#DCE3F0]'
                  }`}
                >
                  <div className="flex items-baseline gap-2">
                    <span className={`font-display font-extrabold text-3xl tabular-nums ${isPremium ? 'text-[#E8C547]' : 'text-[#0B1B48]'}`}>
                      {plan.priceLabel}
                    </span>
                    <span className={`text-xs font-semibold ${isPremium ? 'text-slate-300' : 'text-[#5A6782]'}`}>
                      {plan.billingCycleLabel}
                    </span>
                  </div>
                  <div className={`text-[11px] mt-1 ${isPremium ? 'text-slate-300' : 'text-[#5A6782]'}`}>
                    {plan.maxListings === null ? 'Unlimited property listings' : `Up to ${plan.maxListings} property listings`} · Max {plan.maxBoostedListings} boosted
                  </div>
                </div>

                <ul className="mt-5 space-y-2.5 text-xs pt-4 border-t border-current/15">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${isPremium ? 'text-[#E8C547]' : 'text-[#16A34A]'}`} />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to={plan.isFree ? '/auth/register?role=owner' : '/vendor/subscription'}
                className={`mt-7 block text-center py-2.5 rounded-md text-xs font-bold transition-colors ${
                  isPremium
                    ? 'bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48]'
                    : 'bg-[#0B1B48] hover:bg-[#1B3688] text-white'
                }`}
              >
                {plan.isFree ? 'Start Free (Basic)' : `Choose ${plan.shortName}`}
              </Link>
            </div>
          );
        })}
      </div>

      {/* Exact Boost Packages Matrix */}
      <div className="space-y-6">
        <div className="text-center max-w-2xl mx-auto">
          <span className="text-xs font-bold uppercase tracking-wider text-[#1B3688]">Listing Boost System</span>
          <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48] mt-1">
            Boost Package Pricing by Plan
          </h2>
          <p className="text-xs sm:text-sm text-[#5A6782] mt-1">
            Boosts increase listing visibility and are purchased separately from your monthly subscription.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLAN_ORDER.map((planCode) => {
            const plan = SUBSCRIPTION_PLANS[planCode];
            const pkgs = Object.values(BOOST_PACKAGES_BY_PLAN[planCode]);
            return (
              <div key={planCode} className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#1B3688]">
                    {plan.shortName}
                  </span>
                  <h3 className="font-display font-bold text-lg text-[#0B1B48] mt-0.5">
                    Max {plan.maxBoostedListings} Boosted Listings
                  </h3>
                </div>
                <div className="divide-y divide-[#DCE3F0] border-t border-b border-[#DCE3F0]">
                  {pkgs.map((pkg) => (
                    <div key={pkg.code} className="py-3 flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-semibold text-[#334155]">
                        <Sparkles className="w-3.5 h-3.5 text-[#1B3688]" />
                        {pkg.listingCount} listings
                      </span>
                      <span className="font-display font-extrabold text-sm text-[#0B1B48] tabular-nums">
                        {formatCurrencyNgn(pkg.priceNgn)}
                      </span>
                    </div>
                  ))}
                </div>
                <Link
                  to="/vendor/promotions"
                  className="block text-center py-2.5 rounded-md bg-[#EEF2FA] hover:bg-[#DCE3F0] text-[#0B1B48] text-xs font-bold"
                >
                  Select Listings to Boost
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function HowToBecomeVerifiedPage() {
  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="bg-[#071336] text-white rounded-lg p-7 sm:p-10 space-y-3 border border-[#1B3688]">
        <span className="inline-block border-l-2 border-[#E8C547] pl-2.5 text-[#E8C547] text-[10px] font-bold uppercase tracking-wider">
          TREMP Verified Agent Program
        </span>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl">How to Become a Verified Agent</h1>
        <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
          Build buyer confidence with a Verified Agent badge on your listings and company profile. Applications are submitted directly in-app and reviewed manually by the TREMP verification team.
        </p>
        <div className="pt-2 flex flex-wrap gap-3">
          <Link
            to="/vendor/verification"
            className="px-5 py-2.5 rounded-md bg-[#E8C547] hover:bg-[#D9B330] text-[#0B1B48] text-xs font-bold"
          >
            Open Verification Application
          </Link>
          <Link
            to="/auth/register?role=estate_agent"
            className="px-5 py-2.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
          >
            Create Estate Agent / Developer Account
          </Link>
        </div>
      </div>

      {/* Disclaimer */}
      <div className="p-4 rounded-lg bg-[#FEF9C3] border border-[#E8C547] flex items-start gap-3 text-xs text-[#854D0E]">
        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
        <div>
          <strong className="block font-bold mb-0.5">Important Verification Notice</strong>
          <span>{VERIFICATION_DISCLAIMER}</span>
        </div>
      </div>

      {/* Eligibility & Benefits */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-3">
          <h2 className="font-display font-bold text-lg text-[#0B1B48]">Who Can Apply</h2>
          <ul className="space-y-2 text-xs text-[#334155]">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
              <span><strong>Estate Agent</strong> and <strong>Developer</strong> accounts with registered companies.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
              <span>Property <strong>Owners</strong> can switch their account type to Estate Agent or Developer inside My Profile before applying.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
              <span>Verification is <strong>manual review only</strong> — uploading documents does not automatically mark an account verified.</span>
            </li>
          </ul>
        </div>

        <div className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-3">
          <h2 className="font-display font-bold text-lg text-[#0B1B48]">Benefits After Approval</h2>
          <ul className="space-y-2 text-xs text-[#334155]">
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1B3688] shrink-0 mt-0.5" />
              <span><strong>Verified Agent badge</strong> displayed on your published listings and company profile.</span>
            </li>
            <li className="flex items-start gap-2">
              <Globe className="w-4 h-4 text-[#1B3688] shrink-0 mt-0.5" />
              <span><strong>Free business website provisioning</strong> tracked directly inside your Verification dashboard after approval.</span>
            </li>
            <li className="flex items-start gap-2">
              <FileCheck className="w-4 h-4 text-[#1B3688] shrink-0 mt-0.5" />
              <span>Company name and business address are locked after approval to protect marketplace trust.</span>
            </li>
          </ul>
        </div>
      </div>

      {/* Required Steps */}
      <div className="bg-white rounded-lg border border-[#DCE3F0] p-6 sm:p-8 space-y-5">
        <h2 className="font-display font-bold text-xl text-[#0B1B48]">Prerequisites & Submission Steps</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#334155]">
          <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-1.5">
            <div className="font-bold text-[#0B1B48]">Step 1: Complete Identity Verification First</div>
            <p>Upload a clear color scan of your valid government-issued ID inside the Verification workflow before applying for company verification.</p>
          </div>
          <div className="p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] space-y-1.5">
            <div className="font-bold text-[#0B1B48]">Step 2: Complete Your Business Profile</div>
            <p>Ensure your registered company name matches your CAC certificate and your full business address includes the house, suite, or shop number and street name.</p>
          </div>
        </div>
      </div>

      {/* Required Documents */}
      <div className="bg-white rounded-lg border border-[#DCE3F0] p-6 sm:p-8 space-y-6">
        <div>
          <h2 className="font-display font-bold text-xl text-[#0B1B48]">Required Documents (Color Scans Only)</h2>
          <p className="text-xs text-[#5A6782] mt-1">
            All documents must be clear, original color scans (PDF, PNG, or JPG). Photocopies, black-and-white scans, and screenshots are not accepted.
          </p>
        </div>

        <div className="space-y-2 text-xs text-[#334155] p-4 rounded-md bg-[#F4F6FA] border border-[#DCE3F0]">
          <div className="font-bold text-sm text-[#0B1B48]">Category 1: Proof of Company Registration</div>
          <p>Upload the original or Certified True Copy (CTC) of your <strong>Certificate of Incorporation</strong>.</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Company name, RC number, and date of registration must match Corporate Affairs Commission (CAC) records.</li>
            <li>Company objects must relate to real estate or general enterprise.</li>
            <li><strong>Business Name registrations are not accepted.</strong></li>
          </ul>
        </div>

        <div className="space-y-3">
          <div className="font-bold text-sm text-[#0B1B48]">Category 2: Proof of Business Address (Upload ONE)</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {REQUIRED_ADDRESS_DOC_TYPES.map((doc) => (
              <div key={doc.value} className="p-3.5 rounded-md border border-[#DCE3F0] bg-white text-xs">
                <div className="font-bold text-[#0B1B48]">{doc.label}</div>
                <div className="text-[#5A6782] mt-0.5">{doc.maxAge}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-4 rounded-md bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
          <FileWarning className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <strong>Important:</strong> Submitting incomplete, expired, black-and-white, screenshot, or Business Name registration documents will delay review or result in a request for additional information.
          </span>
        </div>
      </div>

      {/* In-app Support */}
      <div className="bg-white rounded-lg border border-[#DCE3F0] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-md bg-[#EEF2FA] text-[#1B3688] flex items-center justify-center shrink-0">
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-bold text-base text-[#0B1B48]">Need Help With Bank Reference Letters or Updates?</h3>
            <p className="text-xs text-[#5A6782] mt-0.5">
              Reach the TREMP Verification Team directly through our in-app Help & Support portal.
            </p>
          </div>
        </div>
        <Link
          to="/vendor/support"
          className="px-5 py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold whitespace-nowrap"
        >
          Contact Support In-App
        </Link>
      </div>
    </div>
  );
}

export function HowItWorksPage() {
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-12 space-y-10">
      <div className="text-center max-w-2xl mx-auto">
        <span className="text-xs font-bold uppercase tracking-wider text-[#1B3688]">Marketplace Protocol</span>
        <h1 className="font-display font-extrabold text-3xl text-[#0B1B48] mt-1">How TREMP Protects Buyers & Vendors</h1>
        <p className="text-sm text-[#5A6782] mt-2">
          Listings connect seekers directly with property owners, estate agents, and developers across Africa, backed by transparent manual company verification.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          {
            icon: ShieldCheck,
            title: '1. Identity & Company Verification',
            body: 'Estate Agent and Developer accounts submit identity checks plus color-scanned company registration and proof of business address for manual review.',
          },
          {
            icon: FileCheck,
            title: '2. Structured Property Listings',
            body: 'Properties clearly display purpose (buy, rent, shortlet, land banking, buy & build), title type, pricing, and location details.',
          },
          {
            icon: CalendarCheck2,
            title: '3. Direct Buyer Enquiries',
            body: 'Property seekers save favourites, send enquiries, and request inspections directly with the listing vendor.',
          },
        ].map((step) => {
          const Icon = step.icon;
          return (
            <div key={step.title} className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-3">
              <div className="w-10 h-10 rounded-md bg-[#EEF2FA] text-[#1B3688] flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-[#0B1B48]">{step.title}</h2>
              <p className="text-xs text-[#5A6782] leading-relaxed">{step.body}</p>
            </div>
          );
        })}
      </div>

      <div className="text-center">
        <Link
          to="/how-to-become-verified"
          className="inline-block px-6 py-2.5 rounded-md bg-[#0B1B48] hover:bg-[#1B3688] text-white text-xs font-bold"
        >
          Read the Full Verified Agent Guide
        </Link>
      </div>
    </div>
  );
}

export function LegalTrustPage() {
  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-12 space-y-6">
      <h1 className="font-display font-extrabold text-3xl text-[#0B1B48]">Legal, Trust & Compliance Framework</h1>

      <section id="terms" className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-2">
        <h2 className="font-display font-bold text-lg text-[#0B1B48]">Marketplace Terms of Service</h2>
        <p className="text-xs text-[#334155] leading-relaxed">
          Vendors publishing on TREMP certify that all property listings, title details, and verification documents submitted are authentic and authorized. Misleading or fraudulent submissions lead to suspension and audit logging.
        </p>
      </section>

      <section id="privacy" className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-2">
        <h2 className="font-display font-bold text-lg text-[#0B1B48]">Privacy & Verification Document Safeguards</h2>
        <p className="text-xs text-[#334155] leading-relaxed">
          Verification documents uploaded to TREMP are stored in private authenticated storage outside public asset folders. Only the submitting account owner and authorized platform administrators can view them.
        </p>
      </section>

      <section id="verification" className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-2">
        <h2 className="font-display font-bold text-lg text-[#0B1B48]">Verification Disclaimer</h2>
        <p className="text-xs text-[#334155] leading-relaxed">{VERIFICATION_DISCLAIMER}</p>
      </section>

      <section id="faq" className="bg-white rounded-lg border border-[#DCE3F0] p-6 space-y-3">
        <h2 className="font-display font-bold text-lg text-[#0B1B48]">Frequently Asked Questions</h2>
        <div className="space-y-3 text-xs text-[#334155]">
          <div>
            <strong className="text-[#0B1B48]">What vendor packages are available?</strong>
            <p>
              Founding Vendor Program (Basic) is FREE (up to 3 listings, max 2 boosted for ₦2,000). Standard is ₦5,000/month (up to 12 listings, max 10 boosted). Premium is ₦10,000/month (unlimited listings, priority homepage placements, max 20 boosted).
            </p>
          </div>
          <div>
            <strong className="text-[#0B1B48]">How can I contact TREMP support?</strong>
            <p>
              Use the in-app Help & Support request form inside your account workspace for verification questions, bank reference letter instructions, billing assistance, or updates to locked company details.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
