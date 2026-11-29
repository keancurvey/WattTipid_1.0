import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../ui/Toast.jsx';
import { useSelector } from '../../store/StoreProvider.jsx';

const RANK = { low: 0, medium: 1, high: 2 };

// TEMP: a basic toast for each alert the scenarios create or raise, so the engine can be checked before the alert screens exist.
// Removed in Prompt 5.
export default function ScenarioToasts() {
  const { t } = useTranslation();
  const toast = useToast();
  const alerts = useSelector((s) => s.alerts);
  const seededAt = useSelector((s) => s.meta.seededAt);
  const seen = useRef(null);
  const seenSeed = useRef(null);

  useEffect(() => {
    if (!alerts) return;
    // After Reset data the whole set of alerts is new records, which is not a scenario result.
    if (seenSeed.current !== seededAt) {
      seenSeed.current = seededAt;
      seen.current = null;
    }
    const next = new Map(alerts.map((a) => [a.id, a.severity]));
    if (seen.current) {
      for (const a of alerts) {
        const before = seen.current.get(a.id);
        if (before === undefined || RANK[a.severity] > RANK[before]) {
          toast.show(
            t('presenter:toast.alert', { type: t(`alerts:type.${a.type}`), severity: t(`common:status.${a.severity}`) }),
            a.severity === 'high' ? 'alert' : 'info',
          );
        }
      }
    }
    seen.current = next;
  }, [alerts, seededAt, toast, t]);
  return null;
}
