import { useTranslation } from 'react-i18next';
import Banner from '../ui/Banner.jsx';
import { timeOfDay } from '../../lib/format.js';
import { useSelector } from '../../store/StoreProvider.jsx';

// The phone is offline (assumption 17): the app shows what it last received and says when, and edits wait to sync.
export default function OfflineBanner() {
  const { t, i18n } = useTranslation();
  const offline = useSelector((s) => s.prefs.connection === 'offline');
  const since = useSelector((s) => s.prefs.offlineSince);
  const waiting = useSelector((s) => s.queue.length);
  if (!offline) return null;
  return (
    <Banner variant="attention" title={t('offline.title')} className="offline-banner">
      {t('offline.text', { time: timeOfDay(since ?? Date.now(), i18n.language) })}
      {waiting > 0 && ` ${t('offline.waiting', { count: waiting })}`}
    </Banner>
  );
}
