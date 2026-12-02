// Selectors enforce the access rules of spec Section 3 (Row Level Security, roles owner and admin):
// an owner can never select another establishment's data. Device keys are hashed and never leave the store.
import { DAY, HOUR, MIN, dayStart, floorTo, monthStart, nextMonthStart } from '../lib/time.js';
import { THRESHOLDS as T } from '../config/thresholds.js';
import { canReadEstablishment } from '../lib/permissions.js';
import { expectedAt, expectedKwhBetween, learningStatus } from '../lib/baseline.js';
import { establishmentStatus, unitOnline } from '../lib/status.js';
import { budgetState, costOf, projectMonthEnd } from '../lib/billing.js';
import { resolvedLossSummary, savingsFrom, savingsPeriods } from '../lib/savings.js';
import { ctxFromState, windowsFor } from '../sim/ai.js';
import { getModel } from '../sim/modelRegistry.js';
import { labelCounts, previousRun, stagedComparison } from '../lib/models.js';
import { StoreError } from './errors.js';

export function requireSession(state) {
  if (!state.session) throw new StoreError('unauthenticated');
  return state.session;
}
// ---------- who is signed in (spec D1) ----------
export const currentUser = (state) => state.users.find((u) => u.id === state.session?.userId) ?? null;
// What decides where a visitor may go (lib/permissions.js areaFor). Takes the pieces so a screen can read each slice separately.
export function visitorFrom(session, consents, establishments) {
  if (!session) return { session: null, hasConsent: false, hasEstablishment: false, hasUnit: false };
  return {
    session,
    hasConsent: consents.some((c) => c.userId === session.userId && c.version === T.consent.version),
    hasEstablishment: establishments.some((e) => e.ownerId === session.userId && e.setupDone),
    hasUnit: establishments.some((e) => e.ownerId === session.userId && e.setupDone && e.deviceId),
  };
}
export const visitorOf = (state) => visitorFrom(state.session, state.consents, state.establishments);
// The signed-in owner's accepted consent: document version and time (shown later in Settings, Privacy and data).
export const consentOf = (state) => state.consents.find((c) => c.userId === state.session?.userId) ?? null;
// Only the presenter panel reads this (it stands in for the email that carries the code).
export const pendingResetCode = (state, email) => state.auth.resets[String(email ?? '').trim().toLowerCase()]?.code ?? null;

export const establishmentOf = (state, id) => state.establishments.find((e) => e.id === id) ?? null;
export const deviceOf = (state, estId) => state.devices.find((d) => d.establishmentId === estId) ?? null;

export function visibleEstablishments(state) {
  const session = state.session;
  if (!session) return [];
  return state.establishments.filter((e) => canReadEstablishment(session, e));
}
// `system` is for the simulated unit and AI service, which are not users and act on their own establishment's data.
const resolveEst = (state, estId, system) => (system ? establishmentOf(state, estId) : readableEstablishment(state, estId));
export function readableEstablishment(state, estId) {
  requireSession(state);
  const est = establishmentOf(state, estId);
  if (!est) throw new StoreError('not_found');
  if (!canReadEstablishment(state.session, est)) throw new StoreError('forbidden');
  return est;
}
// The owner's own establishment (an owner has exactly one).
export function ownEstablishment(state) {
  const s = requireSession(state);
  return s.role === 'owner' ? state.establishments.find((e) => e.ownerId === s.userId) ?? null : null;
}

// ---------- unit and data quality ----------
export function unitStatus(state, deviceId, now) {
  const d = state.devices.find((x) => x.id === deviceId);
  if (!d) return null;
  // PLAN.md 5.5: the unit counts as Offline after 3 minutes without an upload. A lost Wi-Fi flag shows at once; Offline follows.
  const offline = !unitOnline(d.lastSeen, now, T.live.offlineAfterMin);
  const open = state.gaps.filter((g) => g.deviceId === deviceId && g.filledAt == null);
  return {
    deviceId, establishmentId: d.establishmentId, online: !offline, lastSeen: d.lastSeen, wifi: d.wifi, sd: d.sd, firmware: d.firmware,
    gaps: open.length, gapList: open.map((g) => ({ from: g.from, to: g.to, lost: Boolean(g.lost) })),
  };
}
// The unit's latest accepted reading at time `now`, rebuilt from the load model (readings are never stored). Null until the unit
// has uploaded its first record after pairing.
export function latestRecord(state, estId, now, system = false) {
  resolveEst(state, estId, system);
  const device = deviceOf(state, estId);
  if (!device) return null;
  const t = Math.min(now, device.lastAcceptedTs ?? 0);
  if (!(t > device.pairedAt)) return null;
  const rec = getModel(state, estId).records(t - 4999, t).pop();
  return rec ? { ts: Date.parse(rec.ts), v: rec.v, i: rec.i, p: rec.p, pf: rec.pf, f: rec.f, kwh: rec.kwh } : null;
}

// Share of expected readings received in the last 30 days (unfilled gap minutes subtracted).
export function dataQuality(state, deviceId, now) {
  const d = state.devices.find((x) => x.id === deviceId);
  if (!d) return null;
  const from = Math.max(now - 30 * DAY, d.pairedAt);
  const total = now - from;
  if (total <= 0) return { pct: 100, band: 'good' };
  let missing = 0;
  for (const g of state.gaps) {
    if (g.deviceId !== deviceId || g.filledAt != null) continue;
    const a = Math.max(g.from, from);
    const b = Math.min(g.to ?? now, now);
    if (b > a) missing += b - a;
  }
  const pct = Math.max(0, Math.round(((total - missing) / total) * 1000) / 10);
  return { pct, band: pct >= T.dataQuality.goodPct ? 'good' : pct >= T.dataQuality.fairPct ? 'fair' : 'poor' };
}

// ---------- readings (spec /readings) ----------
const memo = new WeakMap();
function memoised(state, key, fn) {
  let byGaps = memo.get(state.gaps);
  if (!byGaps) memo.set(state.gaps, (byGaps = new Map()));
  const full = `${state.meta.dataVersion}|${key}`;
  if (!byGaps.has(full)) {
    if (byGaps.size > 200) byGaps.clear();
    byGaps.set(full, fn());
  }
  return byGaps.get(full);
}

const BUCKET = { '1min': MIN, hour: HOUR, day: DAY };

// Aggregates are computed on demand from the load model and shown as missing where data was not received.
export function readings(state, estId, { from, to, resolution = '1min', expected = false }, now, system = false) {
  const est = resolveEst(state, estId, system);
  if (!BUCKET[resolution]) throw new StoreError('invalid');
  const lo = Math.max(from, est.dataStart);
  const hi = Math.min(to, now, est.unitRemovedAt ?? Infinity);
  const rows = memoised(state, `r|${estId}|${resolution}|${lo}|${hi}`, () => {
    const model = getModel(state, estId);
    const device = deviceOf(state, estId);
    const gaps = state.gaps.filter((g) => device && g.deviceId === device.id && g.filledAt == null);
    const missingAt = (t) => gaps.some((g) => t >= g.from && t < (g.to ?? now));
    const buckets = new Map();
    for (const r of model.minutes(lo, hi)) {
      const start = resolution === 'day' ? dayStart(r.t) : floorTo(r.t, BUCKET[resolution]);
      let b = buckets.get(start);
      if (!b) buckets.set(start, (b = { ts: start, n: 0, got: 0, p: 0, pMin: Infinity, pMax: 0, v: 0, i: 0, pf: 0 }));
      b.n++;
      if (missingAt(r.t)) continue;
      b.got++;
      b.p += r.p; b.v += r.v; b.i += r.i; b.pf += r.pf;
      b.pMin = Math.min(b.pMin, r.p);
      b.pMax = Math.max(b.pMax, r.p);
    }
    return [...buckets.values()].sort((a, b) => a.ts - b.ts).map((b) => (b.got === 0
      ? { ts: b.ts, missing: true, coverage: 0 }
      : { ts: b.ts, missing: false, coverage: b.got / b.n, p_mean: b.p / b.got, p_min: b.pMin, p_max: b.pMax, v_mean: b.v / b.got, i_mean: b.i / b.got, pf_mean: b.pf / b.got, kwh: b.p / 60000 }));
  });
  return expected ? withExpectedBand(state, est, rows, now) : rows;
}

// The expected band of the baseline for each row (A2): the expected power, and the limit above which a window counts as above normal
// (the same rule detection uses). No band while the establishment is still learning.
function withExpectedBand(state, est, rows, now) {
  const baseline = state.baselines[est.id];
  if (!baseline || learningStatus(est.dataStart, now).learning) return rows;
  const sp = state.specialDays.filter((s) => s.establishmentId === est.id);
  const { deviationLimit, minExcessW } = T.baseline;
  return rows.map((r) => {
    const x = expectedAt(baseline, r.ts, est.hours, sp);
    if (!x) return r;
    return { ...r, expected: Math.round(x.e), lo: Math.round(Math.max(0, x.e - deviationLimit * x.s)), hi: Math.round(x.e + Math.max(deviationLimit * x.s, minExcessW)) };
  });
}

// ---------- summary (spec /summary): today, month to date, projection ----------
export function summary(state, estId, now, system = false) {
  const est = resolveEst(state, estId, system);
  const device = deviceOf(state, estId);
  const model = getModel(state, estId);
  const tEnd = device ? Math.min(now, device.lastAcceptedTs ?? now) : Math.min(now, est.unitRemovedAt ?? now);
  const kwhFrom = (t0) => Math.max(0, model.kwhAt(tEnd) - model.kwhAt(Math.max(t0, est.dataStart)));
  const todayKwh = kwhFrom(dayStart(now));
  const mStart = Math.max(monthStart(now), est.dataStart);
  const mtdKwh = kwhFrom(monthStart(now));
  const learning = learningStatus(est.dataStart, now);
  const baseline = state.baselines[estId];
  const out = {
    establishmentId: estId, asOf: tEnd, tariff: est.tariff, learning,
    status: statusOf(state, est, now, learning),
    today: { kwh: todayKwh, php: costOf(todayKwh, est.tariff) },
    month: { kwh: mtdKwh, php: costOf(mtdKwh, est.tariff), projectedKwh: null, projectedPhp: null, budget: null, budgetPhp: est.budget ?? null },
  };
  if (baseline && !learning.learning) {
    const hrs = est.hours;
    const sp = state.specialDays.filter((s) => s.establishmentId === estId);
    const mtdExpected = expectedKwhBetween(baseline, mStart, tEnd, hrs, sp);
    const remaining = expectedKwhBetween(baseline, tEnd, nextMonthStart(now), hrs, sp);
    const p = projectMonthEnd({ mtdKwh, mtdExpectedKwh: mtdExpected, remainingExpectedKwh: remaining });
    out.month.projectedKwh = p.projectedKwh;
    out.month.projectedPhp = costOf(p.projectedKwh, est.tariff);
    out.month.ratio = p.ratio;
    out.month.budget = budgetState(out.month.projectedPhp, est.budget);
  }
  return out;
}

// Normal, Needs attention or Alert (PLAN.md Section 4). Power above the expected band for N windows in a row counts as attention.
function statusOf(state, est, now, learning) {
  const openAlerts = state.alerts.filter((a) => a.establishmentId === est.id && a.status !== 'resolved');
  let aboveBand = false;
  if (!learning.learning && state.baselines[est.id] && deviceOf(state, est.id)) {
    const n = T.home.aboveBandWindows;
    const to = floorTo(now, T.windows.windowMin * MIN);
    const ws = windowsFor(ctxFromState(state, est.id, now), to - n * T.windows.windowMin * MIN, to);
    aboveBand = ws.length === n && ws.every((w) => !w.gap && w.above);
  }
  return establishmentStatus({ openAlerts, aboveBand });
}

// ---------- alerts (spec /alerts) ----------
export function alerts(state, { estId, types, severities, statuses } = {}) {
  const session = requireSession(state);
  const visible = new Set(state.establishments.filter((e) => canReadEstablishment(session, e)).map((e) => e.id));
  if (estId && !visible.has(estId)) throw new StoreError(establishmentOf(state, estId) ? 'forbidden' : 'not_found');
  return state.alerts
    .filter((a) => visible.has(a.establishmentId) && (!estId || a.establishmentId === estId))
    .filter((a) => (!types?.length || types.includes(a.type)) && (!severities?.length || severities.includes(a.severity)) && (!statuses?.length || statuses.includes(a.status)))
    .sort((a, b) => b.startTs - a.startTs);
}
export function alertById(state, id) {
  const a = state.alerts.find((x) => x.id === id);
  if (!a) throw new StoreError('not_found');
  readableEstablishment(state, a.establishmentId);
  return a;
}

// ---------- devices (spec /devices): the key hash never leaves the store ----------
export function devicesList(state, now) {
  requireSession(state);
  const visible = new Set(visibleEstablishments(state).map((e) => e.id));
  return state.devices
    .filter((d) => visible.has(d.establishmentId))
    .map(({ keyHash, ring, ...d }) => ({ ...d, status: unitStatus(state, d.id, now), quality: dataQuality(state, d.id, now), latest: latestRecord(state, d.establishmentId, now) }));
}

// ---------- settings (spec /settings) ----------
export function settingsGet(state, estId) {
  const est = readableEstablishment(state, estId);
  const { hours, tariff, budget, name, barangay, businessType, purok } = est;
  return {
    establishmentId: estId, name, barangay, businessType, purok, hours, tariff, budget, syncState: est.syncState ?? 'synced',
    deletionRequest: state.deletionRequests.find((r) => r.establishmentId === estId) ?? null,
    limits: state.settings[estId].limits, notif: state.settings[estId].notif,
    specialDays: state.specialDays.filter((s) => s.establishmentId === estId),
  };
}

// ---------- savings (D10) ----------
export function savings(state, estId, now, system = false) {
  const est = resolveEst(state, estId, system);
  now = Math.min(now, est.unitRemovedAt ?? now);
  const periods = savingsPeriods(est.dataStart, now);
  if (!periods) return { available: false, daysCollected: learningStatus(est.dataStart, now).daysCollected };
  return memoised(state, `s|${estId}|${floorTo(now, HOUR)}`, () => {
    const model = getModel(state, estId);
    const [b0, b1] = periods.baseline;
    const [c0, c1] = periods.current;
    const result = savingsFrom({
      baselineKwh: model.energyKwh(b0, b1), baselineDays: (b1 - b0) / DAY,
      currentKwh: model.energyKwh(c0, c1), currentDays: (c1 - c0) / DAY, tariff: est.tariff,
    });
    const own = state.alerts.filter((a) => a.establishmentId === estId);
    // Weekly use for the trend: each complete 7 days since the data began, in kWh per day.
    const weekly = [];
    for (let from = est.dataStart; from + 7 * DAY <= now; from += 7 * DAY) weekly.push({ from, to: from + 7 * DAY, kwhPerDay: model.energyKwh(from, from + 7 * DAY) / 7 });
    return { available: true, periods, ...result, weekly, resolved: { ...resolvedLossSummary(own, c0, c1), list: own.filter((a) => a.status === 'resolved' && a.resolvedAt >= c0 && a.resolvedAt <= c1).sort((a, b) => b.resolvedAt - a.resolvedAt) } };
  });
}

// ---------- notifications ----------
export function notificationsOf(state) {
  const s = requireSession(state);
  return state.notifications.filter((n) => n.userId === s.userId).sort((a, b) => b.createdAt - a.createdAt);
}
export const unreadCount = (state) => notificationsOf(state).filter((n) => !n.readAt).length;

// ---------- admin overview (spec /admin/overview) ----------
export function adminOverview(state, now) {
  const s = requireSession(state);
  if (s.role !== 'admin') throw new StoreError('forbidden');
  const week = now - 7 * DAY;
  const labelled = state.feedback.length + state.labels.length;
  const falseCount = state.feedback.filter((f) => f.label === 'false_alarm').length + state.labels.filter((l) => l.label === 'false_alarm').length;
  const current = state.modelRuns.find((r) => r.version === state.ai.currentModelVersion);
  const byType = {};
  for (const a of state.alerts) byType[a.type] = (byType[a.type] ?? 0) + 1;
  return {
    paired: state.devices.length,
    online: state.devices.filter((d) => unitStatus(state, d.id, now).online).length,
    alerts7d: state.alerts.filter((a) => a.startTs >= week).length,
    falseAlarmShare: labelled ? falseCount / labelled : 0,
    alertsByType: byType,
    devices: state.devices.map((d) => ({
      deviceId: d.id, establishmentId: d.establishmentId, name: establishmentOf(state, d.establishmentId).name,
      ...unitStatus(state, d.id, now), quality: dataQuality(state, d.id, now),
    })),
    model: current ? { version: current.version, precision: current.precision, recall: current.recall, f1: current.f1, sites: current.sites } : null,
  };
}

// ---------- export (spec /export) ----------
export function exportRows(state, { kind, estIds, from, to, resolution = '1min' }, now) {
  const s = requireSession(state);
  const allowed = new Set(visibleEstablishments(state).map((e) => e.id));
  const ids = (estIds?.length ? estIds : [...allowed]);
  for (const id of ids) if (!allowed.has(id)) throw new StoreError('forbidden');
  const inRange = (t) => (from == null || t >= from) && (to == null || t <= to);
  if (kind === 'readings') {
    return ids.flatMap((id) => readings(state, id, { from, to, resolution }, now).map((r) => ({ establishmentId: id, ...r })));
  }
  if (kind === 'alerts') return state.alerts.filter((a) => ids.includes(a.establishmentId) && inRange(a.startTs));
  if (s.role !== 'admin') throw new StoreError('forbidden');
  const estOfAlert = (alertId) => state.alerts.find((a) => a.id === alertId)?.establishmentId;
  if (kind === 'feedback') return state.feedback.filter((f) => ids.includes(estOfAlert(f.alertId))).map((f) => ({ ...f, establishmentId: estOfAlert(f.alertId) }));
  if (kind === 'labels') return state.labels.filter((l) => ids.includes(estOfAlert(l.alertId))).map((l) => ({ ...l, establishmentId: estOfAlert(l.alertId) }));
  if (kind === 'model_runs') return state.modelRuns;
  throw new StoreError('invalid');
}

// ---------- admin: establishments, event labels, models (spec D12) ----------
function requireAdmin(state) {
  const s = requireSession(state);
  if (s.role !== 'admin') throw new StoreError('forbidden');
  return s;
}
// One row for each pilot establishment: its owner, unit state, learning, status, data quality and the deletion-requested flag.
export function establishmentsList(state, now) {
  requireAdmin(state);
  return state.establishments.map((e) => {
    const device = deviceOf(state, e.id);
    const learning = learningStatus(e.dataStart, now);
    const owner = state.users.find((u) => u.id === e.ownerId);
    return {
      id: e.id, name: e.name, businessType: e.businessType, purok: e.purok, ownerName: owner?.name ?? '', deviceId: device?.id ?? null,
      unit: device ? unitStatus(state, device.id, now) : null, quality: device ? dataQuality(state, device.id, now) : null,
      learning, status: device || e.setupDone ? statusOf(state, e, now, learning) : 'normal',
      openAlerts: state.alerts.filter((a) => a.establishmentId === e.id && a.status !== 'resolved').length,
      deletionRequested: state.deletionRequests.some((r) => r.establishmentId === e.id && r.status === 'pending'),
    };
  });
}

// Alerts across every establishment for labelling: unlabelled first (then newest first), with the owner's feedback and the admin's
// label beside each. filters: { estId, type, severity, label } where label is 'unlabelled' or one of the label kinds.
export function eventLabels(state, { estId, type, severity, label } = {}, now) {
  requireAdmin(state);
  const rows = state.alerts
    .filter((a) => (!estId || a.establishmentId === estId) && (!type || a.type === type) && (!severity || a.severity === severity))
    .map((alert) => {
      const adminLabel = state.labels.find((l) => l.alertId === alert.id) ?? null;
      return {
        alert, establishmentName: establishmentOf(state, alert.establishmentId)?.name ?? '', label: adminLabel,
        feedback: state.feedback.find((f) => f.alertId === alert.id) ?? null, comparison: stagedComparison(alert, adminLabel, now),
      };
    })
    .filter((r) => (!label ? true : label === 'unlabelled' ? !r.label : r.label?.label === label));
  return rows.sort((a, b) => (a.label ? 1 : 0) - (b.label ? 1 : 0) || b.alert.startTs - a.alert.startTs);
}

// Model versions with their metrics (A9, A11), the current one, the one a roll back returns to, and the labels the next retrain uses.
export function modelsView(state, now) {
  requireAdmin(state);
  const current = state.ai.currentModelVersion;
  return {
    runs: state.modelRuns, currentVersion: current, previousVersion: previousRun(state.modelRuns, current)?.version ?? null,
    labels: labelCounts(state),
    sites: state.establishments.map((e) => ({ id: e.id, name: e.name, learning: learningStatus(e.dataStart, now).learning })),
  };
}
