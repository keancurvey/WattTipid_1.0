// The simulated AI service. It only calls the pure functions in lib/: it builds windows from the load model (A1),
// runs the rule checks (A3), the baseline test (A2) and the anomaly score (A4), classifies (A5), quantifies (A6),
// merges events and sets severity (A7), and writes alerts with their texts' numbers (A8). Nothing here touches the store:
// every function returns the records to write.
import { MIN, DAY, floorTo } from '../lib/time.js';
import { THRESHOLDS as T } from '../config/thresholds.js';
import { fillShortGaps, toWindows, markMissing } from '../lib/windows.js';
import { buildBaseline, expectedAt, learningStatus, median, quantile } from '../lib/baseline.js';
import { ruleFlags, defaultLimits, voltageDeviationPct } from '../lib/lossRules.js';
import { anomalyScore, isAnomalous } from '../lib/anomaly.js';
import { classify } from '../lib/classify.js';
import { flagRuns, quantify, severity, findMerge, maxSeverity } from '../lib/loss.js';
import { emailDecision, makeNotification } from '../lib/notify.js';
import { getModel } from './modelRegistry.js';

const RANK = { low: 0, medium: 1, high: 2 };
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);

export function makeCtx({ est, model, baseline, settings, device, gaps = [], specialDays = [], excluded = [], now }) {
  const learning = learningStatus(est.dataStart, now).learning;
  return {
    est, model, device, gaps, specialDays, now, learning, excluded,
    hours: est.hours,
    baseline: learning ? null : baseline ?? null,
    limits: { ...defaultLimits(), ...(settings?.limits ?? {}) },
    notif: settings?.notif,
  };
}
export function ctxFromState(state, estId, now) {
  const est = state.establishments.find((e) => e.id === estId);
  const device = state.devices.find((d) => d.establishmentId === estId);
  return makeCtx({
    est, device, now,
    model: getModel(state, estId),
    baseline: state.baselines[estId],
    settings: state.settings[estId],
    gaps: device ? state.gaps.filter((g) => g.deviceId === device.id) : [],
    specialDays: state.specialDays.filter((s) => s.establishmentId === estId),
    // Minutes already explained by a detected event are left out of the drift checks.
    excluded: state.alerts.filter((a) => a.establishmentId === estId && a.source !== 'drift').map((a) => [a.startTs, a.endTs]),
  });
}

// ---------- A1: windows ----------
export function windowsFor(ctx, from, to) {
  const rows = ctx.model.minutes(from, to);
  const windows = toWindows(fillShortGaps(markMissing(rows, ctx.gaps, ctx.now)));
  for (const w of windows) {
    if (w.gap) continue;
    w.closed = !ctx.model.isOpen(w.start + 2 * MIN);
    w.flags = ruleFlags(w, ctx.limits);
    w.exp = expectedAt(ctx.baseline, w.start, ctx.hours, ctx.specialDays);
    w.above = false;
    w.anomalous = false;
    if (w.exp) {
      const excess = w.pMean - w.exp.e;
      w.excess = excess;
      w.above = excess >= T.baseline.minExcessW && excess / w.exp.s >= T.baseline.deviationLimit;
      w.anomalous = isAnomalous(anomalyScore(w, w.exp));
    }
  }
  return windows;
}

// ---------- A3 to A5, A7: flagged windows become events ----------
function candidateKinds(ctx, rulesOnly) {
  const P = T.persistence;
  const kinds = [
    { fn: (w) => w.flags.voltage, min: P.voltageWindows, sig: (run) => ({ voltage: run[0].flags.voltage }) },
    { fn: (w) => w.flags.overCurrent, min: P.overCurrentWindows, sig: () => ({ overCurrent: true }) },
    { fn: (w) => w.flags.loadLimit, min: P.loadLimitWindows, sig: () => ({ loadLimit: true }) },
    { fn: (w) => w.flags.lowPf, min: P.powerFactorWindows, sig: () => ({ lowPf: true }) },
  ];
  if (!rulesOnly && ctx.baseline) {
    kinds.push({
      fn: (w) => w.above, min: P.windows,
      sig: (run) => ({ aboveBaseline: true, closed: run.filter((w) => w.closed).length >= run.length / 2, excessRatio: mean(run.map((w) => w.excess / Math.max(w.exp.e, 1))) }),
    });
    kinds.push({ fn: (w) => w.anomalous, min: P.anomalyWindows, sig: () => ({ anomalous: true }) });
  }
  return kinds;
}

// Minute-level start and end of a rule event, so a 2-minute surge is not stretched to a whole window.
function refine(ctx, type, windows) {
  const first = windows[0].start;
  const last = windows[windows.length - 1].end;
  const L = ctx.limits;
  const test = {
    voltageFault: (r) => r.v < L.voltageLow || r.v > L.voltageHigh,
    abnormalSpike: (r) => r.i > L.ratedAmps * T.current.overFraction || r.p > 1.5 * (windows[0].exp?.pk ?? ctx.model.profile.peak),
    lowPowerFactor: (r) => r.pf < L.pfLimit,
  }[type];
  if (!test) return { start: first, end: last };
  const rows = windows.flatMap((w) => w.rows).filter(test);
  if (!rows.length) return { start: first, end: last };
  return { start: rows[0].t, end: rows[rows.length - 1].t + MIN };
}

export function detectEvents(ctx, windows, { rulesOnly = false } = {}) {
  const found = [];
  for (const k of candidateKinds(ctx, rulesOnly)) {
    for (const run of flagRuns(windows, k.fn, k.min)) {
      const type = classify(k.sig(run));
      if (type) found.push({ type, windows: run });
    }
  }
  // Candidates of the same type that overlap or touch are one event.
  found.sort((a, b) => a.windows[0].start - b.windows[0].start);
  const merged = [];
  for (const c of found) {
    const prev = merged.find((m) => m.type === c.type && c.windows[0].start <= m.windows[m.windows.length - 1].end);
    if (prev) {
      const byStart = new Map(prev.windows.concat(c.windows).map((w) => [w.start, w]));
      prev.windows = [...byStart.values()].sort((a, b) => a.start - b.start);
    } else merged.push({ type: c.type, windows: [...c.windows] });
  }
  return merged.map((m) => {
    const { start, end } = refine(ctx, m.type, m.windows);
    return eventMetrics(ctx, { type: m.type, start, end, windows: m.windows, source: m.type === 'voltageFault' || m.type === 'lowPowerFactor' ? 'rules' : 'baseline' });
  });
}

// ---------- A6 and A8: numbers of an event ----------
export function eventMetrics(ctx, ev) {
  const { type, start, end, windows } = ev;
  const tariff = ctx.est.tariff;
  const q = quantify(windows, (w) => w.exp?.e ?? w.pMean, tariff);
  const rows = windows.flatMap((w) => w.rows ?? []).filter((r) => r.t >= start && r.t < end);
  const use = rows.length ? rows : windows.flatMap((w) => w.rows ?? []);
  const peakRow = use.reduce((a, r) => (r.p > a.p ? r : a), use[0]);
  const L = ctx.limits;
  const out = { ...ev, ...q, tariff, peakW: Math.round(peakRow.p), durationMin: Math.round((end - start) / MIN) };
  const amps = Math.max(...use.map((r) => r.i));
  out.overCurrent = amps > L.ratedAmps * T.current.overFraction;
  if (type === 'afterHours') out.params = { x: Math.max(0, q.actualW - q.expectedW), start, end };
  if (type === 'abnormalSpike') {
    const usual = windows[0].exp?.pk ?? q.expectedW;
    out.params = { peak: Math.round(peakRow.p), time: peakRow.t, x: Math.max(0, Math.round(peakRow.p - usual)) };
    out.expectedW = Math.round(usual);
    out.actualW = Math.round(peakRow.p);
  }
  if (type === 'lowPowerFactor') {
    out.params = { pf: mean(use.map((r) => r.pf)), durationMin: out.durationMin, limit: L.pfLimit };
  }
  if (type === 'voltageFault') {
    const low = use.reduce((a, r) => (r.v < a.v ? r : a), use[0]);
    const high = use.reduce((a, r) => (r.v > a.v ? r : a), use[0]);
    const lowDev = Math.abs(low.v - T.voltage.nominal);
    const highDev = Math.abs(high.v - T.voltage.nominal);
    const worst = lowDev >= highDev ? low : high;
    out.voltageDev = voltageDeviationPct(worst.v);
    out.params = { direction: worst === low ? 'low' : 'high', v: worst.v, time: worst.t, low: L.voltageLow, high: L.voltageHigh };
  }
  out.severity = severity({ type, durationMin: out.durationMin, lossPhp: out.lossPhp, voltageDeviationPct: out.voltageDev ?? 0, overCurrent: out.overCurrent });
  return out;
}

// Numbers for an event whose type and interval are known (the seed uses this for its history, so history and live alerts agree).
export function metricsForInterval(ctx, type, start, end) {
  const windows = windowsFor(ctx, floorTo(start, 5 * MIN), floorTo(end, 5 * MIN) + 5 * MIN).filter((w) => !w.gap);
  return eventMetrics(ctx, { type, start, end, windows, source: type === 'voltageFault' || type === 'lowPowerFactor' ? 'rules' : 'baseline' });
}

// ---------- Drift checks (base load drift, equipment inefficiency drift) on rolling days ----------
// A creeping base load lifts the whole floor of the closed-hours load; longer cooling on-time raises the average
// while the floor (the 10th percentile) stays where it was. That difference tells the two apart.
function dayMetrics(ctx, a, b, excluded) {
  for (const g of ctx.gaps) if (g.filledAt == null && a < (g.to ?? ctx.now) && b > g.from) return null;
  const rows = ctx.model.minutes(a, b).filter((r) => !excluded.some(([x, y]) => r.t >= x && r.t < y));
  if (rows.length < 1000) return null;
  const closed = rows.filter((r) => !ctx.model.isOpen(r.t)).map((r) => r.p);
  if (closed.length < 300) return null;
  let min15 = Infinity;
  let sum = 0;
  for (let i = 0; i < rows.length; i++) {
    sum += rows[i].p;
    if (i >= 15) sum -= rows[i - 15].p;
    if (i >= 14) min15 = Math.min(min15, sum / 15);
  }
  return { dayMin: min15, closedMean: mean(closed), floor: quantile(closed, 0.1) };
}

export function driftEvents(ctx, found = []) {
  if (ctx.learning || !ctx.baseline) return [];
  const D = T.drift;
  if (ctx.now - ctx.est.dataStart < (D.referenceToDays + 1) * DAY) return [];
  const excluded = ctx.excluded.concat(found.map((e) => [e.start, e.end]));
  const days = [];
  for (let k = 0; k < D.referenceToDays; k++) days.push(dayMetrics(ctx, ctx.now - (k + 1) * DAY, ctx.now - k * DAY, excluded));
  const ref = days.slice(D.referenceFromDays).filter(Boolean);
  const rec = days[0];
  if (ref.length < 7 || !rec) return [];
  const refMin = median(ref.map((d) => d.dayMin));
  const refMean = median(ref.map((d) => d.closedMean));
  const refFloor = median(ref.map((d) => d.floor));
  const riseMin = (d) => d.dayMin - refMin;
  const riseMean = (d) => d.closedMean - refMean;
  const riseFloor = rec.floor - refFloor;
  const floorShare = riseMean(rec) > 0 ? riseFloor / riseMean(rec) : 0;
  // Consecutive recent days (counting back from today) for which a daily value stays above a small step.
  const runOf = (value, step) => {
    let n = 0;
    while (n < days.length && days[n] && value(days[n]) >= step) n++;
    return n;
  };
  const out = [];
  const make = (type, rise, spanDays, params) => {
    const lossKwh = Math.round(0.5 * rise * spanDays * 24) / 1000;
    const lossPhp = Math.round(lossKwh * ctx.est.tariff * 100) / 100;
    out.push({
      type, start: ctx.now - spanDays * DAY, end: ctx.now, source: 'drift', windows: [], tariff: ctx.est.tariff,
      expectedW: Math.round(refMean), actualW: Math.round(refMean + rise), peakW: 0,
      lossKwh, lossPhp, durationMin: Math.round((spanDays * DAY) / MIN), overCurrent: false,
      params, severity: severity({ type, lossPhp }),
    });
  };
  if (riseMin(rec) >= D.baseLoadRiseW && floorShare >= 0.6) {
    const span = 1 + runOf(riseMin, 15);
    make('baseLoadDrift', riseMin(rec), span, { x: Math.round(riseMin(rec)), n: span });
  } else if (riseMean(rec) >= 5 && (riseMean(rec) / refMean) * 100 >= D.inefficiencyPct && floorShare < 0.6) {
    const span = 1 + runOf(riseMean, 5);
    make('inefficiencyDrift', riseMean(rec), span, { x: Math.round((riseMean(rec) / refMean) * 100), n: Math.max(1, Math.round(span / 7)) });
  }
  return out;
}

// The baseline of one establishment: 3-minute window means over the last 28 days, by hour of week and day type.
export function buildEstablishmentBaseline(model, est, specialDays, now, modelVersion) {
  const from = Math.floor((now - 28 * DAY) / (5 * MIN)) * 5 * MIN;
  const samples = [];
  for (let t = Math.max(from, Math.ceil(est.dataStart / (5 * MIN)) * 5 * MIN); t < now - 5 * MIN; t += 5 * MIN) {
    const m = Math.floor(t / MIN);
    const a = model.minute(m + 1).p;
    const b = model.minute(m + 2).p;
    const c = model.minute(m + 3).p;
    samples.push({ t: t + 2 * MIN, p: (a + b + c) / 3, pk: Math.max(a, b, c) });
  }
  return buildBaseline(samples, { hours: est.hours, specialDays, now, modelVersion });
}

// ---------- A7: write alerts ----------
function newAlert(ctx, ev, now) {
  return {
    id: `al-${ctx.est.id}-${ev.type}-${ev.start}`,
    establishmentId: ctx.est.id,
    deviceId: ctx.device?.id ?? null,
    type: ev.type, severity: ev.severity, status: 'new',
    startTs: ev.start, endTs: ev.end, ongoing: ev.end >= now - 5 * MIN,
    expectedW: ev.expectedW, actualW: ev.actualW, peakW: ev.peakW, lossKwh: ev.lossKwh, lossPhp: ev.lossPhp, tariff: ev.tariff,
    params: ev.params, source: ev.source,
    createdAt: now, updatedAt: now, acknowledgedAt: null, resolvedAt: null, resolveNote: null, snoozedUntil: null,
    feedback: null, emailNotificationId: null,
    timeline: [{ ts: now, status: 'new' }],
    syncState: 'synced', clientId: `c-${ctx.est.id}-${ev.start}`,
  };
}

/**
 * Turn events into alert and notification records. Returns { alerts, notifications, merged } where `alerts` holds
 * every created or changed alert. A repeat flag updates the open alert; a resolved alert is left alone.
 */
export function writeAlerts(state, ctx, events, now) {
  const alerts = [];
  const notifications = [];
  const working = state.alerts.map((a) => a);
  const sentLog = state.notifications.filter((n) => n.establishmentId === ctx.est.id && n.email?.state === 'sent').map((n) => n.email.sentAt);
  const owner = ctx.est.ownerId;
  const notify = (alert, escalated) => {
    // A snoozed alert (D7) keeps its bell entry but raises no banner and sends no email until the snooze ends.
    const snoozed = alert.snoozedUntil != null && alert.snoozedUntil > now;
    const email = snoozed ? { state: 'none' } : emailDecision({ now, settings: ctx.notif, kind: 'alert', type: alert.type, severity: alert.severity, sentLog });
    if (email.state === 'sent') sentLog.push(now);
    const n = makeNotification({
      userId: owner, establishmentId: ctx.est.id, kind: 'alert', now, email,
      params: { alertId: alert.id, type: alert.type, severity: alert.severity, escalated },
      banner: alert.severity === 'high' && !snoozed,
    });
    notifications.push(n);
    if (email.state !== 'none') alert.emailNotificationId = n.id;
  };
  for (const ev of events) {
    const existing = findMerge(working, ctx.est.id, ev.type, ev.start, ev.end);
    if (existing && existing.status === 'resolved') continue;
    if (existing) {
      const covers = ev.start <= existing.startTs + T.severity.mergeGapMin * MIN;
      const sev = maxSeverity(existing.severity, ev.severity);
      const next = {
        ...existing,
        startTs: Math.min(existing.startTs, ev.start),
        endTs: Math.max(existing.endTs, ev.end),
        ongoing: ev.end >= now - 5 * MIN,
        severity: sev,
        lossKwh: covers ? ev.lossKwh : Math.max(existing.lossKwh, ev.lossKwh),
        lossPhp: covers ? ev.lossPhp : Math.max(existing.lossPhp, ev.lossPhp),
        expectedW: covers ? ev.expectedW : existing.expectedW,
        actualW: covers ? ev.actualW : existing.actualW,
        peakW: Math.max(existing.peakW ?? 0, ev.peakW ?? 0),
        params: ev.type === 'afterHours' ? { ...ev.params, start: Math.min(existing.startTs, ev.start) } : ev.params,
        updatedAt: now,
      };
      const changed = JSON.stringify({ ...next, updatedAt: 0 }) !== JSON.stringify({ ...existing, updatedAt: 0 });
      if (!changed) continue;
      if (RANK[sev] > RANK[existing.severity] && sev === 'high' && !existing.emailNotificationId) notify(next, true);
      working[working.indexOf(existing)] = next;
      alerts.push(next);
    } else {
      const alert = newAlert(ctx, ev, now);
      notify(alert, false);
      working.push(alert);
      alerts.push(alert);
    }
  }
  return { alerts, notifications };
}

// Detect over a range (used by the cycle, by forced runs and when late data arrives). Windows are recomputed from the model,
// so a filled gap is never treated as zero load.
export function detect(state, estId, from, to, now, { rulesOnly = false, drift = false } = {}) {
  const ctx = ctxFromState(state, estId, now);
  if (!ctx.device) return { alerts: [], notifications: [] };
  let a = floorTo(from, 5 * MIN);
  const b = floorTo(to, 5 * MIN);
  let events = [];
  for (let pass = 0; pass < 2; pass++) {
    events = b > a ? detectEvents(ctx, windowsFor(ctx, a, b), { rulesOnly }) : [];
    // An event that continues an older alert is re-measured from that alert's start, so the numbers cover the whole event.
    const older = events
      .map((ev) => findMerge(state.alerts, estId, ev.type, ev.start, ev.end))
      .filter((x) => x && x.status !== 'resolved' && x.startTs < a && x.source !== 'drift');
    if (!older.length) break;
    a = floorTo(Math.min(...older.map((x) => x.startTs)), 5 * MIN) - 5 * MIN;
  }
  if (drift) events = events.concat(driftEvents(ctx, events));
  return writeAlerts(state, ctx, events, now);
}

// One AI cycle (every 15 minutes) or one rule scan (every minute) for every paired establishment.
export function runCycle(state, now, { mode = 'full', estIds } = {}) {
  const out = { alerts: [], notifications: [], processedUntil: {} };
  const to = floorTo(now, T.windows.windowMin * MIN);
  for (const est of state.establishments) {
    if (estIds && !estIds.includes(est.id)) continue;
    if (!state.devices.some((d) => d.establishmentId === est.id)) continue;
    const done = state.ai.processedUntil[est.id] ?? to;
    const from = Math.max(done - 30 * MIN, to - T.windows.lookbackMin * MIN);
    const rulesOnly = mode === 'rules';
    const r = detect(state, est.id, rulesOnly ? Math.max(from, to - 30 * MIN) : from, to, now, { rulesOnly, drift: !rulesOnly });
    out.alerts.push(...r.alerts);
    out.notifications.push(...r.notifications);
    if (!rulesOnly) out.processedUntil[est.id] = to;
  }
  return out;
}
