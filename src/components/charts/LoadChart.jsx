import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TriangleAlert, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { dateTime, timeOfDay, watts } from '../../lib/format.js';
import './charts.css';

// The live load chart (CLAUDE.md Section 6, Charts): actual power solid in --primary-600, expected power dashed in --ink-400 inside
// a --primary-100 band, a loss period shaded with --alert-600 at low opacity. Every chart has a one-line summary (also its
// aria-label); out-of-range periods carry an icon and a caption, never colour alone. Tooltips are reachable with the arrow keys
// (the chart's accessibility layer).
export default function LoadChart({ model, summary, height = 220, axis = 'time' }) {
  const { t, i18n } = useTranslation('home');
  const lng = i18n.language;
  const when = axis === 'day' ? dateTime : timeOfDay;
  const { points, lossPeriods, gapPeriods, hasBand, from, to } = model;

  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
      <div className="chart__tip">
        <p className="chart__tip-time">{when(d.ts, lng)}</p>
        {d.missing ? <p>{t('chart.gap')}</p> : (
          <>
            <p>{t('chart.actual')}: <strong>{watts(d.p, lng)} {t('units.w')}</strong></p>
            {d.expected != null && <p>{t('chart.expected')}: {watts(d.expected, lng)} {t('units.w')}</p>}
          </>
        )}
      </div>
    );
  };

  return (
    <figure className="chart" aria-label={summary}>
      <div className="chart__plot">
        <ResponsiveContainer width="100%" height={height}>
          <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
            <CartesianGrid stroke="var(--ink-300)" strokeDasharray="2 4" vertical={false} />
            <XAxis
              dataKey="ts" type="number" scale="time" domain={[from, to]} tickCount={4} tickFormatter={(v) => when(v, lng)}
              stroke="var(--ink-600)" tick={{ fill: 'var(--ink-600)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--ink-300)' }}
            />
            <YAxis
              width={48} domain={[0, 'auto']} tickCount={5} tickFormatter={(v) => watts(v, lng)}
              stroke="var(--ink-600)" tick={{ fill: 'var(--ink-600)', fontSize: 12 }} tickLine={false} axisLine={false}
            />
            {gapPeriods.map((g) => (
              <ReferenceArea key={`g${g.from}`} x1={g.from} x2={g.to} fill="var(--ink-300)" fillOpacity={0.55} stroke="none" ifOverflow="hidden" />
            ))}
            {lossPeriods.map((l) => (
              <ReferenceArea key={`l${l.from}`} x1={l.from} x2={l.to} fill="var(--alert-600)" fillOpacity={0.14} stroke="none" ifOverflow="hidden" />
            ))}
            {hasBand && <Area dataKey="band" type="monotone" stroke="none" fill="var(--primary-100)" fillOpacity={1} isAnimationActive={false} activeDot={false} legendType="none" />}
            {hasBand && <Line dataKey="expected" type="monotone" stroke="var(--ink-400)" strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} isAnimationActive={false} connectNulls={false} />}
            <Line dataKey="p" type="monotone" stroke="var(--primary-600)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, fill: 'var(--primary-600)' }} isAnimationActive={false} connectNulls={false} />
            <Tooltip content={tip} cursor={{ stroke: 'var(--ink-400)' }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="chart__summary">{summary}</figcaption>
      <ul className="chart__legend">
        <li><span className="chart__swatch chart__swatch--actual" aria-hidden="true" />{t('chart.actual')}</li>
        {hasBand && <li><span className="chart__swatch chart__swatch--expected" aria-hidden="true" />{t('chart.expected')}</li>}
        {hasBand && <li><span className="chart__swatch chart__swatch--band" aria-hidden="true" />{t('chart.band')}</li>}
        {lossPeriods.length > 0 && <li className="chart__flag chart__flag--loss"><TriangleAlert aria-hidden="true" />{t('chart.loss')}</li>}
        {gapPeriods.length > 0 && <li className="chart__flag"><WifiOff aria-hidden="true" />{t('chart.gap')}</li>}
      </ul>
    </figure>
  );
}
