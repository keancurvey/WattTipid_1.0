import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell, CheckCheck, CircleCheck, OctagonAlert, PiggyBank, ReceiptText } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { alertText } from '../../lib/alertText.js';
import { agoText } from '../../lib/ago.js';
import { dateOnly, timeOfDay } from '../../lib/format.js';
import { emailBadge, noticeTarget } from '../../lib/notices.js';
import { useClock } from '../home/useClock.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import '../../components/alerts/alerts.css';

const ICONS = { alert: OctagonAlert, budget: PiggyBank, summary: ReceiptText, dataCaughtUp: CircleCheck };

// The notification list behind the bell (D9): newest first, tap opens what it is about and marks it read.
export default function Notifications() {
  const { t } = useTranslation('alerts');
  const store = useStore();
  const alerts = useSelector((s) => s.alerts);
  const slice = useSelector((s) => s.notifications);
  const { now } = useClock(1000);
  const [list, setList] = useState(null);
  const [error, setError] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const rows = await store.actions.notifications();
      if (id === request.current) { setList(rows); setError(false); }
    } catch {
      if (id === request.current) setError(true);
    }
  }, [store]);
  useEffect(() => { load(); }, [load, slice]);
  useEffect(() => () => { request.current += 1; }, []);

  const unread = list ? list.filter((n) => !n.readAt).length : 0;
  return (
    <Page title={t('notices.title')}>
      {list && unread > 0 && (
        <div className="notices-head">
          <p role="status">{t('notices.unread', { count: unread })}</p>
          <Button variant="ghost" icon={CheckCheck} onClick={() => store.markAllNotificationsRead()}>{t('notices.markAll')}</Button>
        </div>
      )}
      {error && !list ? (
        <Banner variant="alert" action={<Button variant="ghost" onClick={load}>{t('retry')}</Button>}>{t('notices.error')}</Banner>
      ) : !list ? (
        <div aria-busy="true"><Card><Skeleton lines={3} /></Card></div>
      ) : list.length === 0 ? (
        <Card><EmptyState art="bell" title={t('notices.emptyTitle')} text={t('notices.emptyText')} /></Card>
      ) : (
        <ul className="notices">
          {list.map((n) => <li key={n.id}><Notice n={n} alert={alerts.find((a) => a.id === n.params.alertId)} now={now} onOpen={() => store.markNotificationRead(n.id)} /></li>)}
        </ul>
      )}
    </Page>
  );
}

function Notice({ n, alert, now, onOpen }) {
  const { t, i18n } = useTranslation('alerts');
  const lng = i18n.language;
  const Icon = ICONS[n.kind] ?? Bell;
  const email = emailBadge(n);
  const p = n.params;
  let title;
  let body;
  let estimate = false;
  if (n.kind === 'alert') {
    title = t(p.escalated ? 'notices.alertRose' : 'notices.alertNew', { type: t(`type.${p.type}`), severity: t(`common:status.${p.severity}`) });
    body = alert ? alertText(t, alert, lng).explanation : null;
  } else if (n.kind === 'budget') {
    title = t('notices.budgetTitle');
    body = t('notices.budgetText', { pct: Math.round(p.ratio * 100) });
    estimate = true;
  } else if (n.kind === 'summary') {
    title = t('notices.summaryTitle');
    body = t('notices.summaryText', { month: new Intl.DateTimeFormat(lng === 'fil' ? 'fil-PH' : 'en-PH', { timeZone: 'Asia/Manila', month: 'long', year: 'numeric' }).format(p.monthStart + 12 * 3600 * 1000) });
    estimate = true;
  } else {
    title = t('notices.caughtUpTitle');
    body = t('notices.caughtUpText', { from: timeOfDay(p.from, lng), to: timeOfDay(p.to, lng) });
  }
  const unread = !n.readAt;
  return (
    <Card as={Link} to={noticeTarget(n)} interactive className={`notice${unread ? ' notice--unread' : ''}`} onClick={onOpen}>
      <Icon className="notice__icon" aria-hidden="true" />
      <div className="notice__body">
        <p className="notice__title">{unread && <span className="notice__new">{t('notices.unreadMark')}</span>}{title}</p>
        {body && <p>{body}</p>}
        {estimate && <p className="notice__note">{t('common:bill.estimate')}</p>}
        <div className="notice__meta">
          <span>{agoText(t, Math.max(0, now - n.createdAt))}</span>
          {email && (
            <Badge variant={email.variant}>
              {t(`notices.email.${email.key}`, { time: email.ts ? timeOfDay(email.ts, lng) : '' })}
            </Badge>
          )}
        </div>
      </div>
    </Card>
  );
}
