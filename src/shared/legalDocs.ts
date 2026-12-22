import type { LegalDocStatus, LegalTitleDocType } from './types';

export interface LegalTitleDocCategory {
  value: LegalTitleDocType;
  label: string;
  shortLabel: string;
  description: string;
}

export const LEGAL_TITLE_DOC_CATEGORIES: LegalTitleDocCategory[] = [
  {
    value: 'deed_of_conveyance',
    label: 'Deed of Conveyance',
    shortLabel: 'Deed of Conveyance',
    description: 'Legal instrument transferring ownership interest in the property from seller to buyer.',
  },
  {
    value: 'power_of_attorney',
    label: 'Power of Attorney',
    shortLabel: 'Power of Attorney',
    description: 'Executed authority authorizing a representative to manage, lease, or transfer the property.',
  },
  {
    value: 'certificate_of_occupancy',
    label: 'Certificate of Occupancy (C of O)',
    shortLabel: 'C of O',
    description: 'Government-issued certificate granting statutory right of occupancy over the land or property.',
  },
  {
    value: 'governors_consent',
    label: "Governor's Consent",
    shortLabel: "Governor's Consent",
    description: 'Official state consent endorsing the transfer or assignment of an existing statutory title.',
  },
  {
    value: 'government_gazette',
    label: 'Government Gazette',
    shortLabel: 'Government Gazette',
    description: 'Official government publication confirming land excision or allocation release.',
  },
  {
    value: 'registered_survey_plan',
    label: 'Registered Survey Plan',
    shortLabel: 'Registered Survey Plan',
    description: 'Official survey drawing showing exact boundaries, beacons, and lodgement with the Surveyor General.',
  },
];

/**
 * Configurable mandatory legal title document types.
 * Empty by default so vendors are NOT forced to upload all six documents —
 * they submit whichever legal title documents apply to their property.
 */
export const REQUIRED_LEGAL_DOC_TYPES: LegalTitleDocType[] = [];

export const ALLOWED_LEGAL_DOC_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
] as const;

export const MAX_LEGAL_DOC_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB

export interface LegalDocStatusMeta {
  status: LegalDocStatus;
  label: string;
  badgeClass: string;
  description: string;
}

export const LEGAL_DOC_STATUS_META: Record<LegalDocStatus, LegalDocStatusMeta> = {
  not_submitted: {
    status: 'not_submitted',
    label: 'Not submitted',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
    description: 'No legal title documents have been uploaded for this property yet.',
  },
  documents_uploaded: {
    status: 'documents_uploaded',
    label: 'Documents uploaded',
    badgeClass: 'bg-[#EEF2FA] text-[#1B3688] border border-[#1B3688]/25',
    description: 'Files are uploaded privately and awaiting submission for review. They are not yet verified.',
  },
  awaiting_review: {
    status: 'awaiting_review',
    label: 'Awaiting review',
    badgeClass: 'bg-[#FEF9C3] text-[#854D0E] border border-[#E8C547]',
    description: 'Documentation has been queued for manual review by the TREMP team.',
  },
  under_review: {
    status: 'under_review',
    label: 'Under review',
    badgeClass: 'bg-[#EEF2FA] text-[#1B3688] border border-[#1B3688]/25',
    description: 'An authorized TREMP reviewer is examining your submitted title documents.',
  },
  additional_documents_required: {
    status: 'additional_documents_required',
    label: 'Additional documents required',
    badgeClass: 'bg-amber-50 text-amber-800 border border-amber-300',
    description: 'Please upload clearer scans or additional supporting title documentation.',
  },
  approved: {
    status: 'approved',
    label: 'Approved',
    badgeClass: 'bg-[#DCFCE7] text-[#15803D] border border-[#16A34A]/25',
    description: 'Submitted property legal documentation has been manually reviewed and approved.',
  },
  rejected: {
    status: 'rejected',
    label: 'Rejected',
    badgeClass: 'bg-red-50 text-red-700 border border-red-200',
    description: 'Submitted documentation could not be approved. Review the reviewer note and re-upload.',
  },
};

export function getLegalDocStatusMeta(status?: string | null): LegalDocStatusMeta {
  const key = String(status || 'not_submitted') as LegalDocStatus;
  return LEGAL_DOC_STATUS_META[key] || LEGAL_DOC_STATUS_META.not_submitted;
}

export function getLegalTitleCategoryLabel(docType: string): string {
  const match = LEGAL_TITLE_DOC_CATEGORIES.find((c) => c.value === docType);
  return match ? match.label : docType;
}
