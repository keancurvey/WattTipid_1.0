import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../components/ui/Toast.jsx';
import { useStore } from '../../store/StoreProvider.jsx';

// One save of a Settings card: runs the store action, keeps busy, the field errors and a general error, and tells the owner what
// happened. Field error codes come from the store (StoreError.details.fields); `message(field, code)` turns each into text.
// A change made while the phone is offline applies at once and waits to sync (assumption 17): the toast says so.
export function useSave(message) {
  const { t } = useTranslation('settings');
  const store = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [tick, setTick] = useState(0);
  const latest = useRef(message);
  latest.current = message;

  const run = useCallback(async (action, { done = 'saved' } = {}) => {
    if (busy) return null;
    setBusy(true);
    setFormError(null);
    setErrors({});
    try {
      const result = await action();
      toast.show(t(store.getState().prefs.connection === 'offline' && done === 'saved' ? 'savedOffline' : done), 'normal');
      return result ?? true;
    } catch (err) {
      if (err.details?.fields) {
        setErrors(Object.fromEntries(Object.entries(err.details.fields).map(([f, code]) => [f, latest.current(f, code)])));
        setTick((n) => n + 1);
      } else setFormError(err.code === 'offline' ? 'offline' : 'generic');
      return null;
    } finally {
      setBusy(false);
    }
  }, [busy, store, t, toast]);

  const fail = useCallback((fields) => {
    setErrors(Object.fromEntries(Object.entries(fields).map(([f, code]) => [f, latest.current(f, code)])));
    setFormError(null);
    setTick((n) => n + 1);
  }, []);
  return { busy, errors, formError, tick, run, fail, clear: () => { setErrors({}); setFormError(null); } };
}
