// D10 savings tracker (PLAN.md assumption 10): the baseline period is the first 14 days of data after pairing,
// the current period is the last 30 days, compared per day so different lengths are fair. Estimates, never promises.
import { DAY } from './time.js';
import { THRESHOLDS } from '../config/thresholds.js';

export function savingsPeriods(dataStart, now) {
  const { baselineDays, currentDays } = THRESHOLDS.savings;
  const baselineEnd = dataStart + baselineDays * DAY;
  if (now < baselineEnd + DAY) return null; // under 14 days of readings (plus one day to compare): no savings yet
  const currentStart = Math.max(now - currentDays * DAY, baselineEnd);
  return { baseline: [dataStart, baselineEnd], current: [currentStart, now] };
}

export function savingsFrom({ baselineKwh, baselineDays, currentKwh, currentDays, tariff }) {
  const baselinePerDay = baselineKwh / baselineDays;
  const currentPerDay = currentKwh / currentDays;
  const savedPerDay = baselinePerDay - currentPerDay;
  const savedKwh = savedPerDay * currentDays;
  return { baselinePerDay, currentPerDay, savedKwh, savedPhp: Math.round(savedKwh * tariff * 100) / 100 };
}

// Resolved loss events and the pesos they recovered (kWh and pesos lost that stopped once the event was resolved).
export function resolvedLossSummary(alerts, from, to) {
  const list = alerts.filter((a) => a.status === 'resolved' && a.resolvedAt >= from && a.resolvedAt <= to);
  return {
    count: list.length,
    lossKwh: list.reduce((s, a) => s + a.lossKwh, 0),
    lossPhp: list.reduce((s, a) => s + a.lossPhp, 0),
  };
}
