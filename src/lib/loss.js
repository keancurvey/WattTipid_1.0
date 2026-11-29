// A6 quantification, A7 event merge, persistence and severity.
import { MIN } from './time.js';
import { THRESHOLDS } from '../config/thresholds.js';

// Runs of consecutive windows for which flagFn is true. A gap or an unflagged window ends a run.
export function flagRuns(windows, flagFn, minWindows) {
  const runs = [];
  let cur = [];
  const close = () => {
    if (cur.length >= minWindows) runs.push(cur);
    cur = [];
  };
  for (const w of windows) {
    const adjacent = cur.length && cur[cur.length - 1].end === w.start;
    if (!w.gap && flagFn(w)) {
      if (cur.length && !adjacent) close();
      cur.push(w);
    } else close();
  }
  close();
  return runs;
}

// loss kWh = (actual power - expected power) x duration, summed over windows (signed, then never below zero).
// loss pesos = loss kWh x tariff. Expected comes from the baseline (or the caller's expected function).
export function quantify(windows, expectedFn, tariff) {
  let wh = 0;
  let expectedSum = 0;
  let actualSum = 0;
  let count = 0;
  for (const w of windows) {
    if (w.gap) continue;
    const exp = expectedFn(w);
    if (exp == null) continue;
    const hours = (w.end - w.start) / 3600000;
    wh += (w.pMean - exp) * hours;
    expectedSum += exp;
    actualSum += w.pMean;
    count++;
  }
  const lossKwh = Math.max(0, wh / 1000);
  return {
    lossKwh: round(lossKwh, 3),
    lossPhp: round(lossKwh * tariff, 2),
    expectedW: count ? Math.round(expectedSum / count) : 0,
    actualW: count ? Math.round(actualSum / count) : 0,
  };
}
const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

// A7 severity (PLAN.md Section 5.11). Drift types use the pesos rule only.
export function severity({ type, durationMin = 0, lossPhp = 0, voltageDeviationPct = 0, overCurrent = false }) {
  const s = THRESHOLDS.severity;
  const drift = type === 'baseLoadDrift' || type === 'inefficiencyDrift';
  if (overCurrent || voltageDeviationPct >= s.voltageDeviationPct) return 'high';
  if (lossPhp >= s.highPhp || (!drift && durationMin >= s.highMin)) return 'high';
  if (lossPhp >= s.mediumPhp || (!drift && durationMin >= s.mediumMin)) return 'medium';
  return 'low';
}
const RANK = { low: 0, medium: 1, high: 2 };
export const maxSeverity = (a, b) => (RANK[a] >= RANK[b] ? a : b);

// Merge a candidate event into an existing alert of the same establishment and type: a repeat flag extends the open alert
// instead of creating another (A7). A resolved alert is never reopened and never duplicated while the same event goes on.
export function findMerge(alerts, estId, type, start, end, gapMin = THRESHOLDS.severity.mergeGapMin) {
  const gap = gapMin * MIN;
  return alerts.find((a) => a.establishmentId === estId && a.type === type && start <= a.endTs + gap && end >= a.startTs - gap) ?? null;
}
