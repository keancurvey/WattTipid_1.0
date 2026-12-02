import { Link, useOutletContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Receipt } from 'lucide-react';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Reading from '../../components/ui/Reading.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { kwh as fmtKwh, monthYear, peso, percent } from '../../lib/format.js';
import { useView } from '../../lib/viewPaths.jsx';
import { useStore } from '../../store/StoreProvider.jsx';
import { useLoad, useUsageTrigger } from './useLoad.js';

// Usage → Bill (D6, A10): month-to-date kWh and pesos, the projected month end, the budget bar and its warning, the rate used,
// and the estimate line. All of it is an estimate, never the utility bill.
export default function Bill() {
  const { est } = useOutletContext();
  const { t, i18n } = useTranslation('usage');
  const lng = i18n.language;
  const store = useStore();
  const view = useView();
  const trigger = useUsageTrigger(est.id, { live: true });
  const { data: summary, error, retry } = useLoad(() => store.actions.summary(est.id), { scope: est.id, trigger });

  if (error && !summary) {
    return <Banner variant="alert" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('error')}</Banner>;
  }
  if (!summary) return <div className="usage__stack" aria-busy="true"><Card><Skeleton lines={3} /></Card><Card><Skeleton lines={3} /></Card></div>;

  const m = summary.month;
  const pct = m.budget ? Math.round(m.budget.ratio * 100) : 0;
  const budgetLine = m.budget ? t('bill.budgetUsed', { pct: percent(m.budget.ratio, lng), budget: peso(m.budgetPhp, lng) }) : '';
  return (
    <div className="usage__stack">
      {m.budget?.over && (
        <Banner
          variant="attention" title={t('bill.overTitle')}
          action={<Button as={Link} to={view.usageTrends} variant="ghost">{t('bill.overAction')}</Button>}
        >
          {t('bill.overText', { projected: peso(m.projectedPhp, lng), budget: peso(m.budgetPhp, lng) })}
        </Banner>
      )}
      <div className="usage__bill">
        <Card className="usage__block" aria-labelledby="bill-so-far">
          <h2 id="bill-so-far" className="usage__title"><Receipt aria-hidden="true" />{t('bill.monthTitle', { month: monthYear(summary.asOf, lng) })}</h2>
          <div className="usage__pair">
            <Reading size="lg" label={t('bill.cost')} value={peso(m.php, lng)} />
            <Reading label={t('bill.energy')} value={fmtKwh(m.kwh, 1, lng)} unit={t('units.kwh')} />
          </div>
          <p className="usage__note">{t('bill.rateLine', { rate: peso(summary.tariff, lng) })} {view.settings && <Link to={view.settings}>{t('bill.rateLink')}</Link>}</p>
          <p className="usage__note">{t('common:bill.estimate')}</p>
        </Card>

        <Card className="usage__block" aria-labelledby="bill-projection">
          <h2 id="bill-projection" className="usage__title">{t('bill.projectionTitle')}</h2>
          {m.projectedPhp == null ? (
            <p className="usage__note">{t('bill.learning', { min: summary.learning.minDays })}</p>
          ) : (
            <>
              <div className="usage__pair">
                <Reading size="lg" label={t('bill.projectedCost')} value={peso(m.projectedPhp, lng)} />
                <Reading label={t('bill.projectedEnergy')} value={fmtKwh(m.projectedKwh, 1, lng)} unit={t('units.kwh')} />
              </div>
              <p className="usage__note">{t('bill.projectionNote')}</p>
              {m.budget && (
                <div className="usage__budget">
                  <h3 className="usage__subtitle">{t('bill.budgetTitle')}</h3>
                  <div
                    className="usage__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)} aria-label={budgetLine}
                  >
                    <span className={`usage__bar-fill${m.budget.over ? ' usage__bar-fill--over' : ''}`} style={{ width: `${Math.min(100, m.budget.ratio * 100)}%` }} />
                  </div>
                  <p>{budgetLine}</p>
                </div>
              )}
              <p className="usage__note">{t('common:bill.estimate')}</p>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
