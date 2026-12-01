import { useMemo, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, Printer } from 'lucide-react';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import DateRange from '../../components/ui/DateRange.jsx';
import Select from '../../components/ui/Select.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { alertText } from '../../lib/alertText.js';
import { alertsCsv, exportFileName, readingsCsv } from '../../lib/csv.js';
import { downloadText } from '../../lib/download.js';
import { dateOnly, monthYear } from '../../lib/format.js';
import { DAY, dateKey, dayStart, monthStart, nextMonthStart } from '../../lib/time.js';
import { checkRange, defaultMonth, listMonths, monthOfKey, monthReport, rangeKeys } from '../../lib/usage.js';
import { useStore } from '../../store/StoreProvider.jsx';
import { useClock } from '../home/useClock.js';
import ReportSheet from './ReportSheet.jsx';
import { useLoad, useUsageTrigger } from './useLoad.js';

// Usage → Reports (D11): the printable monthly summary for a chosen month, and the CSV export of readings and alerts for a range.
export default function Reports() {
  const { est } = useOutletContext();
  return (
    <div className="usage__stack">
      <MonthlySummary est={est} />
      <ExportCard est={est} />
    </div>
  );
}

function MonthlySummary({ est }) {
  const { t, i18n } = useTranslation('usage');
  const lng = i18n.language;
  const store = useStore();
  const { dataNow } = useClock(60000);
  const [params, setParams] = useSearchParams();
  const today = dayStart(dataNow);
  const months = useMemo(() => listMonths(est.dataStart, dataNow), [est.dataStart, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const wanted = params.get('month');
  const month = months.includes(wanted) ? wanted : defaultMonth(months, dataNow);
  const trigger = useUsageTrigger(est.id);

  const { data, error, retry } = useLoad(async () => {
    const start = monthOfKey(month);
    const before = monthStart(start - DAY);
    const get = (from, to) => store.actions.readings({ estId: est.id, from, to, resolution: 'day' });
    const [rows, prevRows, alerts, settings] = await Promise.all([
      get(start, nextMonthStart(start)), get(before, start), store.actions.alerts({ estId: est.id }), store.actions.settings_get(est.id),
    ]);
    const now = store.dataNow();
    return {
      start, now,
      report: monthReport({ monthStartTs: start, dataNow: now, dataStart: est.dataStart, tariff: settings.tariff, budget: settings.budget, rows, prevRows, alerts }),
    };
  }, { scope: `${est.id}|${month}`, trigger });

  return (
    <>
      <Card className="usage__block no-print" aria-labelledby="summary-title">
        <h2 id="summary-title" className="usage__title">{t('reports.monthTitle')}</h2>
        <div className="usage__actions">
          <Select
            label={t('reports.month')} value={month} onChange={(e) => setParams({ month: e.target.value }, { replace: true })}
            options={months.map((k, i) => ({ value: k, label: `${monthYear(monthOfKey(k) + 12 * 3600 * 1000, lng)}${i === 0 && monthOfKey(k) === monthStart(dataNow) ? ` (${t('reports.soFar')})` : ''}` }))}
          />
          <Button icon={Printer} onClick={() => window.print()} disabled={!data}>{t('reports.print')}</Button>
        </div>
      </Card>
      {error && !data ? (
        <Banner variant="alert" className="no-print" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('error')}</Banner>
      ) : !data ? (
        <Card aria-busy="true"><Skeleton lines={5} /></Card>
      ) : (
        <Card className="usage__sheet">
          <ReportSheet report={data.report} establishmentName={est.name} month={data.start + 12 * 3600 * 1000} preparedAt={data.now} />
        </Card>
      )}
    </>
  );
}

const KINDS = ['readings1min', 'readingsHour', 'alerts'];

function ExportCard({ est }) {
  const { t, i18n } = useTranslation('usage');
  const lng = i18n.language;
  const store = useStore();
  const toast = useToast();
  const { dataNow } = useClock(60000);
  const [kind, setKind] = useState('readings1min');
  const [draft, setDraft] = useState(() => {
    const now = store.dataNow();
    return rangeKeys({ from: Math.max(dayStart(now) - (T.usage.export.defaultDays - 1) * DAY, dayStart(est.dataStart)), to: dayStart(now) + DAY });
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const maxDays = T.usage.export[kind];
  const check = checkRange(draft, { dataStart: est.dataStart, dataNow, maxDays });
  const errorText = (code) => t(`range.errors.${code}`, { date: dateOnly(est.dataStart, lng), days: maxDays });

  const download = async () => {
    if (!check.ok || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const { range } = check;
      const rows = await store.actions.export({
        kind: kind === 'alerts' ? 'alerts' : 'readings', estIds: [est.id], from: range.from, to: range.to, resolution: kind === 'readingsHour' ? 'hour' : '1min',
      });
      if (kind === 'alerts' ? rows.length === 0 : rows.length === 0 || rows.every((r) => r.missing)) {
        setNotice(kind === 'alerts' ? 'noAlerts' : 'noReadings');
        return;
      }
      const tEn = i18n.getFixedT('en');
      const text = kind === 'alerts'
        ? alertsCsv([...rows].sort((a, b) => a.startTs - b.startTs), (a) => ({ type: tEn(`alerts:type.${a.type}`), explanation: alertText(i18n.t, a, lng).explanation }))
        : readingsCsv(rows);
      const file = exportFileName(kind === 'alerts' ? 'alerts' : kind === 'readingsHour' ? 'readings-hourly' : 'readings-1min', draft.fromKey, draft.toKey);
      downloadText(file, text);
      toast.show(t('export.done', { file }), 'normal');
    } catch {
      toast.show(t('export.error'), 'alert');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="usage__block no-print" aria-labelledby="export-title">
      <h2 id="export-title" className="usage__title">{t('export.title')}</h2>
      <Select
        label={t('export.kind')} value={kind} onChange={(e) => { setKind(e.target.value); setNotice(null); }}
        options={KINDS.map((k) => ({ value: k, label: t(`export.kinds.${k}`) }))}
        hint={t('export.maxDays', { days: maxDays })}
      />
      <DateRange
        idPrefix="export" legend={t('export.legend')} fromLabel={t('range.fromLabel')} toLabel={t('range.toLabel')}
        fromKey={draft.fromKey} toKey={draft.toKey} onChange={(keys) => { setDraft(keys); setNotice(null); }} errors={check.errors} errorText={errorText}
        min={dateKey(est.dataStart)} max={dateKey(dataNow)}
      />
      {notice && <Banner variant="info">{t(`export.${notice}`)}</Banner>}
      <div className="usage__actions">
        <Button icon={Download} onClick={download} disabled={!check.ok || busy} aria-busy={busy}>{busy ? t('export.preparing') : t('export.download')}</Button>
      </div>
      <p className="usage__note">{t('export.timesNote')}</p>
    </Card>
  );
}
