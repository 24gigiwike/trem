import type { VerificationStatus } from './types';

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
  unverified: {
    status: 'unverified',
    label: 'Unverified',
    shortLabel: 'Unverified',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
    darkBadgeClass: 'bg-white/15 text-slate-200 border border-white/20',
    description: 'Identity and business accreditation documents have not yet been submitted.',
    actionLabel: 'Start KYC Verification',
  },
  pending: {
    status: 'pending',
    label: 'Pending Verification',
    shortLabel: 'Pending',
    badgeClass: 'bg-[#FEF9C3] text-[#854D0E] border border-[#E8C547]',
    darkBadgeClass: 'bg-[#E8C547]/20 text-[#E8C547] border border-[#E8C547]/40',
    description: 'KYC documents have been submitted and are queued for compliance screening.',
    actionLabel: 'View / Update KYC',
  },
  under_review: {
    status: 'under_review',
    label: 'Under Review',
    shortLabel: 'Under Review',
    badgeClass: 'bg-[#EEF2FA] text-[#1B3688] border border-[#1B3688]/25',
    darkBadgeClass: 'bg-blue-400/20 text-blue-200 border border-blue-300/30',
    description: 'Submitted corporate and identity records are currently under active compliance audit.',
    actionLabel: 'Review in Progress',
  },
  verified: {
    status: 'verified',
    label: 'Verified',
    shortLabel: 'Verified',
    badgeClass: 'bg-[#DCFCE7] text-[#15803D] border border-[#16A34A]/25',
    darkBadgeClass: 'bg-[#16A34A]/25 text-[#4ADE80] border border-[#4ADE80]/30',
    description: 'Identity and regulatory credentials have been verified for marketplace publishing.',
    actionLabel: 'View Accreditation',
  },
  rejected: {
    status: 'rejected',
    label: 'Rejected · Action Required',
    shortLabel: 'Rejected',
    badgeClass: 'bg-red-50 text-red-700 border border-red-200',
    darkBadgeClass: 'bg-red-500/20 text-red-200 border border-red-400/40',
    description: 'Verification requires updated documents or clarification before approval.',
    actionLabel: 'Resubmit KYC Documents',
  },
};

export function normalizeVerificationStatus(status: unknown): VerificationStatus {
  const value = String(status || '').trim().toLowerCase();
  if (
    value === 'unverified' ||
    value === 'pending' ||
    value === 'under_review' ||
    value === 'verified' ||
    value === 'rejected'
  ) {
    return value;
  }
  return 'unverified';
}

export function getVerificationMeta(status: unknown): VerificationStatusMeta {
  return VERIFICATION_STATUS_META[normalizeVerificationStatus(status)];
}
