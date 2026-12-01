import { useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChartColumn, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import Banner from '../../components/ui/Banner.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import DateRange from '../../components/ui/DateRange.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Reading from '../../components/ui/Reading.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';
import { EnergyChart, PeakChart, ProfileChart } from '../../components/charts/UsageCharts.jsx';
import { THRESHOLDS as T } from '../../config/thresholds.js';
import { dateOnly, dateTime, hourLabel, hourOfDayLabel, kwh as fmtKwh, percent, watts, weekdayDay } from '../../lib/format.js';
import { dateKey } from '../../lib/time.js';
import { busiestHour, checkRange, hourlyProfile, openSpan, peakOf, presetRange, previousRange, rangeKeys, resolutionFor, trendModel } from '../../lib/usage.js';
import { useStore } from '../../store/StoreProvider.jsx';
import { useClock } from '../home/useClock.js';
import { useLoad, useUsageTrigger } from './useLoad.js';

const PRESETS = ['day', 'week', 'month'];

// Usage → Trends (D5): day, week and month charts of kWh and peak power, the hourly load profile, the comparison with the
// previous period of the same length, and a date range of the owner's choice.
export default function Trends() {
  const { est } = useOutletContext();
  const { t, i18n } = useTranslation('usage');
  const lng = i18n.language;
  const store = useStore();
  const { dataNow } = useClock(60000);
  const [preset, setPreset] = useState(T.usage.defaultPreset);
  const [draft, setDraft] = useState(() => rangeKeys(presetRange(T.usage.defaultPreset, store.dataNow(), est.dataStart)));

  const check = checkRange(draft, { dataStart: est.dataStart, dataNow });
  // While the typed dates are not valid, the charts keep showing the last valid period.
  const valid = useRef(null);
  if (check.ok) valid.current = check.range;
  if (!valid.current) valid.current = presetRange(T.usage.defaultPreset, dataNow, est.dataStart);
  const range = valid.current;
  const scope = `${est.id}|${range.from}|${range.to}`;
  const trigger = useUsageTrigger(est.id);
  const includesToday = range.to > dataNow && store.getState().prefs.connection === 'online';

  const { data, error, retry } = useLoad(async () => {
    const res = resolutionFor(range);
    const before = previousRange(range);
    const get = (r, resolution) => store.actions.readings({ estId: est.id, from: r.from, to: r.to, resolution });
    const [hourCur, hourPrev, dayCur, dayPrev] = await Promise.all([
      get(range, 'hour'), get(before, 'hour'),
      res === 'day' ? get(range, 'day') : null, res === 'day' ? get(before, 'day') : null,
    ]);
    return { range, hourCur, hourPrev, cur: res === 'day' ? dayCur : hourCur, prev: res === 'day' ? dayPrev : hourPrev, now: store.dataNow() };
  }, { scope, trigger, refreshMs: includesToday ? T.usage.refreshSec * 1000 : 0 });

  const view = useMemo(() => {
    if (!data) return null;
    const model = trendModel({ range: data.range, cur: data.cur, prev: data.prev, dataNow: data.now });
    const profile = hourlyProfile(data.hourCur);
    return { model, profile, previous: hourlyProfile(data.hourPrev), peak: peakOf(data.hourCur), busiest: busiestHour(profile) };
  }, [data]);

  const choose = (p) => {
    setPreset(p);
    setDraft(rangeKeys(presetRange(p, dataNow, est.dataStart)));
  };
  const edit = (keys) => {
    setPreset('');
    setDraft(keys);
  };
  const errorText = (code, field) => t(`range.errors.${code}`, { date: dateOnly(est.dataStart, lng), days: T.usage.trendsMaxDays, field });

  return (
    <div className="usage">
      <Card className="usage__controls">
        <Segmented
          label={t('range.label')} value={preset} onChange={choose}
          options={PRESETS.map((p) => ({ value: p, label: t(`range.presets.${p}`) }))}
        />
        <DateRange
          idPrefix="trends" legend={t('range.legend')} fromLabel={t('range.fromLabel')} toLabel={t('range.toLabel')}
          fromKey={draft.fromKey} toKey={draft.toKey} onChange={edit} errors={check.errors} errorText={errorText}
          min={dateKey(est.dataStart)} max={dateKey(dataNow)}
        />
      </Card>

      {error && !data ? (
        <Banner variant="alert" action={<Button variant="ghost" onClick={retry}>{t('retry')}</Button>}>{t('error')}</Banner>
      ) : !view ? (
        <div className="usage__stack" aria-busy="true"><Card><Skeleton lines={3} /></Card><Card><Skeleton variant="block" /></Card></div>
      ) : !view.model.hasData ? (
        <Card><EmptyState art="chart" title={t('trends.empty.title')} text={t('trends.empty.text')} /></Card>
      ) : (
        <Results view={view} range={data.range} est={est} lng={lng} />
      )}
    </div>
  );
}

function Results({ view, range, est, lng }) {
  const { t } = useTranslation('usage');
  const { model, profile, previous, peak, busiest } = view;
  const hourly = model.resolution === 'hour';
  const unit = t(hourly ? 'units.hour' : 'units.day');
  const last = range.to - 1;

  const c = model.compare;
  const compareText = !c ? t('trends.compare.none') : c.pct == null || Math.abs(c.pct) < 0.005
    ? t('trends.compare.same')
    : t(c.diffKwh < 0 ? 'trends.compare.less' : 'trends.compare.more', { pct: percent(Math.abs(c.pct), lng), kwh: fmtKwh(Math.abs(c.diffKwh), 1, lng) });
  const CompareIcon = !c || c.pct == null || Math.abs(c.pct) < 0.005 ? Minus : c.diffKwh < 0 ? TrendingDown : TrendingUp;

  const gapSentence = model.hasGap ? ` ${t('trends.gapShort')}` : '';
  const energySummary = (hourly
    ? t('trends.energy.summaryHour', { date: dateOnly(range.from, lng), kwh: fmtKwh(model.kwh, 1, lng), when: hourLabel(model.highest.ts, lng), max: fmtKwh(model.highest.kwh, 2, lng) })
    : t('trends.energy.summaryDay', { from: dateOnly(range.from, lng), to: dateOnly(last, lng), kwh: fmtKwh(model.kwh, 1, lng), when: weekdayDay(model.highest.ts, lng), max: fmtKwh(model.highest.kwh, 1, lng) }))
    + (c ? ` ${compareText}.` : '') + gapSentence;
  const peakWhen = peak ? dateTime(peak.ts, lng) : '';
  const peakSummary = peak ? t('trends.peak.summary', { w: watts(peak.w, lng), when: peakWhen, unit }) + gapSentence : t('trends.peak.none');
  const open = openSpan(est.hours);
  const profileSummary = busiest
    ? t(open ? 'trends.profile.summaryOpen' : 'trends.profile.summary', {
      hour: hourOfDayLabel(busiest.hour, lng), w: watts(busiest.avgW, lng), from: open ? hourOfDayLabel(open.from, lng) : '', to: open ? hourOfDayLabel(open.to % 24, lng) : '',
    })
    : t('trends.profile.none');

  return (
    <div className="usage__stack">
      {model.hasGap && <Banner variant="info">{t('trends.gapNotice')}</Banner>}
      <Card className="usage__tiles" aria-label={t('trends.summaryTitle')}>
        <Reading label={t('trends.total')} value={fmtKwh(model.kwh, 1, lng)} unit={t('units.kwh')} />
        {model.averagePerDay != null && <Reading label={t('trends.average')} value={fmtKwh(model.averagePerDay, 1, lng)} unit={t('units.kwhPerDay')} />}
        {peak && <Reading label={t('trends.peak.label')} value={watts(peak.w, lng)} unit={t('units.w')} />}
        <div className="usage__compare">
          <p className="usage__compare-label">{t('trends.compare.title')}</p>
          <p className="usage__compare-text"><CompareIcon aria-hidden="true" />{compareText}</p>
          {c?.leftOutLatest && <p className="usage__note">{t('trends.compare.leftOut', { unit })}</p>}
          {peak && <p className="usage__note">{t('trends.peak.at', { when: peakWhen })}</p>}
        </div>
      </Card>
      <div className="usage__charts">
        <Card className="usage__chart" aria-labelledby="energy-title">
          <h2 id="energy-title" className="usage__title"><ChartColumn aria-hidden="true" />{t('trends.energy.title')}</h2>
          <EnergyChart model={model} summary={energySummary} />
        </Card>
        <Card className="usage__chart" aria-labelledby="peak-title">
          <h2 id="peak-title" className="usage__title">{t('trends.peak.title')}</h2>
          <PeakChart model={model} summary={peakSummary} />
        </Card>
        <Card className="usage__chart" aria-labelledby="profile-title">
          <h2 id="profile-title" className="usage__title">{t('trends.profile.title')}</h2>
          <ProfileChart profile={profile} previous={previous} open={open} hasPrev={previous.some((p) => p.avgW != null) && model.hasPrev} summary={profileSummary} />
        </Card>
      </div>
    </div>
  );
}
