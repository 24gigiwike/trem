export interface TestimonialItem {
  id: string;
  name: string;
  role: string;
  organization?: string;
  quote: string;
  approved: boolean;
}

/**
 * Approved customer, vendor, and agency testimonials displayed on the homepage.
 *
 * Add verified, approved entries here when available:
 * {
 *   id: 'testimonial-1',
 *   name: 'Full Name',
 *   role: 'Property Buyer / Verified Vendor / Partner Agency',
 *   organization: 'Optional Company or City',
 *   quote: 'Exact approved quote from the user.',
 *   approved: true,
 * }
 */
export const APPROVED_TESTIMONIALS: TestimonialItem[] = [];
