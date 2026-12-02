import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plug } from 'lucide-react';
import Page from '../../components/layout/Page.jsx';
import WeeklyChart from '../../components/charts/WeeklyChart.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Reading from '../../components/ui/Reading.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { alertText } from '../../lib/alertText.js';
import { dateOnly, dayLabel, kwh as fmtKwh, peso } from '../../lib/format.js';
import { DAY } from '../../lib/time.js';
import { useSelector, useStore } from '../../store/StoreProvider.jsx';
import { useLoad, useUsageTrigger } from '../usage/useLoad.js';
import '../usage/usage.css';
import './savings.css';

// The owner's Savings tab (D10).
export default function Savings() {
  const { t } = useTranslation('savings');
  const est = useSelector((s) => s.establishments.find((e) => e.ownerId === s.session?.userId) ?? null);
  if (!est) return null;
  return (
    <Page title={t('common:nav.owner.savings')}>
      {est.deviceId || est.unitRemovedAt ? <SavingsView est={est} alertBase="/owner/alerts" /> : (
        <Card>
          <EmptyState
            art="plug" title={t('usage:noUnit.title')} text={t('usage:noUnit.text')}
            action={<Button as={Link} to="/pairing" icon={Plug}>{t('usage:noUnit.action')}</Button>}
          />
        </Card>
      )}
    </Page>
  );
}

// Baseline against current (assumption 10), the weekly trend and the resolved loss events. Also used read-only by the admin's
// establishment page, where alertBase points at the admin's alert route. All pesos are estimates, never promises.
export function SavingsView({ est, alertBase }) {
  const { t, i18n } = useTranslation('savings');
  const lng = i18n.language;
  const store = useStore();
  const trigger = useUsageTrigger(est.id);
  const { data, error, retry } = useLoad(() => store.actions.savings(est.id), { scope: est.id, trigger });

  if (error && !data) {
    return <Banner variant="alert" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('error')}</Banner>;
  }
  if (!data) return <div className="usage__stack" aria-busy="true"><Card><Skeleton lines={3} /></Card><Card><Skeleton variant="block" /></Card></div>;

  if (!data.available) {
    return (
      <Card>
        <EmptyState
          art="coin" title={t('empty.title', { days: T.savings.baselineDays })}
          text={t('empty.text', { days: Math.min(data.daysCollected, T.savings.baselineDays), min: T.savings.baselineDays })}
        />
      </Card>
    );
  }

  const less = data.savedKwh >= 0;
  const { periods, resolved, weekly } = data;
  const perDayText = (n) => `${fmtKwh(n, 1, lng)} ${t('units.kwhPerDay')}`;
  const range = ([from, to]) => t('compare.range', { from: dayLabel(from, lng), to: dayLabel(to - 1, lng) });
  const top = weekly.length ? weekly.reduce((m, w) => Math.max(m, w.kwhPerDay), 0) : 0;
  const low = weekly.length ? weekly.reduce((m, w) => Math.min(m, w.kwhPerDay), Infinity) : 0;
  const summary = weekly.length
    ? t('trend.summary', { min: fmtKwh(low, 1, lng), max: fmtKwh(top, 1, lng), base: fmtKwh(data.baselinePerDay, 1, lng), weeks: weekly.length })
    : t('trend.none');
  const days = Math.round((periods.current[1] - periods.current[0]) / DAY);

  return (
    <div className="usage__stack savings">
      <Card className="usage__block" aria-labelledby="savings-hero">
        <h2 id="savings-hero" className="usage__title">{t('hero.title', { days, base: T.savings.baselineDays })}</h2>
        <div className="usage__pair">
          <Reading size="lg" label={t(less ? 'hero.energySaved' : 'hero.energyMore')} value={fmtKwh(Math.abs(data.savedKwh), 1, lng)} unit={t('units.kwh')} />
          <Reading size="lg" label={t(less ? 'hero.phpSaved' : 'hero.phpMore')} value={peso(Math.abs(data.savedPhp), lng)} />
        </div>
        <p>{t(less ? 'hero.less' : 'hero.more', { kwh: fmtKwh(Math.abs(data.savedKwh), 1, lng) })}</p>
        <p className="usage__note">{t('note')}</p>
      </Card>

      <div className="savings__cols">
        <Card className="usage__block" aria-labelledby="savings-compare">
          <h2 id="savings-compare" className="usage__title">{t('compare.title')}</h2>
          <div className="usage__pair">
            <Reading label={t('compare.baseline')} value={fmtKwh(data.baselinePerDay, 1, lng)} unit={t('units.kwhPerDay')} />
            <Reading label={t('compare.current')} value={fmtKwh(data.currentPerDay, 1, lng)} unit={t('units.kwhPerDay')} />
          </div>
          <ul className="savings__ranges">
            <li>{t('compare.baseline')}: {range(periods.baseline)}</li>
            <li>{t('compare.current')}: {range(periods.current)}</li>
          </ul>
          <p className="usage__note">{t('compare.note', { base: perDayText(data.baselinePerDay), now: perDayText(data.currentPerDay) })}</p>
        </Card>

        <Card className="usage__block" aria-labelledby="savings-trend">
          <h2 id="savings-trend" className="usage__title">{t('trend.title')}</h2>
          {weekly.length ? <WeeklyChart points={weekly.map((w) => ({ ts: w.from, kwhPerDay: w.kwhPerDay }))} baselinePerDay={data.baselinePerDay} summary={summary} /> : <p>{summary}</p>}
        </Card>
      </div>

      <Card className="usage__block" aria-labelledby="savings-events">
        <h2 id="savings-events" className="usage__title">{t('events.title')}</h2>
        {resolved.count === 0 ? <p>{t('events.none')}</p> : (
          <>
            <p>{t('events.total', { count: resolved.count, kwh: fmtKwh(resolved.lossKwh, 1, lng), php: peso(resolved.lossPhp, lng) })}</p>
            <ul className="savings__events">
              {resolved.list.slice(0, 8).map((a) => (
                <li key={a.id}>
                  <Link to={`${alertBase}/${a.id}`} className="savings__event">
                    <span className="savings__event-type">{alertText(t, a, lng).typeName}</span>
                    <span className="savings__event-meta">{t('events.resolvedOn', { date: dateOnly(a.resolvedAt, lng) })}</span>
                    <span className="savings__event-loss">{a.lossKwh > 0 ? t('events.row', { kwh: fmtKwh(a.lossKwh, 1, lng), php: peso(a.lossPhp, lng) }) : <Badge variant="resolved" />}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {resolved.list.length > 8 && <p className="usage__note">{t('events.more', { count: resolved.list.length - 8 })}</p>}
          </>
        )}
      </Card>
    </div>
  );
}
