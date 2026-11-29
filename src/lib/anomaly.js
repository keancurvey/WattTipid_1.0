// A4 stand-in: a deterministic anomaly score in [0, 1) for how rare a window's peak is for its hour of week.
// (The study's Isolation Forest is not built here; the threshold is configuration.)
import { THRESHOLDS } from '../config/thresholds.js';

export function anomalyScore(window, expected) {
  if (!expected) return 0;
  // A surge is bursty: its peak stands well above the rest of the window. A level that stays high is not a surge.
  if (window.pMax < THRESHOLDS.anomaly.burstRatio * window.pMedian) return 0;
  const usualPeak = Math.max(expected.pk, expected.e, 1);
  const ratio = window.pMax / usualPeak;
  if (ratio <= 1) return 0;
  const x = (ratio - 1) / THRESHOLDS.anomaly.scaleRatio;
  return 1 - 1 / (1 + x * x);
}
export const isAnomalous = (score) => score >= THRESHOLDS.anomaly.threshold;
