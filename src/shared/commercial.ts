import type { BoostPackageCode, PlanCode } from './types';

export interface SubscriptionPlanConfig {
  code: PlanCode;
  name: string;
  shortName: string;
  audience: string;
  tagline: string;
  isFree: boolean;
  monthlyPriceNgn: number;
  priceLabel: string;
  billingCycleLabel: string;
  maxListings: number | null; // null = unlimited
  maxBoostedListings: number;
  priorityHomepage: boolean;
  popular?: boolean;
  features: string[];
  allowedBoostPackages: BoostPackageCode[];
}

export interface BoostPackageConfig {
  code: BoostPackageCode;
  name: string;
  listingCount: number;
  priceNgn: number;
  durationDays: number | null; // Configurable — null until defined by product operations
  description: string;
}

export const TREMP_LOGO_URL = 'https://media.broadbrand.com.ng/image/IMG_0766.PNG';
export const TREM_LOGO_URL = TREMP_LOGO_URL;

export const COMMERCIAL_CONFIG = {
  vatRate: 0, // Display exact package prices with no hidden invented fees
  currencyCode: 'NGN' as const,
};

export const SUBSCRIPTION_PLANS: Record<PlanCode, SubscriptionPlanConfig> = {
  basic: {
    code: 'basic',
    name: 'Founding Vendor Program (Basic)',
    shortName: 'Basic (Free)',
    audience: 'New Owners & Early Vendors',
    tagline: 'Start listing on TREMP at no cost with up to 3 property listings and optional boosts.',
    isFree: true,
    monthlyPriceNgn: 0,
    priceLabel: 'FREE',
    billingCycleLabel: 'No monthly fee',
    maxListings: 3,
    maxBoostedListings: 2,
    priorityHomepage: false,
    features: [
      'Up to 3 property listings',
      'Vendor verification workflow',
      'Direct buyer enquiries',
      'Eligible to boost up to 2 listings (2 listings for ₦2,000)',
    ],
    allowedBoostPackages: ['boost_2'],
  },
  standard: {
    code: 'standard',
    name: 'Standard',
    shortName: 'Standard',
    audience: 'Active Agents & Growing Portfolios',
    tagline: 'Scale your portfolio with up to 12 property listings and flexible boost packages.',
    isFree: false,
    monthlyPriceNgn: 5000,
    priceLabel: '₦5,000',
    billingCycleLabel: 'per month',
    maxListings: 12,
    maxBoostedListings: 10,
    priorityHomepage: false,
    popular: true,
    features: [
      'Up to 12 property listings',
      'Direct buyer enquiries',
      'Eligible to boost up to 10 listings',
      'Boost packages: 3 (₦2,000), 5 (₦4,000), or 10 (₦8,000)',
    ],
    allowedBoostPackages: ['boost_3', 'boost_5', 'boost_10'],
  },
  premium: {
    code: 'premium',
    name: 'Premium',
    shortName: 'Premium',
    audience: 'Estate Agencies & Property Developers',
    tagline: 'Unlimited property listings, priority homepage placement, and maximum boost allowance.',
    isFree: false,
    monthlyPriceNgn: 10000,
    priceLabel: '₦10,000',
    billingCycleLabel: 'per month',
    maxListings: null,
    maxBoostedListings: 20,
    priorityHomepage: true,
    features: [
      'Unlimited property listings',
      'Priority homepage placements',
      'Direct buyer enquiries',
      'Eligible to boost up to 20 listings (3, 5, 10, or 20 packages)',
    ],
    allowedBoostPackages: ['boost_3', 'boost_5', 'boost_10', 'boost_20'],
  },
};

export const PLAN_ORDER: PlanCode[] = ['basic', 'standard', 'premium'];

/**
 * Plan-scoped exact boost pricing table.
 * Note: 10-listing boost is ₦8,000 on Standard and ₦7,000 on Premium.
 */
export const BOOST_PACKAGES_BY_PLAN: Record<PlanCode, Record<string, BoostPackageConfig>> = {
  basic: {
    boost_2: {
      code: 'boost_2',
      name: '2 Boosted Listings',
      listingCount: 2,
      priceNgn: 2000,
      durationDays: null,
      description: 'Boost 2 eligible listings simultaneously on the Founding Vendor (Basic) plan.',
    },
  },
  standard: {
    boost_3: {
      code: 'boost_3',
      name: '3 Boosted Listings',
      listingCount: 3,
      priceNgn: 2000,
      durationDays: null,
      description: 'Boost 3 eligible listings on the Standard plan.',
    },
    boost_5: {
      code: 'boost_5',
      name: '5 Boosted Listings',
      listingCount: 5,
      priceNgn: 4000,
      durationDays: null,
      description: 'Boost 5 eligible listings on the Standard plan.',
    },
    boost_10: {
      code: 'boost_10',
      name: '10 Boosted Listings',
      listingCount: 10,
      priceNgn: 8000,
      durationDays: null,
      description: 'Boost 10 eligible listings on the Standard plan (maximum allowance).',
    },
  },
  premium: {
    boost_3: {
      code: 'boost_3',
      name: '3 Boosted Listings',
      listingCount: 3,
      priceNgn: 2000,
      durationDays: null,
      description: 'Boost 3 eligible listings on the Premium plan.',
    },
    boost_5: {
      code: 'boost_5',
      name: '5 Boosted Listings',
      listingCount: 5,
      priceNgn: 4000,
      durationDays: null,
      description: 'Boost 5 eligible listings on the Premium plan.',
    },
    boost_10: {
      code: 'boost_10',
      name: '10 Boosted Listings',
      listingCount: 10,
      priceNgn: 7000,
      durationDays: null,
      description: 'Boost 10 eligible listings at Premium member rate.',
    },
    boost_20: {
      code: 'boost_20',
      name: '20 Boosted Listings',
      listingCount: 20,
      priceNgn: 15000,
      durationDays: null,
      description: 'Boost 20 eligible listings on the Premium plan (maximum allowance).',
    },
  },
};

export function getBoostPackagesForPlan(planCode: PlanCode | null | undefined): BoostPackageConfig[] {
  const effectivePlan: PlanCode = planCode && SUBSCRIPTION_PLANS[planCode] ? planCode : 'basic';
  return Object.values(BOOST_PACKAGES_BY_PLAN[effectivePlan]);
}

export function getBoostPackageForPlan(
  planCode: PlanCode | null | undefined,
  packageCode: string
): BoostPackageConfig | null {
  const effectivePlan: PlanCode = planCode && SUBSCRIPTION_PLANS[planCode] ? planCode : 'basic';
  return BOOST_PACKAGES_BY_PLAN[effectivePlan][packageCode] ?? null;
}

export function formatMoney(amountNgn: number): string {
  if (amountNgn === 0) return 'FREE';
  return `₦${Math.round(amountNgn).toLocaleString('en-NG')}`;
}

export function formatCurrencyNgn(amountNgn: number): string {
  return `₦${Math.round(amountNgn).toLocaleString('en-NG')}`;
}

export function calculateSubscriptionQuote(planCode: PlanCode, months: 0 | 1 | 3 | 6 | 12 = 1) {
  const plan = SUBSCRIPTION_PLANS[planCode];
  if (plan.isFree) {
    return {
      plan,
      months: 0 as const,
      grossNgn: 0,
      discountNgn: 0,
      netNgn: 0,
      vatNgn: 0,
      totalNgn: 0,
    };
  }
  const safeMonths = months > 0 ? months : 1;
  const grossNgn = plan.monthlyPriceNgn * safeMonths;
  return {
    plan,
    months: safeMonths,
    grossNgn,
    discountNgn: 0,
    netNgn: grossNgn,
    vatNgn: 0,
    totalNgn: grossNgn,
  };
}

export function calculateBoostQuote(planCode: PlanCode, packageCode: string) {
  const pkg = getBoostPackageForPlan(planCode, packageCode);
  if (!pkg) return null;
  return {
    pkg,
    netNgn: pkg.priceNgn,
    vatNgn: 0,
    totalNgn: pkg.priceNgn,
  };
}
