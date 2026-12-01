import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from '../../store/StoreProvider.jsx';

// Loads a screen's data through the store's actions. `scope` is what the screen is showing (a period, a month): when it changes
// the old data is dropped and the skeleton shows. `trigger` is anything in the store the data depends on: when it changes the
// same call runs again quietly and the old data stays until the new arrives. refreshMs > 0 repeats the call on a timer.
export function useLoad(fetcher, { scope, trigger, refreshMs = 0 }) {
  const [state, setState] = useState({ data: null, error: null });
  const request = useRef(0);
  const latest = useRef(fetcher);
  latest.current = fetcher;

  const run = useCallback(async () => {
    const id = ++request.current;
    try {
      const data = await latest.current();
      if (id === request.current) setState({ data, error: null });
    } catch (error) {
      if (id === request.current) setState((s) => ({ ...s, error }));
    }
  }, []);

  useEffect(() => {
    setState({ data: null, error: null });
    run();
  }, [run, scope]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    run();
  }, [run, trigger]);
  useEffect(() => {
    if (!refreshMs) return undefined;
    const id = setInterval(run, refreshMs);
    return () => clearInterval(id);
  }, [run, refreshMs]);
  useEffect(() => () => { request.current += 1; }, []);
  return { ...state, retry: run };
}

// What in the store changes the numbers of the Usage screens: the data version (special days, injections, tariff), the unit's gaps,
// the connection and, for the live bill, each upload of the unit.
export function useUsageTrigger(estId, { live = false } = {}) {
  return useSelector((s) => {
    const d = s.devices.find((x) => x.establishmentId === estId);
    const e = s.establishments.find((x) => x.id === estId);
    const gaps = s.gaps.filter((g) => g.deviceId === d?.id).map((g) => `${g.id}:${g.to}:${g.filledAt}`).join(',');
    const alerts = s.alerts.filter((a) => a.establishmentId === estId).map((a) => `${a.id}:${a.status}:${a.updatedAt}`).join(',');
    return [d?.id, live ? d?.lastAcceptedTs : '', e?.dataStart, e?.tariff, e?.budget, gaps, alerts, s.prefs.connection, s.meta.dataVersion, s.meta.seededAt].join('|');
  });
}
