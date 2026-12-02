// Model versions and labels (spec A9, A11, D12). Pure functions; the store and the retrain scenario call them.
import { HOUR } from './time.js';

// The versions in the order they were trained. The previous version of `currentVersion` is the one a roll back returns to.
export function previousRun(runs, currentVersion) {
  const i = runs.findIndex((r) => r.version === currentVersion);
  return i > 0 ? runs[i - 1] : null;
}

// The next version after a retrain: a new minor number, the metrics a little better than the last version's (seeded values
// until real results replace them), and the number of labels it was trained with (admin labels plus owner feedback).
export function nextModelRun(runs, now, labelsUsed) {
  const last = runs[runs.length - 1];
  const minor = Number(last.version.split('.')[1]) + 1;
  const bump = (m, d) => (m ? { ...m, precision: Math.min(0.97, +(m.precision + d).toFixed(2)), recall: Math.min(0.97, +(m.recall + d / 2).toFixed(2)), f1: Math.min(0.97, +(m.f1 + (d * 3) / 4).toFixed(2)), falseAlarmsPerDay: Math.max(0.02, +(m.falseAlarmsPerDay - 0.03).toFixed(2)) } : null);
  return {
    version: `v1.${minor}`, trainedAt: now, params: { ...last.params },
    precision: Math.min(0.97, +(last.precision + 0.02).toFixed(2)), recall: Math.min(0.97, +(last.recall + 0.01).toFixed(2)), f1: Math.min(0.97, +(last.f1 + 0.015).toFixed(2)),
    sites: Object.fromEntries(Object.entries(last.sites).map(([k, m]) => [k, bump(m, 0.02)])), labelsUsed,
  };
}

// What the next retrain will use: every admin label and every owner feedback, and how many of the labels are staged events.
export function labelCounts({ labels, feedback }) {
  return { admin: labels.length, owner: feedback.length, staged: labels.filter((l) => l.label === 'staged_event').length, total: labels.length + feedback.length };
}

// A staged event with a known load (PLAN.md assumption 16, spec Section 10 "loss estimate"): the energy of the known load over the
// event, against the kWh the system estimated for it. diffKwh is estimate minus known; pct is that difference of the known energy.
// Null when the label carries no known load.
export function stagedComparison(alert, label, now) {
  if (!label || label.label !== 'staged_event' || !(label.knownLoadW > 0)) return null;
  const end = alert.ongoing && alert.status !== 'resolved' ? now : alert.endTs;
  const hours = Math.max(0, end - alert.startTs) / HOUR;
  const measuredKwh = (label.knownLoadW * hours) / 1000;
  const estimatedKwh = alert.lossKwh;
  const diffKwh = estimatedKwh - measuredKwh;
  return { measuredKwh, estimatedKwh, diffKwh, pct: measuredKwh > 0 ? diffKwh / measuredKwh : null, hours };
}
