import React, { useEffect, useState } from 'react';
import { Check, Copy, Mail, MessageCircle, Share2, X } from 'lucide-react';
import type { PropertyListing } from '../shared/types';

export function getCanonicalPropertyUrl(property: Pick<PropertyListing, 'refCode' | 'id'>): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const slug = encodeURIComponent(property.refCode || property.id);
  return `${origin}/properties/${slug}`;
}

export function buildPropertyShareText(property: Pick<PropertyListing, 'title' | 'description' | 'refCode' | 'id'>): {
  title: string;
  text: string;
  url: string;
  combined: string;
} {
  const url = getCanonicalPropertyUrl(property);
  const title = property.title || 'Property on TREMP';
  const shortDesc = (property.description || '').replace(/\s+/g, ' ').trim();
  const excerpt = shortDesc.length > 140 ? `${shortDesc.slice(0, 137)}...` : shortDesc;
  const line = `Check out this property on TREMP: ${title}`;
  const text = excerpt ? `${line} — ${excerpt}` : line;
  return {
    title,
    text,
    url,
    combined: `${line}\n\n${url}`,
  };
}

async function copyTextToClipboard(value: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below for restricted clipboard permissions / insecure contexts
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

interface PropertyShareButtonProps {
  property: Pick<PropertyListing, 'id' | 'refCode' | 'title' | 'description'>;
  variant?: 'icon' | 'button';
  className?: string;
}

export function PropertyShareButton({
  property,
  variant = 'button',
  className = '',
}: PropertyShareButtonProps) {
  const [open, setOpen] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [shareNote, setShareNote] = useState('');

  const shareData = buildPropertyShareText(property);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleCopyLink = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const ok = await copyTextToClipboard(shareData.url);
    if (ok) {
      setCopyState('copied');
      setShareNote('Property link copied to clipboard.');
      window.setTimeout(() => setCopyState('idle'), 2500);
    } else {
      setCopyState('error');
      setShareNote('Could not copy automatically. Please copy the URL from the box below.');
    }
  };

  const handleShareClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setShareNote('');
    setCopyState('idle');

    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav && typeof nav.share === 'function') {
      try {
        await nav.share({
          title: shareData.title,
          text: shareData.text,
          url: shareData.url,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // Fall through to share sheet modal if native share fails
      }
    }
    setOpen(true);
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareData.combined)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareData.url)}`;
  const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    `Check out this property on TREMP: ${shareData.title}`
  )}&url=${encodeURIComponent(shareData.url)}`;
  const mailUrl = `mailto:?subject=${encodeURIComponent(
    `Property on TREMP: ${shareData.title}`
  )}&body=${encodeURIComponent(shareData.combined)}`;

  return (
    <>
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={handleShareClick}
          title="Share property"
          aria-label={`Share ${shareData.title}`}
          className={
            className ||
            'p-2 rounded-md border border-[#DCE3F0] text-[#0B1B48] hover:bg-[#F4F6FA] transition-colors'
          }
        >
          <Share2 className="w-4 h-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleShareClick}
          aria-label={`Share ${shareData.title}`}
          className={
            className ||
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-[#DCE3F0] text-[#0B1B48] font-semibold hover:bg-[#F4F6FA] transition-colors'
          }
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Share</span>
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 bg-[#071336]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share property"
            className="w-full max-w-md bg-white rounded-lg border border-[#DCE3F0] shadow-xl p-5 sm:p-6 space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#1B3688]">Share Property</span>
                <h3 className="font-display font-bold text-base text-[#0B1B48] line-clamp-2 mt-0.5">
                  {shareData.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close share dialog"
                className="p-1.5 rounded-md text-[#5A6782] hover:bg-[#F4F6FA] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-[#5A6782]">Direct Property Link</label>
              <div className="flex items-stretch gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareData.url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 min-w-0 px-3 py-2 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-xs font-mono text-[#0B1B48]"
                />
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                    copyState === 'copied'
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#0B1B48] hover:bg-[#1B3688] text-white'
                  }`}
                >
                  {copyState === 'copied' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copyState === 'copied' ? 'Copied!' : 'Copy Link'}</span>
                </button>
              </div>
              {shareNote && (
                <p
                  className={`text-xs font-semibold ${
                    copyState === 'error' ? 'text-amber-700' : 'text-[#15803D]'
                  }`}
                >
                  {shareNote}
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-[#DCE3F0]">
              <div className="text-[11px] font-bold text-[#5A6782] mb-2.5">Share via</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-bold">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-md bg-[#DCFCE7] text-[#15803D] hover:bg-[#BBF7D0] transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-md bg-[#EEF2FA] text-[#1B3688] hover:bg-[#DCE3F0] transition-colors"
                >
                  <span>Facebook</span>
                </a>
                <a
                  href={xUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-md bg-[#0B1B48] text-white hover:bg-[#1B3688] transition-colors"
                >
                  <span>X</span>
                </a>
                <a
                  href={mailUrl}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-md bg-[#F4F6FA] border border-[#DCE3F0] text-[#0B1B48] hover:bg-[#EEF2FA] transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
