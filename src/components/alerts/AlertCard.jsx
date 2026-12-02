import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BellOff } from 'lucide-react';
import Badge from '../ui/Badge.jsx';
import Card from '../ui/Card.jsx';
import { alertText } from '../../lib/alertText.js';
import { dateTime, kwh as fmtKwh, peso } from '../../lib/format.js';
import { useView } from '../../lib/viewPaths.jsx';
import './alerts.css';

// One alert in a list: type, severity and status badges, start and end, estimated kWh and pesos (spec D7).
export default function AlertCard({ alert, now }) {
  const { t, i18n } = useTranslation('alerts');
  const lng = i18n.language;
  const view = useView();
  const text = alertText(t, alert, lng);
  const snoozed = alert.snoozedUntil != null && alert.snoozedUntil > now && alert.status !== 'resolved';
  return (
    <Card as={Link} to={`${view.alerts}/${alert.id}`} interactive className="alert-card">
      <div className="alert-card__chips">
        <Badge variant={alert.severity} />
        <Badge variant={alert.status} />
        {alert.syncState === 'queued' && <Badge variant="queued">{t('common:offline.queuedBadge')}</Badge>}
      </div>
      <h2 className="alert-card__type">{text.typeName}</h2>
      <p>{text.explanation}</p>
      <p className="alert-card__meta">
        {alert.ongoing && alert.status !== 'resolved'
          ? t('card.since', { start: dateTime(alert.startTs, lng) })
          : t('card.period', { start: dateTime(alert.startTs, lng), end: dateTime(alert.endTs, lng) })}
      </p>
      {alert.lossKwh > 0 && (
        <p className="alert-card__loss">{t('card.loss', { kwh: fmtKwh(alert.lossKwh, 1, lng), php: peso(alert.lossPhp, lng) })}</p>
      )}
      {snoozed && (
        <p className="alert-card__snooze"><BellOff aria-hidden="true" />{t('card.snoozedUntil', { time: dateTime(alert.snoozedUntil, lng) })}</p>
      )}
    </Card>
  );
}
