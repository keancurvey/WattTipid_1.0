import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TriangleAlert, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { dayLabel, hourLabel, hourOfDayLabel, kwh as fmtKwh, watts, weekdayDay, dateTime, percent } from '../../lib/format.js';
import './charts.css';

// The Usage charts (spec D5; CLAUDE.md Section 6, Charts): the current period is --primary-600, the previous period --ink-400.
// A bucket with no readings is a hatched column with an icon and a caption in the legend (a gap is never drawn as zero), and a
// bucket with only some readings is hatched too. Every chart has a one-line summary, which is also its aria-label, and its
// tooltips can be reached with the arrow keys (the chart's accessibility layer).
const AXIS = { stroke: 'var(--ink-600)', tick: { fill: 'var(--ink-600)', fontSize: 12 }, tickLine: false };

function Hatch({ id, base, stripe }) {
  return (
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill={base} />
      <rect width="2.5" height="6" fill={stripe} />
    </pattern>
  );
}

function Legend({ children }) {
  return <ul className="chart__legend">{children}</ul>;
}
const Swatch = ({ kind }) => <span className={`chart__swatch chart__swatch--${kind}`} aria-hidden="true" />;

// Energy used (kWh): bars per hour (one day) or per day.
export function EnergyChart({ model, summary, height = 240 }) {
  const { t, i18n } = useTranslation('usage');
  const lng = i18n.language;
  const hourly = model.resolution === 'hour';
  const tick = (ts) => (hourly ? hourLabel(ts, lng) : dayLabel(ts, lng));
  const full = (ts) => (hourly ? dateTime(ts, lng) : weekdayDay(ts, lng));
  const top = Math.max(1, ...model.points.map((p) => Math.max(p.kwh ?? 0, p.prevKwh ?? 0)));
  const data = model.points.map((p) => ({ ...p, gapH: p.state === 'gap' ? top : null }));

  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
      <div className="chart__tip">
        <p className="chart__tip-time">{full(d.ts)}</p>
        {d.state === 'gap' && <p>{t('chart.gap')}</p>}
        {d.state === 'none' && <p>{t('chart.none')}</p>}
        {(d.state === 'ok' || d.state === 'partial') && <p>{t('chart.current')}: <strong>{fmtKwh(d.kwh, 2, lng)} {t('units.kwh')}</strong></p>}
        {d.state === 'partial' && <p>{t('chart.partial', { pct: percent(d.coverage, lng) })}</p>}
        {d.prevKwh != null && <p>{t('chart.previous')}: {fmtKwh(d.prevKwh, 2, lng)} {t('units.kwh')} ({full(d.prevTs)})</p>}
      </div>
    );
  };

  return (
    <figure className="chart" aria-label={summary}>
      <div className="chart__plot">
        <ResponsiveContainer width="100%" height={height}>
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="18%" accessibilityLayer>
            <defs>
              <Hatch id="energy-partial" base="var(--surface)" stripe="var(--primary-600)" />
              <Hatch id="energy-gap" base="var(--ink-300)" stripe="var(--ink-400)" />
            </defs>
            <CartesianGrid stroke="var(--ink-300)" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="ts" tickFormatter={tick} interval="preserveStartEnd" minTickGap={14} axisLine={{ stroke: 'var(--ink-300)' }} {...AXIS} />
            <YAxis width={44} domain={[0, 'auto']} tickCount={5} tickFormatter={(v) => fmtKwh(v, v < 10 ? 1 : 0, lng)} axisLine={false} {...AXIS} />
            {model.hasPrev && <Bar dataKey="prevKwh" stackId="prev" fill="var(--ink-400)" isAnimationActive={false} />}
            <Bar dataKey="kwh" stackId="cur" fill="var(--primary-600)" isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.ts} fill={d.state === 'partial' ? 'url(#energy-partial)' : 'var(--primary-600)'} stroke="var(--primary-600)" />
              ))}
            </Bar>
            {model.hasGapState && <Bar dataKey="gapH" stackId="cur" fill="url(#energy-gap)" stroke="var(--ink-400)" isAnimationActive={false} />}
            <Tooltip content={tip} cursor={{ fill: 'var(--primary-100)' }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="chart__summary">{summary}</figcaption>
      <Legend>
        <li><Swatch kind="bar" />{t('chart.current')}</li>
        {model.hasPrev && <li><Swatch kind="bar-prev" />{t('chart.previous')}</li>}
        {model.hasPartial && <li className="chart__flag"><Swatch kind="partial" /><TriangleAlert aria-hidden="true" />{t('chart.partialLegend')}</li>}
        {model.hasGapState && <li className="chart__flag"><Swatch kind="gap" /><WifiOff aria-hidden="true" />{t('chart.gap')}</li>}
      </Legend>
    </figure>
  );
}

// Peak power (W): the highest 1-minute power in each hour or day.
export function PeakChart({ model, summary, height = 220 }) {
  const { t, i18n } = useTranslation('usage');
  const lng = i18n.language;
  const hourly = model.resolution === 'hour';
  const tick = (ts) => (hourly ? hourLabel(ts, lng) : dayLabel(ts, lng));
  const full = (ts) => (hourly ? dateTime(ts, lng) : weekdayDay(ts, lng));
  const top = Math.max(1, ...model.points.map((p) => Math.max(p.peak ?? 0, p.prevPeak ?? 0)));
  const data = model.points.map((p) => ({ ...p, gapH: p.state === 'gap' ? top : null }));

  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
      <div className="chart__tip">
        <p className="chart__tip-time">{full(d.ts)}</p>
        {d.state === 'gap' && <p>{t('chart.gap')}</p>}
        {d.state === 'none' && <p>{t('chart.none')}</p>}
        {d.peak != null && <p>{t('chart.current')}: <strong>{watts(d.peak, lng)} {t('units.w')}</strong></p>}
        {d.prevPeak != null && <p>{t('chart.previous')}: {watts(d.prevPeak, lng)} {t('units.w')} ({full(d.prevTs)})</p>}
      </div>
    );
  };

  return (
    <figure className="chart" aria-label={summary}>
      <div className="chart__plot">
        <ResponsiveContainer width="100%" height={height}>
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="18%" accessibilityLayer>
            <defs>
              <Hatch id="peak-gap" base="var(--ink-300)" stripe="var(--ink-400)" />
            </defs>
            <CartesianGrid stroke="var(--ink-300)" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="ts" tickFormatter={tick} interval="preserveStartEnd" minTickGap={14} axisLine={{ stroke: 'var(--ink-300)' }} {...AXIS} />
            <YAxis width={48} domain={[0, 'auto']} tickCount={5} tickFormatter={(v) => watts(v, lng)} axisLine={false} {...AXIS} />
            {model.hasGapState && <Bar dataKey="gapH" fill="url(#peak-gap)" stroke="var(--ink-400)" isAnimationActive={false} />}
            {model.hasPrev && <Line dataKey="prevPeak" type="monotone" stroke="var(--ink-400)" strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} isAnimationActive={false} connectNulls={false} />}
            <Line dataKey="peak" type="monotone" stroke="var(--primary-600)" strokeWidth={2.5} dot={{ r: 2.5, fill: 'var(--primary-600)' }} activeDot={{ r: 4, fill: 'var(--primary-600)' }} isAnimationActive={false} connectNulls={false} />
            <Tooltip content={tip} cursor={{ stroke: 'var(--ink-400)' }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="chart__summary">{summary}</figcaption>
      <Legend>
        <li><Swatch kind="actual" />{t('chart.current')}</li>
        {model.hasPrev && <li><Swatch kind="expected" />{t('chart.previous')}</li>}
        {model.hasGapState && <li className="chart__flag"><Swatch kind="gap" /><WifiOff aria-hidden="true" />{t('chart.gap')}</li>}
      </Legend>
    </figure>
  );
}

// Hourly load profile: the average power in each hour of the day. Open hours are solid bars, the other hours outlined bars.
export function ProfileChart({ profile, previous, open, hasPrev, summary, height = 220 }) {
  const { t, i18n } = useTranslation('usage');
  const lng = i18n.language;
  const isOpen = (h) => Boolean(open) && h >= open.from && h < open.to;
  const data = profile.map((p, i) => ({ hour: p.hour, avgW: p.avgW, prevW: previous?.[i]?.avgW ?? null, open: isOpen(p.hour) }));

  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
      <div className="chart__tip">
        <p className="chart__tip-time">{hourOfDayLabel(d.hour, lng)} · {t(d.open ? 'chart.openHour' : 'chart.closedHour')}</p>
        {d.avgW != null ? <p>{t('chart.average')}: <strong>{watts(d.avgW, lng)} {t('units.w')}</strong></p> : <p>{t('chart.none')}</p>}
        {d.prevW != null && <p>{t('chart.previous')}: {watts(d.prevW, lng)} {t('units.w')}</p>}
      </div>
    );
  };

  return (
    <figure className="chart" aria-label={summary}>
      <div className="chart__plot">
        <ResponsiveContainer width="100%" height={height}>
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="12%" accessibilityLayer>
            <CartesianGrid stroke="var(--ink-300)" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="hour" tickFormatter={(h) => hourOfDayLabel(h, lng)} interval={2} axisLine={{ stroke: 'var(--ink-300)' }} {...AXIS} />
            <YAxis width={48} domain={[0, 'auto']} tickCount={5} tickFormatter={(v) => watts(v, lng)} axisLine={false} {...AXIS} />
            <Bar dataKey="avgW" fill="var(--primary-600)" isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.hour} fill={d.open ? 'var(--primary-600)' : 'var(--primary-100)'} stroke="var(--primary-600)" strokeWidth={d.open ? 0 : 1.5} />
              ))}
            </Bar>
            {hasPrev && <Line dataKey="prevW" type="monotone" stroke="var(--ink-400)" strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} isAnimationActive={false} connectNulls={false} />}
            <Tooltip content={tip} cursor={{ fill: 'var(--primary-100)' }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="chart__summary">{summary}</figcaption>
      <Legend>
        {open && <li><Swatch kind="bar" />{t('chart.openHours')}</li>}
        <li><Swatch kind="closed" />{t('chart.closedHours')}</li>
        {hasPrev && <li><Swatch kind="expected" />{t('chart.previous')}</li>}
      </Legend>
    </figure>
  );
}
