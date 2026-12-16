import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { TREMP_LOGO_URL } from '../shared/commercial';

interface SplashScreenProps {
  ready?: boolean;
  onComplete?: () => void;
}

export function SplashScreen({ ready = true, onComplete }: SplashScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [visible, setVisible] = useState(true);
  const [minDurationDone, setMinDurationDone] = useState(false);
  const [logoLoaded, setLogoLoaded] = useState(false);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLogoLoaded(true);
    }
  }, []);

  useEffect(() => {
    const minDelayMs = prefersReducedMotion ? 160 : 500;
    const minTimer = window.setTimeout(() => {
      setMinDurationDone(true);
    }, minDelayMs);

    // Hard safety cap so slow networks never delay entry into TREMP
    const maxTimer = window.setTimeout(() => {
      setVisible(false);
    }, 1050);

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (logoError) {
      setVisible(false);
      return;
    }
    if (ready && minDurationDone && logoLoaded) {
      setVisible(false);
    }
  }, [ready, minDurationDone, logoLoaded, logoError]);

  return (
    <AnimatePresence onExitComplete={onComplete}>
      {visible && (
        <motion.div
          key="tremp-splash"
          data-testid="tremp-splash-screen"
          aria-busy="true"
          aria-label="Loading TREMP"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            pointerEvents: 'none',
            transition: {
              duration: prefersReducedMotion ? 0.08 : 0.28,
              ease: [0.16, 1, 0.3, 1],
            },
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#FFFFFF] select-none"
        >
          {!logoError && (
            <motion.img
              ref={imgRef}
              src={TREMP_LOGO_URL}
              alt="TREMP"
              referrerPolicy="no-referrer"
              decoding="async"
              fetchPriority="high"
              onLoad={() => setLogoLoaded(true)}
              onError={() => setLogoError(true)}
              initial={
                prefersReducedMotion
                  ? { opacity: 1, scale: 1 }
                  : { opacity: 0, scale: 0.96 }
              }
              animate={{
                opacity: logoLoaded ? 1 : 0,
                scale: 1,
              }}
              transition={{
                duration: prefersReducedMotion ? 0.01 : 0.36,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="w-28 sm:w-36 md:w-44 h-auto max-w-[60vw] max-h-[32vh] object-contain"
            />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
