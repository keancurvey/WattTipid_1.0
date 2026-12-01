import { useEffect, useState } from 'react';
import { useStore } from '../../store/StoreProvider.jsx';

// `now` is the real clock (it drives "Updated n s ago"); `dataNow` is the time the app's data is as of, which stands still while
// the phone is offline (store.dataNow). Both tick once a second.
export function useClock(ms = 1000) {
  const store = useStore();
  const read = () => ({ now: store.now(), dataNow: store.dataNow() });
  const [clock, setClock] = useState(read);
  useEffect(() => {
    const id = setInterval(() => setClock(read()), ms);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, ms]);
  return clock;
}
