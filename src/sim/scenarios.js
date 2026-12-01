// The scenario catalog (PLAN.md Section 6). Every scenario writes real records through the store, so the same code paths run
// as in the live product. "Quick" places an event in the past and plays it as a time-lapse (an alert about 40 s after Start);
// "Realistic" starts the event now and lets the 15-minute AI cycle and the one-minute rule scan find it.
import { DAY, HOUR, MIN, dayStart, floorTo, monthStart, weekday } from '../lib/time.js';
import { SCENARIO_TIMING as S } from '../config/thresholds.js';
import { isOpenAt } from '../lib/baseline.js';
import { emailDecision, makeNotification } from '../lib/notify.js';
import { applyAiResult, ensureOpenGap, refreshBaselines, unitTick } from './runtime.js';
import { detect } from './ai.js';
import * as sel from '../store/selectors.js';

export const SCENARIOS = [
  { id: 'loss.afterHours', section: 'scenarios', kind: 'run', labelKey: 'scenarios.lossAfterHours' },
  { id: 'loss.baseDrift', section: 'scenarios', kind: 'run', labelKey: 'scenarios.lossBaseDrift' },
  { id: 'loss.spike', section: 'scenarios', kind: 'run', labelKey: 'scenarios.lossSpike' },
  { id: 'loss.inefficiency', section: 'scenarios', kind: 'run', labelKey: 'scenarios.lossInefficiency' },
  { id: 'loss.lowPf', section: 'scenarios', kind: 'run', labelKey: 'scenarios.lossLowPf' },
  { id: 'loss.voltage', section: 'scenarios', kind: 'run', labelKey: 'scenarios.lossVoltage' },
  { id: 'budget.projection', section: 'scenarios', kind: 'instant', labelKey: 'scenarios.budgetProjection' },
  { id: 'summary.ready', section: 'scenarios', kind: 'instant', labelKey: 'scenarios.summaryReady' },
  { id: 'unit.wifiDrops', section: 'unit', kind: 'run', labelKey: 'scenarios.unitWifiDrops' },
  { id: 'unit.wifiReturns', section: 'unit', kind: 'instant', labelKey: 'scenarios.unitWifiReturns' },
  { id: 'unit.lateUpload', section: 'unit', kind: 'run', labelKey: 'scenarios.unitLateUpload' },
  { id: 'unit.weakWifi', section: 'unit', kind: 'instant', labelKey: 'scenarios.unitWeakWifi' },
  { id: 'unit.cardMissing', section: 'unit', kind: 'instant', labelKey: 'scenarios.unitCardMissing' },
  { id: 'admin.retrain', section: 'retrain', kind: 'run', labelKey: 'scenarios.adminRetrain' },
];
export const scenarioById = (id) => SCENARIOS.find((s) => s.id === id);

// Why a scenario cannot run for this establishment right now (null when it can).
export function unavailableReason(state, id, estId) {
  const est = state.establishments.find((e) => e.id === estId);
  const device = state.devices.find((d) => d.establishmentId === estId);
  if (!est) return 'noEstablishment';
  if (id === 'admin.retrain') return null;
  if (!device) return 'noUnit';
  if (id === 'budget.projection' && !est.budget) return 'noBudget';
  if (id === 'unit.wifiReturns' && device.wifi !== 'lost') return 'wifiNotLost';
  if ((id === 'unit.wifiDrops' || id === 'unit.lateUpload') && device.wifi === 'lost') return 'wifiAlreadyLost';
  if ((id === 'unit.weakWifi') && device.wifi === 'lost') return 'wifiAlreadyLost';
  return null;
}

// The latest closed period of the shop that is long enough to hold the event (needMin minutes). A load left on "after hours"
// has to sit inside one, whatever time the presenter runs it: if the shop closed only a little while ago, the event is placed
// in the previous closed period instead.
function closedAnchor(est, sp, now, needMin) {
  const A = floorTo(now, 5 * MIN);
  const periods = [];
  let t = A;
  while (A - t < 120 * HOUR) {
    if (!isOpenAt(t, est.hours, sp)) {
      let s = t;
      while (A - s < 120 * HOUR && !isOpenAt(s - 5 * MIN, est.hours, sp)) s -= 5 * MIN;
      periods.push({ s, e: t + 5 * MIN, ongoing: t === A });
      t = s - 5 * MIN;
    } else t -= 5 * MIN;
  }
  const fit = periods.find((p) => (p.ongoing ? A : p.e) - p.s >= needMin * MIN) ?? periods[periods.length - 1] ?? { s: A - needMin * MIN, e: A, ongoing: true };
  const closedNow = fit.ongoing;
  return { A, closedNow, closedStart: fit.s, anchor: closedNow ? A : fit.e - 10 * MIN };
}

// True when the shop is closed now and stays closed for the next `minutes` (a Realistic event starts now and runs that long).
function closedFor(est, sp, A, minutes) {
  for (let t = A; t < A + minutes * MIN; t += 5 * MIN) if (isOpenAt(t, est.hours, sp)) return false;
  return true;
}

let runCounter = 0;
const round10 = (x) => Math.round(x / 10) * 10;

// ---------- timelines ----------
function buildSteps(state, id, est, now, timing) {
  const A = floorTo(now, 5 * MIN);
  const quick = timing === 'quick';
  const T = S.quick;
  const sp = state.specialDays.filter((x) => x.establishmentId === est.id);
  const profile = state.profiles[est.id];
  const injId = `inj-run-${now}-${runCounter++}`;
  const inject = (at, inj) => ({ at, op: 'inject', args: { inj: { id: injId, ...inj } } });
  const reshape = (at, patch) => ({ at, op: 'reshape', args: { id: injId, patch } });
  const cycle = (at, from) => ({ at, op: 'cycle', args: { from } });

  switch (id) {
    case 'loss.afterHours': {
      const extraW = Math.max(S.afterHours.extraW, round10(0.4 * profile.closedBase));
      const c = closedAnchor(est, sp, now, S.afterHours.escalateLeadMin + 5);
      if (!quick && closedFor(est, sp, A, S.afterHours.realisticSpanMin)) return [inject(0, { kind: 'afterHours', start: now, end: now + S.afterHours.realisticSpanMin * MIN, params: { extraW } })];
      const end = c.closedNow ? c.A + 30 * MIN : c.anchor;
      const base = c.closedNow ? c.A : c.anchor;
      const first = Math.max(c.closedStart, base - S.afterHours.leadMin * MIN);
      const second = Math.max(c.closedStart, base - S.afterHours.escalateLeadMin * MIN);
      return [
        inject(0, { kind: 'afterHours', start: first, end, params: { extraW } }),
        cycle(T.alertDelayMs, second - 30 * MIN),
        reshape(T.escalateDelayMs, { start: second }),
        cycle(T.escalateCycleDelayMs, second - 30 * MIN),
      ];
    }
    case 'loss.baseDrift': {
      const D = S.baseDrift;
      const params = { riseW: D.riseW, rampMs: D.rampDays * DAY };
      const first = inject(0, { kind: 'baseDrift', start: now - D.firstLeadDays * DAY, end: now + 10 * DAY, params });
      const full = reshape(quick ? T.escalateDelayMs : S.realistic.escalateMs, { start: now - D.rampDays * DAY });
      return quick ? [first, cycle(T.alertDelayMs, A - HOUR), full, cycle(T.escalateCycleDelayMs, A - HOUR)] : [first, full];
    }
    case 'loss.spike': {
      const D = S.spike;
      if (!quick) return [inject(0, { kind: 'spike', start: now, end: now + D.durationMin * MIN, params: { factor: D.factor } })];
      return [inject(0, { kind: 'spike', start: A - D.leadMin * MIN, end: A - (D.leadMin - D.durationMin) * MIN, params: { factor: D.factor } }), cycle(T.ruleAlertDelayMs, A - 30 * MIN)];
    }
    case 'loss.inefficiency': {
      const D = S.inefficiency;
      return [inject(0, { kind: 'inefficiency', start: now - D.rampDays * DAY, end: now + 10 * DAY, params: { pct: D.pct, rampMs: D.rampDays * DAY } }), ...(quick ? [cycle(T.alertDelayMs, A - HOUR)] : [])];
    }
    case 'loss.lowPf': {
      const D = S.lowPf;
      if (!quick) return [inject(0, { kind: 'lowPf', start: now, end: now + D.realisticSpanMin * MIN, params: { pf: D.pf } })];
      return [inject(0, { kind: 'lowPf', start: A - D.leadMin * MIN, end: A + D.tailMin * MIN, params: { pf: D.pf } }), cycle(T.ruleAlertDelayMs, A - 3 * HOUR)];
    }
    case 'loss.voltage': {
      const D = S.voltage;
      if (!quick) return [inject(0, { kind: 'voltage', start: now, end: now + D.durationMin * MIN, params: { v: D.v } })];
      return [inject(0, { kind: 'voltage', start: A - D.durationMin * MIN, end: A, params: { v: D.v } }), cycle(T.ruleAlertDelayMs, A - 30 * MIN)];
    }
    case 'unit.wifiDrops':
      return quick
        ? [{ at: 0, op: 'wifi', args: { value: 'lost' } }, { at: T.wifiDropOfflineMs, op: 'rewind', args: { ms: S.wifiDrop.rewindMin * MIN } }]
        : [{ at: 0, op: 'wifi', args: { value: 'lost' } }];
    case 'unit.lateUpload': {
      const D = S.lateUpload;
      const c = closedAnchor(est, sp, now, D.gapMin + 5);
      const extraW = Math.max(S.afterHours.extraW, round10(0.4 * profile.closedBase));
      return [
        inject(0, { kind: 'afterHours', start: c.anchor - D.lossStartMin * MIN, end: c.anchor - D.lossEndMin * MIN, params: { extraW } }),
        { at: 0, op: 'wifi', args: { value: 'lost' } },
        { at: 0, op: 'rewind', args: { to: c.anchor - D.gapMin * MIN } },
        { at: quick ? T.lateUploadReturnMs : 2 * MIN, op: 'wifiReturn', args: {} },
      ];
    }
    case 'admin.retrain':
      return [{ at: S.retrainMs, op: 'retrain', args: {} }];
    default:
      return [];
  }
}

export function buildRun(state, id, estId, now) {
  const est = state.establishments.find((e) => e.id === estId);
  const timing = state.prefs.timing;
  return {
    id: `run-${now}-${runCounter}`, scenarioId: id, labelKey: scenarioById(id).labelKey, estId, timing, startedAt: now,
    steps: buildSteps(state, id, est, now, timing),
  };
}

// ---------- operations (one per step) ----------
function rewindDevice(store, deviceId, to) {
  const state = store.getState();
  const d = state.devices.find((x) => x.id === deviceId);
  const target = floorTo(to, 5000);
  if (!d || target >= d.lastAcceptedTs) return;
  const actions = [
    { type: 'upsert', table: 'devices', record: { ...d, lastAcceptedTs: target, lastSeen: Math.min(d.lastSeen, target), ring: d.ring.filter((r) => r.ts <= target) } },
    { type: 'setIn', key: 'units', sub: deviceId, value: { ...state.units[deviceId], lastAckedTs: target } },
  ];
  for (const g of state.gaps) if (g.deviceId === deviceId && g.to == null && g.filledAt == null) actions.push({ type: 'remove', table: 'gaps', id: g.id });
  actions.push({ type: 'upsert', table: 'gaps', record: { id: `gap-${deviceId}-${target}`, deviceId, from: target, to: null, filledAt: null } });
  store.dispatch({ type: 'batch', actions });
}

export function execute(store, run, step) {
  const now = store.now();
  const state = store.getState();
  const est = state.establishments.find((e) => e.id === run.estId);
  const device = state.devices.find((d) => d.establishmentId === run.estId);
  const { op, args } = step;
  if (op === 'inject') {
    store.dispatch({ type: 'upsert', table: 'injections', record: { origin: 'scenario', establishmentId: est.id, end: null, ...args.inj } });
  } else if (op === 'reshape') {
    const cur = state.injections.find((x) => x.id === args.id);
    if (cur) store.dispatch({ type: 'upsert', table: 'injections', record: { ...cur, ...args.patch } });
  } else if (op === 'cycle') {
    applyAiResult(store, detect(store.getState(), est.id, args.from, floorTo(now, 5 * MIN), now, { drift: true }));
  } else if (op === 'wifi') {
    store.dispatch({ type: 'upsert', table: 'devices', record: { ...device, wifi: args.value } });
    if (args.value === 'lost') ensureOpenGap(store, store.getState().devices.find((d) => d.id === device.id), now);
  } else if (op === 'rewind') {
    rewindDevice(store, device.id, args.to ?? Math.min(device.lastAcceptedTs, now) - args.ms);
  } else if (op === 'wifiReturn') {
    store.dispatch({ type: 'upsert', table: 'devices', record: { ...store.getState().devices.find((d) => d.id === device.id), wifi: 'good' } });
    unitTick(store, now);
  } else if (op === 'retrain') {
    retrain(store, now);
  }
}

function retrain(store, now) {
  const state = store.getState();
  const last = state.modelRuns[state.modelRuns.length - 1];
  const minor = Number(last.version.split('.')[1]) + 1;
  const bump = (m, d) => (m ? { ...m, precision: Math.min(0.97, +(m.precision + d).toFixed(2)), recall: Math.min(0.97, +(m.recall + d / 2).toFixed(2)), f1: Math.min(0.97, +(m.f1 + (d * 3) / 4).toFixed(2)), falseAlarmsPerDay: Math.max(0.02, +(m.falseAlarmsPerDay - 0.03).toFixed(2)) } : null);
  const run = {
    version: `v1.${minor}`, trainedAt: now, params: { ...last.params },
    precision: Math.min(0.97, +(last.precision + 0.02).toFixed(2)), recall: Math.min(0.97, +(last.recall + 0.01).toFixed(2)), f1: Math.min(0.97, +(last.f1 + 0.015).toFixed(2)),
    sites: Object.fromEntries(Object.entries(last.sites).map(([k, m]) => [k, bump(m, 0.02)])), labelsUsed: state.labels.length + state.feedback.length,
  };
  store.dispatch({ type: 'batch', actions: [{ type: 'set', key: 'modelRuns', value: [...state.modelRuns, run] }, { type: 'merge', key: 'ai', value: { currentModelVersion: run.version } }] });
  refreshBaselines(store, now, true);
}

// ---------- instant scenarios ----------
export function runInstant(store, id, estId) {
  const now = store.now();
  const state = store.getState();
  const est = state.establishments.find((e) => e.id === estId);
  const device = state.devices.find((d) => d.establishmentId === estId);
  const reason = unavailableReason(state, id, estId);
  if (reason) return { ok: false, reason };

  if (id === 'unit.wifiReturns') {
    store.dispatch({ type: 'upsert', table: 'devices', record: { ...device, wifi: 'good' } });
    const filled = unitTick(store, now);
    return { ok: true, filledGaps: filled.length };
  }
  if (id === 'unit.weakWifi') {
    store.dispatch({ type: 'upsert', table: 'devices', record: { ...device, wifi: device.wifi === 'weak' ? 'good' : 'weak' } });
    return { ok: true };
  }
  if (id === 'unit.cardMissing') {
    store.dispatch({ type: 'upsert', table: 'devices', record: { ...device, sd: device.sd === 'missing' ? 'ok' : 'missing' } });
    return { ok: true };
  }
  if (id === 'budget.projection') {
    const before = sel.summary(state, estId, now, true);
    const need = before.month.projectedPhp == null ? 0 : Math.ceil((est.budget * (1 + S.heavyDay.overshootPct / 100) - before.month.projectedPhp) / est.tariff);
    const extraKwh = Math.max(S.heavyDay.extraKwh, need);
    // Yesterday; on the 1st of a month yesterday belongs to the last month, so the heavy day is today and its extra power is
    // spread over the open hours already gone (never fewer than one hour).
    const lastMonth = dayStart(now) - DAY < monthStart(now);
    const y0 = lastMonth ? dayStart(now) : dayStart(now) - DAY;
    const span = est.hours[weekday(y0 + 12 * HOUR)];
    const elapsedMin = Math.floor((now - y0) / MIN);
    const openHours = span ? Math.max(1, ((lastMonth ? Math.min(span.close, elapsedMin) : span.close) - span.open) / 60) : 10;
    store.dispatch({
      type: 'upsert', table: 'injections',
      record: { id: `inj-heavy-${y0}`, establishmentId: estId, kind: 'heavyDay', start: y0, end: y0 + DAY, origin: 'scenario', params: { extraW: (extraKwh * 1000) / openHours } },
    });
    const after = sel.summary(store.getState(), estId, now, true);
    if (after.month.budget?.over) {
      store.dispatch({ type: 'upsert', table: 'notifications', record: makeNotification({ userId: est.ownerId, establishmentId: estId, kind: 'budget', now, params: { ratio: after.month.budget.ratio }, banner: false }) });
    }
    return { ok: true, extraKwh, ratio: after.month.budget?.ratio ?? null };
  }
  if (id === 'summary.ready') {
    const settings = state.settings[estId].notif;
    const sentLog = state.notifications.filter((n) => n.establishmentId === estId && n.email?.state === 'sent').map((n) => n.email.sentAt);
    const email = emailDecision({ now, settings, kind: 'summary', sentLog });
    const prev = monthStart(monthStart(now) - DAY);
    store.dispatch({ type: 'upsert', table: 'notifications', record: makeNotification({ userId: est.ownerId, establishmentId: estId, kind: 'summary', now, params: { monthStart: prev }, email }) });
    return { ok: true, email: email.state };
  }
  return { ok: false, reason: 'unknown' };
}

// Start a Run (the caller has already asked for confirmation). Returns the run so the panel can show it.
export function startScenario({ store, engine, id, estId }) {
  const reason = unavailableReason(store.getState(), id, estId);
  if (reason) return { ok: false, reason };
  const run = buildRun(store.getState(), id, estId, store.now());
  engine.start(run);
  return { ok: true, run };
}
