import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HardDrive, PiggyBank, Plug, Wifi } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Reading from '../../components/ui/Reading.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import LoadChart from '../../components/charts/LoadChart.jsx';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { agoText } from '../../lib/ago.js';
import { alertText } from '../../lib/alertText.js';
import { buildLoadChart } from '../../lib/chartModel.js';
import { dateTime, kwh as fmtKwh, peso, timeOfDay, watts } from '../../lib/format.js';
import { caughtUpNotice, unitOnline } from '../../lib/status.js';
import { useSelector } from '../../store/StoreProvider.jsx';
import { useClock } from './useClock.js';
import { useHome } from './useHome.js';
import './home.css';

const WIFI = { good: 'normal', weak: 'attention', lost: 'alert' };
const SD = { ok: 'normal', missing: 'alert', full: 'attention' };

export default function Home() {
  const { t } = useTranslation('home');
  const est = useSelector((s) => s.establishments.find((e) => e.ownerId === s.session?.userId) ?? null);
  if (!est) return null;
  return (
    <Page title={t('common:nav.owner.home')}>
      {est.deviceId ? <HomeLive est={est} /> : (
        <Card>
          <EmptyState
            art="plug" title={t('noUnit.title')} text={t('noUnit.text')}
            action={<Button as={Link} to="/pairing" icon={Plug}>{t('noUnit.action')}</Button>}
          />
        </Card>
      )}
    </Page>
  );
}

function HomeLive({ est }) {
  const { t, i18n } = useTranslation('home');
  const lng = i18n.language;
  const [minutes, setMinutes] = useState(T.home.chartMinutesDefault);
  const { data, error, retry } = useHome(est.id, minutes);
  const { now, dataNow } = useClock(1000);
  const userId = useSelector((s) => s.session?.userId);
  const notifications = useSelector((s) => s.notifications);

  const chart = useMemo(() => (data ? buildLoadChart({
    rows: data.rows, alerts: data.alerts, gaps: data.unit?.status?.gapList ?? [], from: data.from, to: data.to,
  }) : null), [data]);

  if (error && !data) {
    return <Banner variant="alert" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('error')}</Banner>;
  }
  if (!data) return <HomeSkeleton />;

  const { summary, unit, alerts, savings } = data;
  const status = unit?.status;
  const online = status ? unitOnline(status.lastSeen, dataNow, T.live.offlineAfterMin) : false;
  const latest = unit?.latest ?? null;
  const learning = summary.learning;
  const notice = caughtUpNotice(notifications, userId, dataNow, T.home.caughtUpNoticeMin);

  const summaryText = chart.latestW == null
    ? t(chart.gapPeriods.length ? 'chart.summaryAllGap' : 'chart.summaryNone')
    : [
      t('chart.summary', { minutes, min: watts(chart.minW, lng), max: watts(chart.maxW, lng), latest: watts(chart.latestW, lng) }),
      chart.lossPeriods.length ? t('chart.summaryLoss') : '',
      chart.gapPeriods.length ? t('chart.summaryGap') : '',
    ].filter(Boolean).join(' ');

  return (
    <div className="home">
      <div className="home__banners">
        {learning.learning && (
          <Banner variant="info" title={learning.daysCollected === 0 ? t('learning.titleDay1') : t('learning.title', { days: learning.daysCollected, min: learning.minDays })}>
            {t('learning.text', { min: learning.minDays, rec: learning.recommendedDays })}
          </Banner>
        )}
        {notice && (
          <Banner variant="normal" title={t('caughtUp.title')}>
            {t('caughtUp.text', { from: timeOfDay(notice.params.from, lng), to: timeOfDay(notice.params.to, lng) })}
          </Banner>
        )}
      </div>

      <div className="home__cols">
      <div className="home__col">
      <Card className="home__live" aria-labelledby="live-title">
        <div className="home__head">
          <h2 id="live-title" className="home__title">{t('live.title')}</h2>
          <div className="home__chips">
            <Badge variant={summary.status}>{t(`common:status.${summary.status}`)}</Badge>
            {learning.learning && <Badge variant="learning" />}
          </div>
        </div>
        {latest ? (
          <>
            <Reading size="lg" label={t('live.power')} value={watts(latest.p, lng)} unit={t('units.w')} />
            <div className="home__grid">
              <Reading label={t('live.voltage')} value={fmtKwh(latest.v, 1, lng)} unit={t('units.v')} />
              <Reading label={t('live.current')} value={fmtKwh(latest.i, 2, lng)} unit={t('units.a')} />
              <Reading label={t('live.pf')} value={fmtKwh(latest.pf, 2, lng)} />
              <Reading label={t('live.frequency')} value={fmtKwh(latest.f, 1, lng)} unit={t('units.hz')} />
              <Reading label={t('live.today')} value={fmtKwh(summary.today.kwh, 1, lng)} unit={t('units.kwh')} />
            </div>
            <p className="home__updated" role="status">
              {t('updated', { ago: agoText(t, Math.max(0, now - latest.ts)) })}
              {!online && ` · ${t('live.offlineNote')}`}
            </p>
          </>
        ) : (
          <p className="home__waiting" role="status">{t('live.waiting')}</p>
        )}
      </Card>

      <Card className="home__chart" aria-labelledby="chart-title">
        <div className="home__head">
          <h2 id="chart-title" className="home__title">{t('chart.title', { minutes })}</h2>
          <Segmented
            label={t('chart.range')} value={String(minutes)} onChange={(v) => setMinutes(Number(v))}
            options={T.home.chartMinutes.map((m) => ({ value: String(m), label: t(`chart.ranges.${m}`) }))}
          />
        </div>
        <LoadChart model={chart} summary={summaryText} />
        {!chart.hasBand && <p className="home__note">{t('chart.noBand', { min: learning.minDays })}</p>}
      </Card>
      </div>

      <div className="home__col">
      <UnitCard unit={unit} online={online} dataNow={dataNow} />
      <BillCard summary={summary} />
      <AlertCard alert={alerts[0] ?? null} />
      <Card className="home__savings">
        <PiggyBank aria-hidden="true" className="home__icon" />
        <div className="home__stack">
          <h2 className="home__title">{t('savings.title')}</h2>
          <p>{savingsText(t, savings, lng)}</p>
          {savings.available && <Link className="home__link" to="/owner/savings">{t('savings.link')}</Link>}
        </div>
      </Card>
      </div>
      </div>
    </div>
  );
}

function savingsText(t, savings, lng) {
  if (!savings.available) return t('savings.later');
  const params = { days: T.savings.currentDays, base: T.savings.baselineDays, kwh: fmtKwh(Math.abs(savings.savedKwh), 1, lng), php: peso(Math.abs(savings.savedPhp), lng) };
  return savings.savedKwh >= 0 ? t('savings.less', params) : t('savings.more', params);
}

function UnitCard({ unit, online, dataNow }) {
  const { t, i18n } = useTranslation('home');
  const lng = i18n.language;
  const status = unit?.status;
  if (!unit || !status) return null;
  return (
    <Card className="home__unit" aria-labelledby="unit-title">
      <div className="home__head">
        <h2 id="unit-title" className="home__title">{t('unit.title')}</h2>
        <Badge variant={online ? 'online' : 'offline'} />
      </div>
      <dl className="home__facts">
        <div><dt>{t('unit.id')}</dt><dd>{unit.id}</dd></div>
        <div><dt>{t('unit.lastSeen')}</dt><dd>{timeOfDay(status.lastSeen, lng)} · {agoText(t, dataNow - status.lastSeen)}</dd></div>
        <div><dt><Wifi aria-hidden="true" />{t('unit.wifi')}</dt><dd><Badge variant={WIFI[status.wifi]}>{t(`common:flags.wifi.${status.wifi}`)}</Badge></dd></div>
        <div><dt><HardDrive aria-hidden="true" />{t('unit.sd')}</dt><dd><Badge variant={SD[status.sd]}>{t(`common:flags.sd.${status.sd}`)}</Badge></dd></div>
        <div><dt>{t('unit.firmware')}</dt><dd>{status.firmware}</dd></div>
      </dl>
      <div className="home__gaps">
        <h3 className="home__subtitle">{t('unit.gaps')}</h3>
        {status.gapList.length === 0 ? <p>{t('unit.noGaps')}</p> : (
          <ul>
            {status.gapList.map((g) => (
              <li key={g.from}>
                {g.to == null
                  ? t('unit.gapOpen', { from: dateTime(g.from, lng) })
                  : t(g.lost ? 'unit.gapLost' : 'unit.gapClosed', { from: dateTime(g.from, lng), to: dateTime(g.to, lng) })}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function BillCard({ summary }) {
  const { t, i18n } = useTranslation('home');
  const lng = i18n.language;
  const m = summary.month;
  return (
    <Card className="home__bill" aria-labelledby="bill-title">
      <h2 id="bill-title" className="home__title">{t('bill.title')}</h2>
      <div className="home__grid home__grid--two">
        <Reading label={t('bill.mtd')} value={peso(m.php, lng)} />
        <Reading label={t('bill.mtdKwh')} value={fmtKwh(m.kwh, 1, lng)} unit={t('units.kwh')} />
      </div>
      {m.projectedPhp == null ? (
        <p className="home__note">{t('bill.learning', { min: summary.learning.minDays })}</p>
      ) : (
        <>
          <Reading label={t('bill.projection')} value={peso(m.projectedPhp, lng)} />
          {m.budget && (
            <div className="home__budget">
              <div
                className="home__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(m.budget.ratio * 100))}
                aria-label={t('bill.budgetUsed', { pct: Math.round(m.budget.ratio * 100), budget: peso(m.budgetPhp, lng) })}
              >
                <span className={`home__bar-fill${m.budget.over ? ' home__bar-fill--over' : ''}`} style={{ width: `${Math.min(100, m.budget.ratio * 100)}%` }} />
              </div>
              <p>{t('bill.budgetUsed', { pct: Math.round(m.budget.ratio * 100), budget: peso(m.budgetPhp, lng) })}</p>
            </div>
          )}
          {m.budget?.over && <Banner variant="attention" title={t('bill.overTitle')}>{t('bill.overText', { projected: peso(m.projectedPhp, lng), budget: peso(m.budgetPhp, lng) })}</Banner>}
        </>
      )}
      <p className="home__note">{t('common:bill.estimate')}</p>
    </Card>
  );
}

function AlertCard({ alert }) {
  const { t, i18n } = useTranslation('home');
  const lng = i18n.language;
  if (!alert) {
    return (
      <Card className="home__alert">
        <h2 className="home__title">{t('alert.title')}</h2>
        <p>{t('alert.none')}</p>
      </Card>
    );
  }
  const text = alertText(t, alert, lng);
  return (
    // TEMP: the alert detail page is built in Prompt 5; until then /owner/alerts/:id shows a placeholder.
    <Card as={Link} to={`/owner/alerts/${alert.id}`} interactive className="home__alert home__alert--link">
      <h2 className="home__title">{t('alert.title')}</h2>
      <div className="home__chips">
        <Badge variant={alert.severity} />
        <Badge variant={alert.status} />
      </div>
      <p className="home__alert-type">{text.typeName}</p>
      <p>{text.explanation}</p>
      <p className="home__note">
        {t('alert.started', { time: dateTime(alert.startTs, lng) })}
        {alert.lossKwh > 0 && ` · ${t('alert.loss', { kwh: fmtKwh(alert.lossKwh, 1, lng), php: peso(alert.lossPhp, lng) })}`}
      </p>
    </Card>
  );
}

function HomeSkeleton() {
  return (
    <div className="home" aria-busy="true">
      <Card><Skeleton lines={3} /><Skeleton variant="block" /></Card>
      <Card><Skeleton variant="block" /></Card>
      <Card><Skeleton lines={4} /></Card>
    </div>
  );
}
