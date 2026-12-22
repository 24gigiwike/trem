export type UserRole =
  | 'seeker'
  | 'owner'
  | 'estate_agent'
  | 'developer'
  | 'vendor'
  | 'agency'
  | 'admin';

export type PublicAccountRole = 'seeker' | 'owner' | 'estate_agent' | 'developer';

export function isVendorRole(role: string | undefined | null): boolean {
  return (
    role === 'owner' ||
    role === 'estate_agent' ||
    role === 'developer' ||
    role === 'vendor' ||
    role === 'agency'
  );
}

export function isCompanyVerificationEligible(role: string | undefined | null): boolean {
  return role === 'estate_agent' || role === 'developer' || role === 'agency';
}

export function getAccountTypeLabel(role: string | undefined | null): string {
  switch (role) {
    case 'seeker':
      return 'Property Seeker';
    case 'owner':
      return 'Owner';
    case 'estate_agent':
      return 'Estate Agent';
    case 'developer':
      return 'Developer';
    case 'agency':
      return 'Estate Agent / Agency';
    case 'vendor':
      return 'Owner / Vendor';
    case 'admin':
      return 'Administrator';
    default:
      return 'Member';
  }
}

export type PropertyCategory = 'residential' | 'commercial' | 'land_banking' | 'buy_build';
export type PropertyPurpose = 'buy' | 'rent' | 'shortlet' | 'lease' | 'land_banking' | 'buy_build' | 'jv';
export type PropertyStatus = 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended' | 'sold';

export type VerificationStatus =
  | 'not_started'
  | 'identity_required'
  | 'profile_incomplete'
  | 'awaiting_documents'
  | 'submitted'
  | 'under_review'
  | 'additional_info_required'
  | 'approved'
  | 'rejected';

export type IdentityVerificationStatus =
  | 'not_started'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected';

export type WebsiteProvisionStatus = 'not_requested' | 'pending_provisioning' | 'provisioned';

export type FeatureCategory = 'infrastructure' | 'amenity';

export interface PropertyFeatureItem {
  id: string;
  name: string;
  category: FeatureCategory;
  description?: string;
  isCustom?: boolean;
}

export interface UserAccount {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: UserRole;
  avatarUrl?: string;
  onboardingStep?: number;
  onboardingCompleted?: boolean;
  status: 'active' | 'suspended';
  emailVerified: boolean;
  createdAt: string;
}

export interface VendorProfile {
  id: string;
  userId: string;
  entityType: 'owner' | 'estate_agent' | 'developer' | 'vendor' | 'agency';
  businessName: string;
  slug: string;
  representativeName: string;
  representativeRole: string;
  businessEmail?: string;
  businessPhone?: string;
  rcNumber: string;
  tinNumber: string;
  scumlNumber: string;
  redanNumber: string;
  lasreraLicense: string;
  address: string;
  abujaAddress: string;
  city: string;
  state: string;
  country?: string;
  bio: string;
  logoUrl: string;
  verificationStatus: VerificationStatus;
  verificationNotes: string;
  verificationProvider?: string;
  verificationReference?: string;
  verificationUpdatedAt?: string;
  identityStatus?: IdentityVerificationStatus;
  identityNotes?: string;
  companyLocked?: boolean;
  websiteStatus?: WebsiteProvisionStatus;
  websiteUrl?: string;
  onboardingStep?: number;
  onboardingCompleted?: boolean;
  addressDocType?: string;
  avgResponseTime: string;
  memberSince: string;
  rating: number;
  reviewCount: number;
  createdAt: string;
}

export interface AgencyTeamMember {
  id: string;
  vendorId: string;
  fullName: string;
  title: string;
  credentials: string;
  bio: string;
  avatarUrl: string;
  phone: string;
  email: string;
}

export interface KycDocument {
  id: string;
  vendorId: string;
  docType:
    | 'representative_id'
    | 'company_reg'
    | 'proof_of_address'
    | 'cac_cert'
    | 'cac_form_1_1'
    | 'scuml_cert'
    | 'other';
  docLabel: string;
  fileName: string;
  fileUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewerNote: string;
  createdAt: string;
}

export type LegalTitleDocType =
  | 'deed_of_conveyance'
  | 'power_of_attorney'
  | 'certificate_of_occupancy'
  | 'governors_consent'
  | 'government_gazette'
  | 'registered_survey_plan';

export type LegalDocStatus =
  | 'not_submitted'
  | 'documents_uploaded'
  | 'awaiting_review'
  | 'under_review'
  | 'additional_documents_required'
  | 'approved'
  | 'rejected';

export interface PropertyLegalDocument {
  id: string;
  propertyId: string;
  vendorId: string;
  docType: LegalTitleDocType;
  docLabel: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
  fileUrl?: string;
  status: LegalDocStatus;
  reviewerNote?: string;
  createdAt: string;
}

export interface ShortletDetails {
  ratePeriod: 'night' | 'week' | 'month';
  weeklyRateNgn?: number;
  monthlyRateNgn?: number;
  maxGuests: number;
  minStayNights: number;
  checkInTime: string;
  checkOutTime: string;
  availableFrom?: string;
  availableTo?: string;
  availabilityNote?: string;
}

export interface PropertyListing {
  id: string;
  refCode: string;
  vendorId: string;
  vendorName?: string;
  vendorSlug?: string;
  vendorEntityType?: string;
  vendorVerified?: boolean;
  vendorVerificationStatus?: VerificationStatus;
  vendorRating?: number;
  vendorPhone?: string;
  title: string;
  slug: string;
  purpose: PropertyPurpose;
  category: PropertyCategory;
  subcategory: string;
  description: string;
  priceNgn: number;
  priceUnit: string;
  shortletDetails?: ShortletDetails | null;
  address: string;
  buildingNumber?: string;
  corridor: string;
  lga: string;
  city: string;
  state: string;
  country?: string;
  latitude?: number | null;
  longitude?: number | null;
  beaconRef: string;
  bedrooms: number;
  bathrooms: number;
  areaSqm: number;
  garageBays: number;
  yearBuilt: number;
  smartIot: boolean;
  titleDocType: string;
  surveyPlanNo: string;
  bureauFileNo: string;
  legalDocStatus?: LegalDocStatus;
  legalDocNote?: string;
  scumlCleared: boolean;
  walkScore: number;
  amenities: string[];
  features?: PropertyFeatureItem[];
  images: string[];
  videoUrl: string;
  healthScore: number;
  status: PropertyStatus;
  moderationNote: string;
  isFeatured: boolean;
  isPromoted: boolean;
  promotionTier?: string | null;
  promotionStatus?: BoostStatus;
  viewsCount: number;
  inquiriesCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface EnquiryRecord {
  id: string;
  propertyId: string | null;
  propertyTitle?: string;
  propertyRef?: string;
  vendorId: string;
  vendorName?: string;
  seekerId: string | null;
  fullName: string;
  email: string;
  phone: string;
  enquiryType: 'formal' | 'inspection' | 'whatsapp_intent';
  inspectionDate: string;
  inspectionSession: string;
  tourPreference: string;
  purpose: string;
  message: string;
  budgetNote: string;
  status: 'new' | 'responded' | 'scheduled' | 'closed';
  createdAt: string;
}

export type PlanCode = 'basic' | 'standard' | 'premium';

export interface SubscriptionRecord {
  id: string;
  vendorId: string;
  planCode: PlanCode;
  billingMonths: 0 | 1 | 3 | 6 | 12;
  status: 'active' | 'pending_payment' | 'expired' | 'cancelled';
  startsAt: string;
  expiresAt: string | null;
  autoRenew: boolean;
  createdAt: string;
}

export type BoostPackageCode = 'boost_2' | 'boost_3' | 'boost_5' | 'boost_10' | 'boost_20';
export type LegacyPromotionCode = 'promo_1w' | 'promo_2w' | 'promo_1m';
export type PromotionPackageCode = BoostPackageCode | LegacyPromotionCode;

export type BoostStatus =
  | 'not_boosted'
  | 'awaiting_payment'
  | 'active'
  | 'expired'
  | 'payment_failed';

export interface PromotionRecord {
  id: string;
  propertyId: string;
  propertyTitle?: string;
  propertyRef?: string;
  vendorId: string;
  packageCode: PromotionPackageCode;
  status: 'awaiting_payment' | 'pending_payment' | 'active' | 'expired' | 'payment_failed';
  startsAt: string;
  expiresAt: string | null;
  viewsGenerated: number;
  leadsGenerated: number;
  createdAt: string;
}

export type PaymentOrderStatus = 'pending' | 'successful' | 'failed' | 'cancelled' | 'refunded' | 'verified';

export interface PaymentOrder {
  id: string;
  reference: string;
  userId: string;
  vendorId: string;
  orderType: 'subscription' | 'promotion' | 'boost';
  targetId: string;
  paymentMethod: 'card' | 'bank_transfer' | 'test_sandbox';
  subtotalNgn: number;
  discountNgn: number;
  vatNgn: number;
  totalNgn: number;
  status: PaymentOrderStatus;
  createdAt: string;
  verifiedAt: string | null;
}

export interface SupportEnquiry {
  id: string;
  userId: string | null;
  fullName: string;
  email: string;
  phone: string;
  category: 'general' | 'verification' | 'bank_reference' | 'billing' | 'company_update' | 'technical';
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  link: string;
  isRead: boolean;
  createdAt: string;
}
