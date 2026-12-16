import { motion } from 'motion/react';
import { MessageSquareQuote } from 'lucide-react';
import { APPROVED_TESTIMONIALS, type TestimonialItem } from '../shared/testimonials';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TestimonialsSection({
  testimonials = APPROVED_TESTIMONIALS,
}: {
  testimonials?: TestimonialItem[];
}) {
  const visibleTestimonials = testimonials.filter((item) => item.approved);

  return (
    <motion.section
      id="home-reviews"
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="max-w-[1320px] mx-auto px-4 sm:px-6 pt-16"
    >
      <div className="border-t border-[#DCE3F0] pt-12">
        <div className="max-w-2xl mb-7">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B3688]">
            Marketplace Experiences
          </span>
          <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0B1B48] mt-1">
            What People Are Saying
          </h2>
          <p className="text-sm text-[#5A6782] mt-1.5">
            First-hand experiences from property seekers, independent vendors, and real estate agencies using The Real Estate Marketplace.
          </p>
        </div>

        {visibleTestimonials.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleTestimonials.map((item) => (
              <article
                key={item.id}
                className="bg-white rounded-lg border border-[#DCE3F0] p-5 flex flex-col justify-between"
              >
                <p className="text-sm text-[#334155] leading-relaxed">&ldquo;{item.quote}&rdquo;</p>
                <div className="mt-5 pt-3 border-t border-[#DCE3F0] flex items-center gap-3">
                  <div className="w-9 h-9 rounded-md bg-[#0B1B48] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                    {getInitials(item.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-bold text-xs text-[#0B1B48] truncate">{item.name}</div>
                    <div className="text-[11px] text-[#5A6782] truncate">
                      {item.role}
                      {item.organization ? ` · ${item.organization}` : ''}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-lg border border-[#DCE3F0] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="w-10 h-10 rounded-md bg-[#EEF2FA] text-[#1B3688] flex items-center justify-center shrink-0">
              <MessageSquareQuote className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-[#0B1B48]">
                Approved Client & Partner Feedback Coming Soon
              </h3>
              <p className="text-xs sm:text-sm text-[#5A6782] mt-1 leading-relaxed max-w-2xl">
                We only publish verified, approved feedback from buyers, vendors, and partner agencies who have completed transactions or listings on TREMP.
              </p>
            </div>
          </div>
        )}
      </div>
    </motion.section>
  );
}
