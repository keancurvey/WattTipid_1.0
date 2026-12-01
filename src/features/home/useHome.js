import { useCallback, useEffect, useRef, useState } from 'react';
import { MIN } from '../../lib/time.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';

// Home's data comes from the store's API-shaped actions (summary, devices_list, alerts, savings, readings). The first load shows
// a skeleton; after that the same calls run again, quietly, whenever something Home shows changes: at each upload of the unit
// (so values move within 10 seconds, spec Section 9), on a Wi-Fi or gap change, an alert change, or a change of the connection.
export function useHome(estId, minutes) {
  const store = useStore();
  const trigger = useSelector((s) => {
    const d = s.devices.find((x) => x.establishmentId === estId);
    const e = s.establishments.find((x) => x.id === estId);
    const gaps = s.gaps.filter((g) => g.deviceId === d?.id).map((g) => `${g.id}:${g.to}:${g.filledAt}`).join(',');
    const alerts = s.alerts.filter((a) => a.establishmentId === estId).map((a) => `${a.id}:${a.status}:${a.severity}:${a.updatedAt}`).join(',');
    const caught = s.notifications.filter((n) => n.establishmentId === estId && n.kind === 'dataCaughtUp').length;
    return [d?.id, d?.lastAcceptedTs, d?.wifi, d?.sd, e?.dataStart, e?.tariff, e?.budget, gaps, alerts, caught, s.prefs.connection, s.meta.dataVersion, s.meta.seededAt].join('|');
  });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const to = store.dataNow();
      const from = to - minutes * MIN;
      const [summary, devices, alerts, savings, rows] = await Promise.all([
        store.actions.summary(estId),
        store.actions.devices_list(),
        store.actions.alerts({ estId }),
        store.actions.savings(estId),
        store.actions.readings({ estId, from, to, resolution: '1min', expected: true }),
      ]);
      if (id !== request.current) return;
      setData({ summary, unit: devices.find((d) => d.establishmentId === estId) ?? null, alerts, savings, rows, from, to });
      setError(null);
    } catch (e) {
      if (id === request.current) setError(e);
    }
  }, [store, estId, minutes]);

  useEffect(() => { load(); }, [load, trigger]);
  useEffect(() => () => { request.current += 1; }, []);
  return { data, error, retry: load };
}
