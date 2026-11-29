// A1 data preparation: resample 1-minute rows into windows, fill short gaps and flag long ones.
import { MIN } from './time.js';
import { THRESHOLDS } from '../config/thresholds.js';

// rows: [{ t, p, v, i, pf, f, missing? }] one per minute, in order. A run of missing rows no longer than maxFillMin
// is filled by linear interpolation between its neighbours; a longer run stays missing (a gap, never zero load).
export function fillShortGaps(rows, maxFillMin = THRESHOLDS.gaps.fillMaxMin) {
  const out = rows.map((r) => ({ ...r }));
  let i = 0;
  while (i < out.length) {
    if (!out[i].missing) {
      i++;
      continue;
    }
    let j = i;
    while (j < out.length && out[j].missing) j++;
    const len = j - i;
    const before = out[i - 1];
    const after = out[j];
    if (len <= maxFillMin && before && after) {
      for (let k = i; k < j; k++) {
        const f = (k - i + 1) / (len + 1);
        for (const key of ['p', 'v', 'i', 'pf', 'f']) out[k][key] = before[key] + (after[key] - before[key]) * f;
        out[k].missing = false;
        out[k].filled = true;
      }
    }
    i = j;
  }
  return out;
}

// Group minute rows into windows aligned to windowMin. A window with any missing minute is flagged `gap` and skipped by detection.
export function toWindows(rows, windowMin = THRESHOLDS.windows.windowMin) {
  const size = windowMin * MIN;
  const groups = new Map();
  for (const r of rows) {
    const key = Math.floor(r.t / size) * size;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const windows = [];
  for (const [start, list] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    const gap = list.length < windowMin || list.some((r) => r.missing);
    const w = { start, end: start + size, n: list.length, gap };
    if (!gap) {
      const col = (k) => list.map((r) => r[k]);
      const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      w.pMean = mean(col('p'));
      w.pMin = Math.min(...col('p'));
      w.pMedian = [...col('p')].sort((a, b) => a - b)[list.length >> 1];
      w.pMax = Math.max(...col('p'));
      w.vMean = mean(col('v'));
      w.vMin = Math.min(...col('v'));
      w.vMax = Math.max(...col('v'));
      w.iMean = mean(col('i'));
      w.iMax = Math.max(...col('i'));
      w.pfMean = mean(col('pf'));
      w.pfMin = Math.min(...col('pf'));
      w.rows = list;
    }
    windows.push(w);
  }
  return windows;
}

// Mark rows that fall inside a gap (an interval with no data received; `to` null means still open).
export function markMissing(rows, gaps, now) {
  if (!gaps.length) return rows;
  return rows.map((r) => {
    for (const g of gaps) {
      if (g.filledAt != null) continue;
      if (r.t >= g.from && r.t < (g.to ?? now)) return { ...r, missing: true };
    }
    return r;
  });
}
