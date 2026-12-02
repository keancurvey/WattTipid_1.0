import { Bar, CartesianGrid, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTranslation } from 'react-i18next';
import { dayLabel, kwh as fmtKwh } from '../../lib/format.js';
import './charts.css';

const AXIS = { stroke: 'var(--ink-600)', tick: { fill: 'var(--ink-600)', fontSize: 12 }, tickLine: false };

// Savings trend (spec D10): the average use per day of each complete week, against the baseline average (dashed, --ink-400).
// Same rules as the other charts: a one-line summary that is also the aria-label, keyboard-reachable tooltips, no colour alone.
export default function WeeklyChart({ points, baselinePerDay, summary, height = 240 }) {
  const { t, i18n } = useTranslation('savings');
  const lng = i18n.language;
  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
      <div className="chart__tip">
        <p className="chart__tip-time">{t('trend.week', { date: dayLabel(d.ts, lng) })}</p>
        <p>{t('trend.weekly')}: <strong>{fmtKwh(d.kwhPerDay, 1, lng)} {t('units.kwhPerDay')}</strong></p>
        <p>{t('trend.baseline')}: {fmtKwh(baselinePerDay, 1, lng)} {t('units.kwhPerDay')}</p>
      </div>
    );
  };
  return (
    <figure className="chart" aria-label={summary}>
      <div className="chart__plot">
        <ResponsiveContainer width="100%" height={height}>
          <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="22%" accessibilityLayer>
            <CartesianGrid stroke="var(--ink-300)" strokeDasharray="2 4" vertical={false} />
            <XAxis dataKey="ts" tickFormatter={(ts) => dayLabel(ts, lng)} interval="preserveStartEnd" minTickGap={14} axisLine={{ stroke: 'var(--ink-300)' }} {...AXIS} />
            <YAxis width={44} domain={[0, 'auto']} tickCount={5} tickFormatter={(v) => fmtKwh(v, v < 10 ? 1 : 0, lng)} axisLine={false} {...AXIS} />
            <Bar dataKey="kwhPerDay" fill="var(--primary-600)" isAnimationActive={false} />
            <ReferenceLine y={baselinePerDay} stroke="var(--ink-400)" strokeDasharray="6 4" strokeWidth={2} />
            <Tooltip content={tip} cursor={{ fill: 'var(--primary-100)' }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="chart__summary">{summary}</figcaption>
      <ul className="chart__legend">
        <li><span className="chart__swatch chart__swatch--bar" aria-hidden="true" />{t('trend.weekly')}</li>
        <li><span className="chart__swatch chart__swatch--expected" aria-hidden="true" />{t('trend.baseline')}</li>
      </ul>
    </figure>
  );
}
