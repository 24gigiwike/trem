import type { IdentityVerificationStatus, VerificationStatus } from './types';

export const VERIFICATION_DISCLAIMER =
  "Verification confirms your company's details. Property seekers should always carry out their own checks before paying for any property.";

export const REQUIRED_ADDRESS_DOC_TYPES = [
  {
    value: 'utility_bill',
    label: 'Utility Bill (electricity, water, or waste)',
    maxAge: 'Issued within the last 3 months',
  },
  {
    value: 'bank_statement',
    label: 'Company Bank Statement',
    maxAge: 'Issued within the last 3 months',
  },
  {
    value: 'tax_document',
    label: 'Tax Document (Federal or State)',
    maxAge: 'Issued for the previous tax year',
  },
  {
    value: 'land_use_charge',
    label: 'Land Use Charge Demand Notice / Receipt',
    maxAge: 'Issued within the last 12 months',
  },
  {
    value: 'tenancy_agreement',
    label: 'Signed Tenancy / Lease Agreement',
    maxAge: 'Issued within the last 2 years',
  },
  {
    value: 'bank_reference',
    label: 'Bank Reference Letter',
    maxAge: 'Contact TREMP Support in-app first for reference letter details',
  },
] as const;

export type AddressDocTypeValue = (typeof REQUIRED_ADDRESS_DOC_TYPES)[number]['value'];

export interface VerificationStatusMeta {
  status: VerificationStatus;
  label: string;
  shortLabel: string;
  badgeClass: string;
  darkBadgeClass: string;
  description: string;
  actionLabel: string;
}

export const VERIFICATION_STATUS_META: Record<VerificationStatus, VerificationStatusMeta> = {
  not_started: {
    status: 'not_started',
    label: 'Not Started',
    shortLabel: 'Not Started',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
    darkBadgeClass: 'bg-white/15 text-slate-200 border border-white/20',
    description: 'Begin verification by confirming your identity and business profile details.',
    actionLabel: 'Start Verification',
  },
  identity_required: {
    status: 'identity_required',
    label: 'Identity Verification Required',
    shortLabel: 'ID Required',
    badgeClass: 'bg-[#FEF9C3] text-[#854D0E] border border-[#E8C547]',
    darkBadgeClass: 'bg-[#E8C547]/20 text-[#E8C547] border border-[#E8C547]/40',
    description: 'You must submit and complete identity verification before applying for company verification.',
    actionLabel: 'Verify Identity',
  },
  profile_incomplete: {
    status: 'profile_incomplete',
    label: 'Profile Incomplete',
    shortLabel: 'Incomplete Profile',
    badgeClass: 'bg-[#FEF9C3] text-[#854D0E] border border-[#E8C547]',
    darkBadgeClass: 'bg-[#E8C547]/20 text-[#E8C547] border border-[#E8C547]/40',
    description: 'Add your registered company name and full street address (including house, suite, or shop number).',
    actionLabel: 'Complete Business Profile',
  },
  awaiting_documents: {
    status: 'awaiting_documents',
    label: 'Awaiting Documents',
    shortLabel: 'Awaiting Docs',
    badgeClass: 'bg-[#EEF2FA] text-[#1B3688] border border-[#1B3688]/25',
    darkBadgeClass: 'bg-blue-400/20 text-blue-200 border border-blue-300/30',
    description: 'Upload both color-scanned company registration and proof of business address documents.',
    actionLabel: 'Upload Documents',
  },
  submitted: {
    status: 'submitted',
    label: 'Submitted · Pending Manual Review',
    shortLabel: 'Submitted',
    badgeClass: 'bg-[#FEF9C3] text-[#854D0E] border border-[#E8C547]',
    darkBadgeClass: 'bg-[#E8C547]/20 text-[#E8C547] border border-[#E8C547]/40',
    description: 'Your verification application has been submitted and is queued for manual review by the TREMP team.',
    actionLabel: 'View Application',
  },
  under_review: {
    status: 'under_review',
    label: 'Under Manual Review',
    shortLabel: 'Under Review',
    badgeClass: 'bg-[#EEF2FA] text-[#1B3688] border border-[#1B3688]/25',
    darkBadgeClass: 'bg-blue-400/20 text-blue-200 border border-blue-300/30',
    description: 'Our verification team is manually reviewing your submitted company registration and address proof.',
    actionLabel: 'Review in Progress',
  },
  additional_info_required: {
    status: 'additional_info_required',
    label: 'Additional Info Required',
    shortLabel: 'Action Needed',
    badgeClass: 'bg-amber-50 text-amber-800 border border-amber-300',
    darkBadgeClass: 'bg-amber-400/20 text-amber-200 border border-amber-300/40',
    description: 'Additional clarification or clearer color-scanned documents are needed to finish review.',
    actionLabel: 'Provide Updated Documents',
  },
  approved: {
    status: 'approved',
    label: 'Verified Agent',
    shortLabel: 'Verified',
    badgeClass: 'bg-[#DCFCE7] text-[#15803D] border border-[#16A34A]/25',
    darkBadgeClass: 'bg-[#16A34A]/25 text-[#4ADE80] border border-[#4ADE80]/30',
    description: 'Company registration and business address have been manually verified by TREMP.',
    actionLabel: 'View Verification Status',
  },
  rejected: {
    status: 'rejected',
    label: 'Rejected · Action Required',
    shortLabel: 'Rejected',
    badgeClass: 'bg-red-50 text-red-700 border border-red-200',
    darkBadgeClass: 'bg-red-500/20 text-red-200 border border-red-400/40',
    description: 'Your verification application could not be approved. Review the reviewer note and resubmit.',
    actionLabel: 'Resubmit Application',
  },
};

export function normalizeVerificationStatus(status: unknown): VerificationStatus {
  const value = String(status || '').trim().toLowerCase();
  switch (value) {
    case 'unverified':
    case 'not_started':
      return 'not_started';
    case 'identity_required':
      return 'identity_required';
    case 'profile_incomplete':
      return 'profile_incomplete';
    case 'awaiting_documents':
      return 'awaiting_documents';
    case 'pending':
    case 'submitted':
      return 'submitted';
    case 'under_review':
      return 'under_review';
    case 'additional_info_required':
      return 'additional_info_required';
    case 'verified':
    case 'approved':
      return 'approved';
    case 'rejected':
      return 'rejected';
    default:
      return 'not_started';
  }
}

export function isVerifiedStatus(status: unknown): boolean {
  const norm = normalizeVerificationStatus(status);
  return norm === 'approved';
}

export function getVerificationMeta(status: unknown): VerificationStatusMeta {
  return VERIFICATION_STATUS_META[normalizeVerificationStatus(status)];
}

export function getIdentityStatusLabel(status: IdentityVerificationStatus | string | undefined): string {
  switch (status) {
    case 'approved':
      return 'Identity Verified';
    case 'under_review':
      return 'Under Review';
    case 'submitted':
      return 'Submitted';
    case 'rejected':
      return 'Action Required';
    default:
      return 'Not Started';
  }
}
