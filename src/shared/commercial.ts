export interface SubscriptionPlanConfig {
  code: 'standard' | 'premium';
  name: string;
  audience: string;
  tagline: string;
  monthlyPriceNgn: number;
  monthlyPriceUsd: number;
  yearlyPriceNgn: number;
  yearlyPriceUsd: number;
  maxListings: number | null; // null = unlimited
  popular?: boolean;
  features: string[];
}

export interface BillingDurationConfig {
  months: 1 | 12;
  cycle: 'monthly' | 'yearly';
  label: string;
  shortLabel: string;
  discountRate: number;
  badge?: string;
}

export interface PromotionPackageConfig {
  code: 'promo_1w' | 'promo_2w' | 'promo_1m';
  tierLabel: string;
  name: string;
  durationDays: number;
  durationLabel: string;
  priceNgn: number;
  priceUsd: number;
  popular?: boolean;
  features: string[];
}

export const TREMP_LOGO_URL = 'https://media.broadbrand.com.ng/image/IMG_0766.PNG';
export const TREM_LOGO_URL = TREMP_LOGO_URL;

export const COMMERCIAL_CONFIG = {
  vatRate: 0.075, // 7.5% Federal VAT
  currencyCode: 'NGN' as const,
};

export const SUBSCRIPTION_PLANS: Record<'standard' | 'premium', SubscriptionPlanConfig> = {
  standard: {
    code: 'standard',
    name: 'Standard Package',
    audience: 'Individual & Private Landlord',
    tagline: 'List up to 5 verified properties concurrently with direct buyer inquiries.',
    monthlyPriceNgn: 5000,
    monthlyPriceUsd: 6,
    yearlyPriceNgn: 60000,
    yearlyPriceUsd: 72,
    maxListings: 5,
    features: [
      'Display up to 5 properties concurrently',
      'Standard TREMP listing showcase & mobile profile',
      'Direct WhatsApp & verified mobile inquiries',
      'Standard search directory placement',
    ],
  },
  premium: {
    code: 'premium',
    name: 'Premium Package',
    audience: 'Agencies & High-Volume Developers',
    tagline: 'Unlimited property syndication with priority homepage and search visibility.',
    monthlyPriceNgn: 9500,
    monthlyPriceUsd: 9,
    yearlyPriceNgn: 114000,
    yearlyPriceUsd: 108,
    maxListings: null,
    popular: true,
    features: [
      'Unlimited property listings monthly',
      'Priority homepage & category showcase placement',
      'Verified agency accreditation & SCUML badge',
      'Multi-agent lead routing & live video inspection booking',
    ],
  },
};

export const BILLING_DURATIONS: BillingDurationConfig[] = [
  { months: 1, cycle: 'monthly', label: 'Monthly', shortLabel: 'per month', discountRate: 0 },
  { months: 12, cycle: 'yearly', label: 'Yearly', shortLabel: 'per year', discountRate: 0 },
];

export const PROMOTION_PACKAGES: Record<'promo_1w' | 'promo_2w' | 'promo_1m', PromotionPackageConfig> = {
  promo_1w: {
    code: 'promo_1w',
    tierLabel: 'BASIC',
    name: 'BASIC',
    durationDays: 7,
    durationLabel: '1 Week',
    priceNgn: 10500,
    priceUsd: 10,
    features: [
      'Category search top placement',
      '2x algorithmic search priority',
      'Promoted listing badge across search results',
    ],
  },
  promo_2w: {
    code: 'promo_2w',
    tierLabel: 'BASIC PLUS',
    name: 'BASIC PLUS',
    durationDays: 14,
    durationLabel: '2 Weeks',
    priceNgn: 16500,
    priceUsd: 15,
    popular: true,
    features: [
      'Top 5 ranking in city & regional search results',
      'Instant high-intent WhatsApp inquiry highlight',
      'Bi-weekly African property digest feature',
      'Targeted exposure across key African commercial & residential hubs',
    ],
  },
  promo_1m: {
    code: 'promo_1m',
    tierLabel: 'EXCLUSIVE',
    name: 'EXCLUSIVE',
    durationDays: 30,
    durationLabel: '1 Month',
    priceNgn: 22500,
    priceUsd: 20,
    features: [
      'Homepage curated showcase placement',
      'Dedicated alert to verified property seekers',
      'Monthly property showcase newsletter spotlight',
      'Priority account & listing review support',
    ],
  },
};

export function formatMoney(amountNgn: number): string {
  return `₦${Math.round(amountNgn).toLocaleString('en-NG')}`;
}

export function formatFixedUsd(amountUsd: number): string {
  return `$${Math.round(amountUsd).toLocaleString('en-US')}`;
}

export function formatSubscriptionPrice(
  planCode: 'standard' | 'premium',
  cycle: 'monthly' | 'yearly'
): string {
  const plan = SUBSCRIPTION_PLANS[planCode];
  if (cycle === 'yearly') {
    return `${formatMoney(plan.yearlyPriceNgn)} / ${formatFixedUsd(plan.yearlyPriceUsd)} per year`;
  }
  return `${formatMoney(plan.monthlyPriceNgn)} / ${formatFixedUsd(plan.monthlyPriceUsd)} per month`;
}

export function formatPromotionPrice(packageCode: 'promo_1w' | 'promo_2w' | 'promo_1m'): string {
  const pkg = PROMOTION_PACKAGES[packageCode];
  return `${formatFixedUsd(pkg.priceUsd)} / ${formatMoney(pkg.priceNgn)}`;
}

export function calculateSubscriptionQuote(planCode: 'standard' | 'premium', months: 1 | 3 | 6 | 12) {
  const plan = SUBSCRIPTION_PLANS[planCode];
  const isYearly = months === 12;
  const duration = BILLING_DURATIONS.find((d) => d.months === (isYearly ? 12 : 1)) ?? BILLING_DURATIONS[0];
  const grossNgn = isYearly ? plan.yearlyPriceNgn : plan.monthlyPriceNgn * months;
  const grossUsd = isYearly ? plan.yearlyPriceUsd : plan.monthlyPriceUsd * months;
  const discountNgn = 0;
  const netNgn = grossNgn;
  const netUsd = grossUsd;
  const vatNgn = Math.round(netNgn * COMMERCIAL_CONFIG.vatRate);
  const totalNgn = netNgn + vatNgn;
  return {
    plan,
    duration,
    grossNgn,
    grossUsd,
    discountNgn,
    netNgn,
    netUsd,
    vatNgn,
    totalNgn,
  };
}

export function calculatePromotionQuote(packageCode: 'promo_1w' | 'promo_2w' | 'promo_1m') {
  const pkg = PROMOTION_PACKAGES[packageCode];
  const netNgn = pkg.priceNgn;
  const netUsd = pkg.priceUsd;
  const vatNgn = Math.round(netNgn * COMMERCIAL_CONFIG.vatRate);
  const totalNgn = netNgn + vatNgn;
  return {
    pkg,
    netNgn,
    netUsd,
    vatNgn,
    totalNgn,
  };
}
