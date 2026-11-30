import { useEffect, useState } from 'react';

// Whole seconds left until `until` (a time in ms), counting down while the screen is open; 0 when there is no wait.
// The value is worked out on every render, so it is right on the very render in which `until` is set.
export function useCountdown(until) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!until) return undefined;
    const id = setInterval(() => {
      setTick((n) => n + 1);
      if (Date.now() >= until) clearInterval(id);
    }, 500);
    return () => clearInterval(id);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
}
