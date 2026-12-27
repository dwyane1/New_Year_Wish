import { useEffect, useState } from 'react';

function readViewport() {
  if (typeof window === 'undefined') {
    return {
      width: 1280,
      height: 720,
      aspect: 16 / 9,
      isMobile: false,
      isPortrait: false,
      isCompact: false,
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const aspect = height > 0 ? width / height : 16 / 9;
  const isPortrait = height > width;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const isMobile = width < 768 || (coarse && width < 1024);
  const isCompact = width < 520;

  return { width, height, aspect, isMobile, isPortrait, isCompact };
}

export function useViewport() {
  const [vp, setVp] = useState(readViewport);

  useEffect(() => {
    const update = () => setVp(readViewport());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return vp;
}

export function getResponsiveFov(aspect) {
  if (aspect >= 1.4) return 56; // Widescreen PC
  if (aspect >= 1.0) return 60 + (1.4 - aspect) * 14; // Narrow laptop / tablet landscape
  // Portrait phone: boost vertical FOV so horizontal framing keeps moon, text, lanterns & girl visible!
  return Math.min(82, 65 + (1.0 - aspect) * 34);
}
