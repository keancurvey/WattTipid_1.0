import { useTranslation } from 'react-i18next';
import Logo from '../../components/ui/Logo.jsx';
import { dateOnly, kwh as fmtKwh, monthYear, peso, percent, watts } from '../../lib/format.js';

// The printable monthly summary (D11). It is also what the Reports screen previews, so what is printed is what is seen. One page:
// the print stylesheet (styles/print.css) hides everything else. Every peso figure is an estimate and carries the estimate line.
export default function ReportSheet({ report, establishmentName, month, preparedAt }) {
  const { t, i18n } = useTranslation('usage');
  const lng = i18n.language;
  const r = report;
  const L = r.losses;
  const row = (label, value, note) => (
    <div className="report__row">
      <dt>{label}</dt>
      <dd>{value}{note && <span className="report__row-note">{note}</span>}</dd>
    </div>
  );
  return (
    <article className="report" aria-labelledby="report-title">
      <header className="report__head">
        <Logo size="md" />
        <div className="report__head-text">
          <p className="report__brand">{t('common:app.name')}</p>
          <h2 id="report-title" className="report__title">{t('reports.sheet.title')} · {monthYear(month, lng)}</h2>
          <p className="report__meta">{establishmentName} · {t('reports.sheet.prepared', { date: dateOnly(preparedAt, lng) })}</p>
        </div>
      </header>
      {r.inProgress && <p className="report__flag">{t('reports.sheet.inProgress', { from: dateOnly(r.from, lng), to: dateOnly(r.to, lng) })}</p>}
      <dl className="report__rows">
        {row(t('reports.sheet.energy'), `${fmtKwh(r.kwh, 1, lng)} ${t('units.kwh')}`)}
        {row(t('reports.sheet.cost'), peso(r.php, lng), t('reports.sheet.costRate', { rate: peso(r.tariff, lng) }))}
        {r.averagePerDay != null && row(t('reports.sheet.average'), `${fmtKwh(r.averagePerDay, 1, lng)} ${t('units.kwhPerDay')}`, t('reports.sheet.averageDays', { count: r.days }))}
        {r.highestDay && row(t('reports.sheet.highestDay'), t('reports.sheet.highestDayValue', { kwh: fmtKwh(r.highestDay.kwh, 1, lng), date: dateOnly(r.highestDay.ts, lng) }))}
        {r.peak && row(t('reports.sheet.peak'), t('reports.sheet.peakValue', { w: watts(r.peak.w, lng), date: dateOnly(r.peak.ts, lng) }))}
        {r.compare && r.compare.pct != null && row(
          t('reports.sheet.compare'),
          t(r.compare.diffKwh < 0 ? 'reports.sheet.less' : 'reports.sheet.more', { pct: percent(Math.abs(r.compare.pct), lng), kwh: fmtKwh(Math.abs(r.compare.diffKwh), 1, lng) }),
        )}
        {r.budget && row(
          t('reports.sheet.budget'),
          t(r.inProgress ? 'reports.sheet.budgetSoFar' : 'reports.sheet.budgetValue', { php: peso(r.php, lng), budget: peso(r.budget.budget, lng), pct: percent(r.budget.ratio, lng) }),
        )}
      </dl>
      {r.receivedPct < 100 && <p className="report__flag">{t('reports.sheet.received', { pct: r.receivedPct })}</p>}

      <section className="report__losses" aria-labelledby="report-losses">
        <h3 id="report-losses" className="report__subtitle">{t('reports.sheet.losses')}</h3>
        {L.count === 0 ? <p>{t('reports.sheet.lossesNone')}</p> : (
          <>
            <p>{t('reports.sheet.lossesTotal', { count: L.count, kwh: fmtKwh(L.kwh, 1, lng), php: peso(L.php, lng) })}</p>
            <table className="report__table">
              <thead>
                <tr>
                  <th scope="col">{t('reports.sheet.cols.date')}</th>
                  <th scope="col">{t('reports.sheet.cols.type')}</th>
                  <th scope="col">{t('reports.sheet.cols.severity')}</th>
                  <th scope="col" className="report__num">{t('reports.sheet.cols.kwh')}</th>
                  <th scope="col" className="report__num">{t('reports.sheet.cols.php')}</th>
                </tr>
              </thead>
              <tbody>
                {L.rows.map((a) => (
                  <tr key={a.id}>
                    <td>{dateOnly(a.startTs, lng)}</td>
                    <td>{t(`alerts:type.${a.type}`)}</td>
                    <td>{t(`common:status.${a.severity}`)}</td>
                    <td className="report__num">{fmtKwh(a.lossKwh, 1, lng)}</td>
                    <td className="report__num">{peso(a.lossPhp, lng)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {L.more > 0 && <p className="report__meta">{t('reports.sheet.more', { count: L.more })}</p>}
          </>
        )}
      </section>
      <p className="report__estimate">{t('common:bill.estimate')}</p>
    </article>
  );
}
