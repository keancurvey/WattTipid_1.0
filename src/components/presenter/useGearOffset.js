import { useEffect } from 'react';

// A screen with a bottom-anchored bar (a sticky save bar, a wizard footer) reports its height here so the gear lifts above it.
export function useGearOffset(px) {
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--gear-offset', `${px}px`);
    return () => root.style.setProperty('--gear-offset', '0px');
  }, [px]);
}
