import type { FeatureCategory, PropertyFeatureItem } from './types';

export const CORE_INFRASTRUCTURE_PRESETS: string[] = [
  '24/7 Power Supply',
  '15kVA Hybrid Solar Inverter',
  'Dedicated Transformer / Substation',
  'Treated Water & Borehole Plant',
  'Interlocked Paved Roads',
  'Concrete Storm Drainage',
  'Gated Perimeter & CCTV',
  '24/7 Armed Estate Security',
  'Fiber Optic Broadband Ready',
  'Perimeter Fencing & Beacons',
];

export const PROPERTY_AMENITY_PRESETS: string[] = [
  'Swimming Pool',
  'Private Cinema Lounge',
  'En-Suite Staff Quarters (BQ)',
  'Smart Home Automation (IoT)',
  'Fitted Designer Kitchen',
  'Gym & Wellness Studio',
  'Private Elevator Access',
  'Rooftop / Waterfront Deck',
  'Dedicated Visitor Parking',
  'Electric Vehicle Charging Bay',
];

export const SHORTLET_AMENITY_PRESETS: string[] = [
  'High-Speed Wi-Fi',
  'Air Conditioning',
  'Smart TV & Streaming',
  'Equipped Kitchen & Cookware',
  'Daily Housekeeping',
  'Self Check-In / Smart Lock',
  'Washer & Dryer',
  '24/7 Backup Power & Inverter',
];

const INFRASTRUCTURE_KEYWORDS = [
  'power',
  'solar',
  'inverter',
  'generator',
  'transformer',
  'substation',
  'water',
  'filtration',
  'borehole',
  'road',
  'drainage',
  'security',
  'biometric',
  'cctv',
  'gated',
  'gatehouse',
  'perimeter',
  'beacon',
  'fiber',
  'topography',
  'frontage',
  'loading bay',
  'parking',
  'elevator',
  'allocation',
];

export function classifyFeatureName(name: string): FeatureCategory {
  const lower = name.trim().toLowerCase();
  if (CORE_INFRASTRUCTURE_PRESETS.some((item) => item.toLowerCase() === lower)) {
    return 'infrastructure';
  }
  if (PROPERTY_AMENITY_PRESETS.some((item) => item.toLowerCase() === lower)) {
    return 'amenity';
  }
  if (INFRASTRUCTURE_KEYWORDS.some((kw) => lower.includes(kw))) {
    return 'infrastructure';
  }
  return 'amenity';
}

export function normalizeFeaturesList(
  features?: PropertyFeatureItem[],
  legacyAmenities: string[] = []
): PropertyFeatureItem[] {
  if (Array.isArray(features) && features.length > 0) {
    const seen = new Set<string>();
    const cleaned: PropertyFeatureItem[] = [];
    for (const item of features) {
      const name = String(item?.name || '').trim();
      if (!name) continue;
      const category: FeatureCategory = item.category === 'infrastructure' ? 'infrastructure' : 'amenity';
      const dedupeKey = `${category}:${name.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      cleaned.push({
        id: String(item.id || `feat_${cleaned.length + 1}`),
        name,
        category,
        description: item.description?.trim() || undefined,
        isCustom: Boolean(item.isCustom),
      });
    }
    return cleaned;
  }

  return (legacyAmenities || [])
    .map((name) => String(name || '').trim())
    .filter(Boolean)
    .map((name, idx) => ({
      id: `feat_legacy_${idx + 1}`,
      name,
      category: classifyFeatureName(name),
      isCustom:
        !CORE_INFRASTRUCTURE_PRESETS.includes(name) &&
        !PROPERTY_AMENITY_PRESETS.includes(name),
    }));
}

export function splitPropertyFeatures(
  features?: PropertyFeatureItem[],
  legacyAmenities: string[] = []
): {
  infrastructure: PropertyFeatureItem[];
  amenities: PropertyFeatureItem[];
} {
  const all = normalizeFeaturesList(features, legacyAmenities);
  return {
    infrastructure: all.filter((f) => f.category === 'infrastructure'),
    amenities: all.filter((f) => f.category === 'amenity'),
  };
}
