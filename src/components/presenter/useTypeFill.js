import { useCallback, useEffect, useRef } from 'react';

const STEP_MS = 20;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// The gear's "fill" actions type into a form a few characters at a time, then leave the button for the person to tap.
// fields: [{ value, set, instant? }] are done in order; `instant` fields (a choice, not text) are set at once.
export function useTypeFill() {
  const timer = useRef(null);
  const stop = useCallback(() => {
    clearInterval(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  return useCallback((fields) => {
    stop();
    if (reducedMotion()) {
      fields.forEach((f) => f.set(f.value));
      return;
    }
    const queue = fields.slice();
    let current = null;
    let typed = 0;
    timer.current = setInterval(() => {
      if (!current) {
        current = queue.shift();
        typed = 0;
        if (!current) {
          stop();
          return;
        }
        if (current.instant) {
          current.set(current.value);
          current = null;
          return;
        }
        current.set('');
      }
      typed += 1;
      current.set(current.value.slice(0, typed));
      if (typed >= current.value.length) current = null;
    }, STEP_MS);
  }, [stop]);
}
