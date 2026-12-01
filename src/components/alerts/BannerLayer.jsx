import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { OctagonAlert, X } from 'lucide-react';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { alertText } from '../../lib/alertText.js';
import { bannerQueue, noticeTarget } from '../../lib/notices.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import './alerts.css';

// In-app banner for high-severity alerts (spec D9): slides from the top, stacked, dismisses itself, and a tap opens the alert.
// It sits at the top of the screen, so it never covers the tab bar or the gear. Only alerts raised since the app opened show.
export default function BannerLayer() {
  const { t, i18n } = useTranslation('alerts');
  const store = useStore();
  const navigate = useNavigate();
  const userId = useSelector((s) => s.session?.userId ?? null);
  const notifications = useSelector((s) => s.notifications);
  const alerts = useSelector((s) => s.alerts);
  const since = useRef(store.now() - T.banner.recentMin * 60 * 1000);
  const [hidden, setHidden] = useState(() => new Set());
  const queue = bannerQueue({ notifications, alerts, userId, since: since.current, hidden });
  const key = queue.map((n) => n.id).join('|');

  // Each banner goes away by itself after a while; the bell still lists it as unread.
  useEffect(() => {
    const timers = queue.map((n) => setTimeout(() => setHidden((h) => new Set(h).add(n.id)), T.banner.autoDismissSec * 1000));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!queue.length) return null;
  const open = (n) => {
    store.markNotificationRead(n.id);
    navigate(noticeTarget(n));
  };
  return (
    <div className="banner-layer" aria-live="assertive">
      {queue.map((n) => {
        const alert = alerts.find((a) => a.id === n.params.alertId);
        const text = alert ? alertText(t, alert, i18n.language) : null;
        return (
          <div key={n.id} className="banner-toast" role="alert">
            <button type="button" className="banner-toast__main" onClick={() => open(n)}>
              <OctagonAlert className="banner-toast__icon" aria-hidden="true" />
              <span className="banner-toast__body">
                <span className="banner-toast__title">{t(n.params.escalated ? 'banner.rose' : 'banner.new', { type: t(`type.${n.params.type}`) })}</span>
                {text && <span className="banner-toast__text">{text.explanation}</span>}
              </span>
            </button>
            <button type="button" className="banner-toast__close" onClick={() => setHidden((h) => new Set(h).add(n.id))} aria-label={t('common:actions.dismiss')}>
              <X aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
