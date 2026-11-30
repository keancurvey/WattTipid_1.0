import { useEffect } from 'react';

// After a failed submit, move focus to the first field with an error. `tick` goes up by one on each failed submit.
export function useFocusFirstError(formRef, tick) {
  useEffect(() => {
    if (tick > 0) formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
  }, [formRef, tick]);
}
