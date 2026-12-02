import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Lightbulb } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import AlertActions from '../../components/alerts/AlertActions.jsx';
import LoadChart from '../../components/charts/LoadChart.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Reading from '../../components/ui/Reading.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { alertText } from '../../lib/alertText.js';
import { buildLoadChart, chartWindow } from '../../lib/chartModel.js';
import { dateTime, kwh as fmtKwh, peso, watts } from '../../lib/format.js';
import { useView } from '../../lib/viewPaths.jsx';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import '../../components/alerts/alerts.css';

export default function AlertDetail() {
  const { id } = useParams();
  const view = useView();
  const { t } = useTranslation('alerts');
  const store = useStore();
  const trigger = useSelector((s) => {
    const a = s.alerts.find((x) => x.id === id);
    return [a?.status, a?.severity, a?.updatedAt, a?.syncState, a?.feedback, s.prefs.connection, s.meta.dataVersion, s.meta.seededAt].join('|');
  });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const n = ++request.current;
    try {
      const alert = await store.actions.alert(id);
      const win = chartWindow(alert, store.dataNow());
      const rows = await store.actions.readings({ estId: alert.establishmentId, from: win.from, to: win.to, resolution: win.resolution, expected: true });
      if (n === request.current) { setData({ alert, rows, win, now: store.dataNow() }); setError(null); }
    } catch (e) {
      if (n === request.current) setError(e);
    }
  }, [store, id]);
  useEffect(() => { setData(null); }, [id]);
  useEffect(() => { load(); }, [load, trigger]);
  useEffect(() => () => { request.current += 1; }, []);

  if (error && !data) {
    const missing = ['not_found', 'forbidden'].includes(error.code);
    return (
      <Page title={t('detail.title')}>
        {missing ? (
          <Card><EmptyState art="bell" title={t('detail.notFoundTitle')} text={t('detail.notFoundText')} action={<Button as={Link} to={view.alerts} icon={ArrowLeft}>{t('detail.back')}</Button>} /></Card>
        ) : (
          <Banner variant="alert" action={<Button variant="ghost" onClick={load}>{t('retry')}</Button>}>{t('detail.error')}</Banner>
        )}
      </Page>
    );
  }
  if (!data) {
    return <Page title={t('detail.title')}><div aria-busy="true"><Card><Skeleton lines={3} /><Skeleton variant="block" /></Card></div></Page>;
  }
  return <Detail data={data} />;
}

function Detail({ data }) {
  const { alert, rows, win, now } = data;
  const view = useView();
  const { t, i18n } = useTranslation('alerts');
  const lng = i18n.language;
  const text = alertText(t, alert, lng);
  const chart = useMemo(() => buildLoadChart({ rows, alerts: [alert], from: win.from, to: win.to }), [rows, alert, win]);
  const open = alert.ongoing && alert.status !== 'resolved';
  const summary = chart.latestW == null
    ? t('detail.chartNone')
    : [
      t('detail.chartSummary', { min: watts(chart.minW, lng), max: watts(chart.maxW, lng) }),
      open ? t('detail.lossOngoing', { start: dateTime(alert.startTs, lng) }) : t('detail.lossPeriod', { start: dateTime(alert.startTs, lng), end: dateTime(alert.endTs, lng) }),
    ].join(' ');

  return (
    <Page title={text.typeName} level={view.embedded ? 2 : 1}>
      <Link to={view.alerts} className="alert-detail__back"><ArrowLeft aria-hidden="true" />{t('detail.back')}</Link>
      <div className="alert-detail">
        <div className="alert-detail__col">
          <Card className="alert-detail__main">
            <div className="alert-card__chips">
              <Badge variant={alert.severity} />
              <Badge variant={alert.status} />
              {alert.syncState === 'queued' && <Badge variant="queued">{t('common:offline.queuedBadge')}</Badge>}
            </div>
            <p className="alert-detail__explain">{text.explanation}</p>
            {alert.lossKwh > 0 && (
              <div className="alert-detail__loss">
                <p className="alert-detail__loss-label">{t('detail.lossLabel')}</p>
                <div className="alert-detail__loss-values">
                  <Reading label={t('detail.kwhLabel')} value={fmtKwh(alert.lossKwh, 2, lng)} unit={t('detail.kwh')} />
                  <Reading label={t('detail.phpLabel')} value={peso(alert.lossPhp, lng)} />
                </div>
                <p className="alert-detail__note">{t('detail.lossNote', { tariff: peso(alert.tariff, lng) })}</p>
              </div>
            )}
            <div className="alert-detail__action">
              <h2 className="alert-detail__title"><Lightbulb aria-hidden="true" />{t('detail.actionTitle')}</h2>
              <p>{text.action}</p>
            </div>
          </Card>
          <Card className="alert-detail__chart" aria-labelledby="chart-title">
            <h2 id="chart-title" className="alert-detail__title">{t('detail.chartTitle')}</h2>
            <LoadChart model={chart} summary={summary} axis={win.axis} />
          </Card>
        </div>
        <div className="alert-detail__col">
          {!view.readOnly && <AlertActions alert={alert} now={now} />}
          <Timeline alert={alert} />
        </div>
      </div>
    </Page>
  );
}

function Timeline({ alert }) {
  const { t, i18n } = useTranslation('alerts');
  const lng = i18n.language;
  return (
    <Card aria-labelledby="timeline-title">
      <h2 id="timeline-title" className="alert-detail__title">{t('timeline.title')}</h2>
      <ol className="alert-timeline">
        {alert.timeline.map((e) => (
          <li key={`${e.status}-${e.ts}`} className="alert-timeline__item">
            <Badge variant={e.status} />
            <span className="alert-timeline__time">{dateTime(e.ts, lng)}</span>
            {e.status === 'resolved' && alert.resolveNote && <span className="alert-timeline__note">{t('timeline.note', { note: alert.resolveNote })}</span>}
          </li>
        ))}
      </ol>
    </Card>
  );
}
