// Builds the whole starting state (PLAN.md Section 5) relative to "now" with seeded randomness, so every reset gives the
// same believable history and it always looks recent. Past readings are never stored: they are a pure function of the
// load model, the profile and the injections created here.
import { DAY, HOUR, MIN, dayStart, monthStart, nextMonthStart, floorTo } from '../lib/time.js';
import { hashKey, hashPassword } from '../lib/hash.js';
import { THRESHOLDS as T } from '../config/thresholds.js';
import { defaultNotificationSettings, makeNotification } from '../lib/notify.js';
import { severity } from '../lib/loss.js';
import { createModel } from './loadModel.js';
import { PROFILES } from './profiles.js';
import { UNIT_KEYS, UNIT_FIRMWARE } from './unitRegistry.js';
import { buildEstablishmentBaseline, makeCtx, metricsForInterval } from './ai.js';
import { mulberry32 } from './prng.js';

export const SCHEMA_VERSION = 2;
export const PASSWORD = 'WattTipid2026!';
export const CONSENT_VERSION = T.consent.version;

const span = (o, c) => ({ open: o * 60, close: c * 60 });
const hoursFor = (days, o, c) => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, days.includes(d) ? span(o, c) : null]));
const MON_SAT = [1, 2, 3, 4, 5, 6];
const DAILY = [0, 1, 2, 3, 4, 5, 6];
const TUE_SUN = [2, 3, 4, 5, 6, 0];

// PLAN.md Section 5.3. `target` is the month-end projection as a share of the budget (Section 5.9).
const ESTABLISHMENTS = [
  { n: 1, name: 'Kainan ni Marites', type: 'eatery', purok: 2, owner: 'Marites Dalangin', email: 'marites.dalangin', lang: 'en', hours: hoursFor(MON_SAT, 6, 19), days: 62, tariff: 12.8, budget: 5000, target: 0.92, waste: null },
  { n: 2, name: 'Tinapay ni Ka Ruben', type: 'bakery', purok: 4, owner: 'Ruben Katigbak', email: 'ruben.katigbak', lang: 'fil', hours: hoursFor(MON_SAT, 4, 14), days: 58, tariff: 12.5, budget: 9500, target: 0.95, waste: 70, limits: { loadLimitW: 7000, ratedAmps: 40 } },
  { n: 3, name: 'Sari-Sari ni Aling Dolor', type: 'sariSari', purok: 1, owner: 'Dolores Villapando', email: 'dolores.villapando', lang: 'fil', hours: hoursFor(DAILY, 6, 21), days: 51, tariff: 13.1, budget: 2300, target: 0.8, waste: 25 },
  { n: 4, name: 'Tubig ni Mang Berto', type: 'waterRefilling', purok: 3, owner: 'Alberto Dimayacyac', email: 'alberto.dimayacyac', lang: 'fil', hours: hoursFor(DAILY, 7, 19), days: 47, tariff: 12.9, budget: 6000, target: 0.98, waste: 40 },
  { n: 5, name: 'Cool Zone Ice Storage', type: 'coldStorage', purok: 5, owner: 'Benigno Arguelles', email: 'benigno.arguelles', lang: 'fil', hours: hoursFor(MON_SAT, 5, 17), days: 55, tariff: 12.2, budget: 21000, target: 1.02, waste: 120, limits: { loadLimitW: 6000, ratedAmps: 40 } },
  { n: 6, name: 'ClickPrint Computer Shop', type: 'computerShop', purok: 2, owner: 'Jerome Bagsit', email: 'jerome.bagsit', lang: 'fil', hours: hoursFor(MON_SAT, 9, 20), days: 40, tariff: 13.0, budget: 6500, target: 0.78, waste: 30 },
  { n: 7, name: 'Gupit Pinoy Barbershop', type: 'barbershop', purok: 3, owner: 'Lilibeth Caraan', email: 'lilibeth.caraan', lang: 'fil', hours: hoursFor(TUE_SUN, 9, 19), days: 3, tariff: 12.8, budget: null, target: null, waste: null },
  { n: 8, name: 'Evangelista Hardware', type: 'hardware', purok: 4, owner: 'Rodolfo Evangelista', email: 'rodolfo.evangelista', lang: 'fil', hours: hoursFor(MON_SAT, 7, 18), days: 35, tariff: 12.6, budget: 2500, target: 0.72, waste: 20 },
];
const ADMINS = [
  { id: 'u-admin-1', name: 'Leonora Bituin', email: 'leonora.bituin', phone: '0917 555 1901', lang: 'en' },
  { id: 'u-admin-2', name: 'Gerardo Manalo', email: 'gerardo.manalo', phone: '0917 555 1902', lang: 'fil' },
];

// PLAN.md Section 5.8: 36 alerts over 60 days. `ago` = days before today, `at` = local start time, `dur` = minutes.
// Drift types use `span` days and a ramp. `fb`: feedback; `lab`: admin label (t true loss, f false alarm, s staged event).
const A = (est, type, o) => ({ est, type, status: 'resolved', fb: 'useful', lab: null, ...o });
const ALERT_PLAN = [
  A(1, 'afterHours', { ago: 26, at: '19:40', dur: 95, extraW: 420, lab: 't' }),
  A(1, 'afterHours', { ago: 17, at: '19:30', dur: 150, extraW: 480, lab: 's', knownW: 480 }),
  A(1, 'baseLoadDrift', { ago: 34, span: 5, riseW: 70, ramp: 5, fb: 'useful' }),
  A(1, 'abnormalSpike', { ago: 23, at: '11:20', dur: 2, factor: 3, fb: 'false_alarm', lab: 'f' }),
  A(1, 'lowPowerFactor', { ago: 9, at: '14:00', dur: 40, pf: 0.76, lab: 't' }),
  A(1, 'voltageFault', { ago: 2, at: '12:30', dur: 7, v: 205, lab: 't' }),
  A(2, 'afterHours', { ago: 30, at: '15:30', dur: 70, extraW: 600, lab: 't' }),
  A(2, 'baseLoadDrift', { ago: 20, span: 3, riseW: 35, ramp: 3 }),
  A(2, 'inefficiencyDrift', { ago: 12, span: 12, pct: 30, ramp: 14, status: 'acknowledged', fb: null }),
  A(2, 'abnormalSpike', { ago: 26, at: '06:10', dur: 2, factor: 3, lab: 't' }),
  A(2, 'abnormalSpike', { ago: 11, at: '05:40', dur: 2, factor: 2.6, fb: 'false_alarm', lab: 'f' }),
  A(2, 'lowPowerFactor', { ago: 15, at: '09:00', dur: 50, pf: 0.78 }),
  A(2, 'voltageFault', { ago: 6, at: '10:15', dur: 45, v: 203 }),
  A(3, 'afterHours', { ago: 35, at: '21:30', dur: 25, extraW: 300, fb: 'false_alarm', lab: 'f' }),
  A(3, 'afterHours', { ago: 19, at: '21:30', dur: 80, extraW: 330 }),
  A(3, 'baseLoadDrift', { ago: 27, span: 5, riseW: 60, ramp: 5 }),
  A(3, 'voltageFault', { ago: 13, at: '13:00', dur: 12, v: 206 }),
  A(4, 'afterHours', { ago: 22, at: '19:40', dur: 75, extraW: 400, lab: 't' }),
  A(4, 'abnormalSpike', { ago: 14, at: '09:20', dur: 2, factor: 3, lab: 't' }),
  A(4, 'inefficiencyDrift', { ago: 25, span: 14, pct: 25, ramp: 14 }),
  A(4, 'lowPowerFactor', { ago: 8, at: '15:00', dur: 35, pf: 0.77, fb: 'false_alarm', lab: 'f' }),
  A(4, 'voltageFault', { ago: 4, at: '08:40', dur: 35, v: 204 }),
  A(5, 'inefficiencyDrift', { ago: 30, span: 14, pct: 12, ramp: 14, lab: 't' }),
  A(5, 'inefficiencyDrift', { ago: 6, span: 6, pct: 6, ramp: 14, status: 'new', fb: null }),
  A(5, 'abnormalSpike', { ago: 18, at: '10:30', dur: 2, factor: 3, lab: 't' }),
  A(5, 'lowPowerFactor', { ago: 10, at: '11:00', dur: 20, pf: 0.79, fb: 'false_alarm', lab: 'f' }),
  A(5, 'voltageFault', { ago: 5, at: '14:10', dur: 18, v: 195, lab: 't' }),
  A(6, 'afterHours', { ago: 28, at: '20:40', dur: 90, extraW: 380, lab: 't' }),
  A(6, 'afterHours', { ago: 12, at: '21:00', dur: 22, extraW: 260 }),
  A(6, 'baseLoadDrift', { ago: 16, span: 5, riseW: 70, ramp: 5, lab: 't' }),
  A(6, 'lowPowerFactor', { ago: 1, at: '14:00', dur: 90, pf: 0.74, status: 'acknowledged', fb: null }),
  A(6, 'lowPowerFactor', { ago: 21, at: '12:00', dur: 25, pf: 0.8 }),
  A(7, 'voltageFault', { ago: 2, at: '11:30', dur: 8, v: 204, fb: null }),
  A(8, 'lowPowerFactor', { ago: 1, at: '15:00', dur: 28, pf: 0.79, status: 'new', fb: null }),
  A(8, 'baseLoadDrift', { ago: 18, span: 3, riseW: 35, ramp: 3, fb: null }),
  A(8, 'voltageFault', { ago: 9, at: '10:00', dur: 32, v: 203, fb: null }),
];

const KIND = { afterHours: 'afterHours', baseLoadDrift: 'baseDrift', abnormalSpike: 'spike', inefficiencyDrift: 'inefficiency', lowPowerFactor: 'lowPf', voltageFault: 'voltage' };
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// Month-end energy of a model, sampled every 5 minutes (calibration only).
function energy5(model, t0, t1) {
  let wh = 0;
  for (let t = Math.ceil(t0 / (5 * MIN)) * 5 * MIN; t < t1; t += 5 * MIN) wh += model.minute(Math.floor(t / MIN)).p * (5 / 60);
  return wh / 1000;
}

function planInjection(plan, est, today0, rnd) {
  const o = plan;
  const id = `inj-${est.id}-${o.type}-${o.ago}`;
  if (o.type === 'baseLoadDrift' || o.type === 'inefficiencyDrift') {
    const start = today0 - o.ago * DAY;
    const end = start + o.span * DAY;
    const open = o.status !== 'resolved';
    const params = o.type === 'baseLoadDrift' ? { riseW: o.riseW, rampMs: o.ramp * DAY } : { pct: o.pct, rampMs: o.ramp * DAY };
    return { id, establishmentId: est.id, kind: KIND[o.type], start, end: open ? null : end + Math.round(6 + rnd() * 30) * HOUR, params, origin: 'seed', alertStart: start, alertEnd: end };
  }
  const [h, m] = o.at.split(':').map(Number);
  const start = today0 - o.ago * DAY + (h * 60 + m) * MIN;
  const end = start + o.dur * MIN;
  const params = { afterHours: { extraW: o.extraW }, abnormalSpike: { factor: o.factor }, lowPowerFactor: { pf: o.pf }, voltageFault: { v: o.v } }[o.type];
  return { id, establishmentId: est.id, kind: KIND[o.type], start, end, params, origin: 'seed', alertStart: start, alertEnd: end };
}

export function buildSeed(now = Date.now()) {
  const rnd = mulberry32(20261128);
  const today0 = dayStart(now);
  const nowMin = floorTo(now, MIN);

  // --- accounts, establishments, profiles
  const users = [];
  const establishments = [];
  const profiles = {};
  for (const a of ADMINS) {
    users.push({ id: a.id, role: 'admin', name: a.name, email: `${a.email}@watttipid.ph`, phone: a.phone, passwordHash: hashPassword(`${a.email}@watttipid.ph`, PASSWORD), language: a.lang, createdAt: now - 70 * DAY });
  }
  for (const e of ESTABLISHMENTS) {
    const id = `est-${e.n}`;
    const email = `${e.email}@watttipid.ph`;
    users.push({ id: `u-owner-${e.n}`, role: 'owner', name: e.owner, email, phone: `0917 555 ${1100 + e.n}`, passwordHash: hashPassword(email, PASSWORD), language: e.lang, createdAt: now - e.days * DAY - DAY });
    establishments.push({
      id, ownerId: `u-owner-${e.n}`, name: e.name, barangay: 'Tinga Labac', businessType: e.type, purok: e.purok,
      hours: e.hours, tariff: e.tariff, budget: e.budget, deviceId: `WT-${String(e.n).padStart(4, '0')}`,
      dataStart: nowMin - e.days * DAY, setupDone: true, createdAt: nowMin - e.days * DAY,
    });
    profiles[id] = { ...PROFILES[id], usageScale: 1, earlyWasteW: 0 };
  }

  // --- usage scale: the month-end projection lands where Section 5.9 says
  for (const e of ESTABLISHMENTS) {
    const id = `est-${e.n}`;
    if (!e.budget) continue;
    const est = establishments.find((x) => x.id === id);
    const model = createModel({ profile: profiles[id], hours: est.hours, dataStart: est.dataStart });
    const monthKwh = energy5(model, monthStart(now), nextMonthStart(now));
    profiles[id].usageScale = (e.target * e.budget) / est.tariff / monthKwh;
  }

  // --- history of power loss events as injections
  const injections = [];
  const plans = ALERT_PLAN.map((p) => {
    const est = establishments.find((x) => x.id === `est-${p.est}`);
    const inj = planInjection(p, est, today0, rnd);
    injections.push(inj);
    return { p, est, inj };
  });

  // --- savings: the hero's first 14 days carried a little avoidable load, so about 40 kWh is saved over the last 30 days
  const sizes = { baseline: T.savings.baselineDays, current: T.savings.currentDays };
  for (const e of ESTABLISHMENTS) {
    const id = `est-${e.n}`;
    if (e.waste != null) profiles[id].earlyWasteW = e.waste;
  }
  {
    const est = establishments[0];
    const model = createModel({
      profile: profiles['est-1'], hours: est.hours, dataStart: est.dataStart,
      injections: injections.filter((x) => x.establishmentId === 'est-1').map(({ alertStart, alertEnd, ...x }) => x),
    });
    const perDayBase = energy5(model, est.dataStart, est.dataStart + sizes.baseline * DAY) / sizes.baseline;
    const perDayNow = energy5(model, nowMin - sizes.current * DAY, nowMin) / sizes.current;
    profiles['est-1'].earlyWasteW = Math.max(0, Math.round((40 / sizes.current - (perDayBase - perDayNow)) / 0.024));
  }

  // --- devices, baselines, settings
  const devices = [];
  const units = {};
  const baselines = {};
  const settings = {};
  const gaps = [];
  const models = {};
  const lastAccepted = floorTo(now, 5000) - 5000;
  for (const e of ESTABLISHMENTS) {
    const id = `est-${e.n}`;
    const est = establishments.find((x) => x.id === id);
    const injList = injections.filter((x) => x.establishmentId === id).map(({ alertStart, alertEnd, ...x }) => x);
    const model = createModel({ profile: profiles[id], hours: est.hours, dataStart: est.dataStart, injections: injList });
    models[id] = model;
    if (e.days >= T.warmup.minDays) baselines[id] = buildEstablishmentBaseline(model, est, [], now, 'v1.2');
    settings[id] = { limits: { ...(e.limits ?? {}) }, notif: defaultNotificationSettings() };
    const offline = e.n === 5;
    const accepted = offline ? lastAccepted - 3 * HOUR : lastAccepted;
    const ring = model.records(accepted - (T.live.ringSize - 1) * 5000, accepted).map((r) => ({ ...r, ts: Date.parse(r.ts) }));
    const deviceId = est.deviceId;
    devices.push({
      id: deviceId, establishmentId: id, keyHash: hashKey(deviceId, UNIT_KEYS[deviceId]), firmware: UNIT_FIRMWARE,
      wifi: offline ? 'lost' : 'good', sd: 'ok', lastSeen: offline ? accepted : now - 2000, lastAcceptedTs: accepted,
      pairedAt: est.dataStart, ring,
    });
    units[deviceId] = { lastAckedTs: accepted };
    if (offline) gaps.push({ id: `gap-${deviceId}-open`, deviceId, from: accepted, to: null, filledAt: null });
  }
  // Evangelista Hardware: several gaps over the last 30 days that were never filled (lost readings), so its data quality is about 82 percent.
  [[27, 30], [23, 22], [19, 28], [14, 20], [11, 18], [4, 12]].forEach(([ago, hours], i) => {
    const from = today0 - ago * DAY + (3 + i) * HOUR;
    gaps.push({ id: `gap-WT-0008-${i}`, deviceId: 'WT-0008', from, to: from + hours * HOUR, filledAt: null, lost: true });
  });

  // --- alerts, feedback, labels, notifications
  const alerts = [];
  const feedback = [];
  const labels = [];
  const notifications = [];
  const adminId = 'u-admin-1';
  plans.forEach(({ p, est, inj }, i) => {
    const ctx = makeCtx({ est, model: models[est.id], baseline: baselines[est.id], settings: settings[est.id], device: devices.find((d) => d.establishmentId === est.id), now });
    const drift = p.type === 'baseLoadDrift' || p.type === 'inefficiencyDrift';
    let m;
    if (drift) {
      const profile = profiles[est.id];
      const ramp = clamp01((p.span - 1) / p.ramp);
      const rise = p.type === 'baseLoadDrift' ? p.riseW * ramp : ((p.pct * ramp) / 100) * profile.cooling.meanW;
      const kwh = Math.round(0.5 * rise * p.span * 24) / 1000;
      const php = Math.round(kwh * est.tariff * 100) / 100;
      m = {
        expectedW: Math.round(profile.closedBase), actualW: Math.round(profile.closedBase + rise), peakW: 0, lossKwh: kwh, lossPhp: php, tariff: est.tariff,
        params: p.type === 'baseLoadDrift' ? { x: Math.round(rise), n: p.span } : { x: Math.round((rise / profile.closedBase) * 100), n: Math.max(1, Math.round(p.span / 7)) },
        severity: severity({ type: p.type, lossPhp: php }), source: 'drift',
      };
    } else {
      m = metricsForInterval(ctx, p.type, inj.alertStart, inj.alertEnd);
    }
    const createdAt = drift ? inj.alertEnd : Math.min(inj.alertEnd, inj.alertStart + 20 * MIN) + 5 * MIN;
    const resolvedAt = p.status === 'resolved' ? inj.alertEnd + Math.round(20 + rnd() * 400) * MIN : null;
    const ackAt = p.status === 'new' ? null : createdAt + Math.round(8 + rnd() * 40) * MIN;
    const id = `al-${est.id}-${p.type}-${inj.alertStart}`;
    const timeline = [{ ts: createdAt, status: 'new' }];
    if (ackAt) timeline.push({ ts: ackAt, status: 'acknowledged' });
    if (resolvedAt) timeline.push({ ts: resolvedAt, status: 'resolved' });
    const alert = {
      id, establishmentId: est.id, deviceId: est.deviceId, type: p.type, severity: m.severity, status: p.status,
      startTs: inj.alertStart, endTs: inj.alertEnd, ongoing: false,
      expectedW: m.expectedW, actualW: m.actualW, peakW: m.peakW ?? 0, lossKwh: m.lossKwh, lossPhp: m.lossPhp, tariff: est.tariff,
      params: m.params, source: m.source,
      createdAt, updatedAt: resolvedAt ?? ackAt ?? createdAt, acknowledgedAt: ackAt, resolvedAt, resolveNote: null, snoozedUntil: null,
      feedback: p.fb ?? null, emailNotificationId: null, timeline, syncState: 'synced', clientId: `c-${id}`,
    };
    alerts.push(alert);
    if (p.fb) feedback.push({ id: `fb-${id}`, alertId: id, userId: est.ownerId, label: p.fb, note: null, ts: (resolvedAt ?? ackAt ?? createdAt) + 5 * MIN });
    if (p.lab) {
      labels.push({
        id: `lb-${id}`, alertId: id, adminId, label: { t: 'true_loss', f: 'false_alarm', s: 'staged_event' }[p.lab], lossType: p.type,
        knownLoadW: p.lab === 's' ? p.knownW : null, note: null, ts: (resolvedAt ?? createdAt) + 2 * DAY,
      });
    }
    const email = alert.severity === 'high' ? { state: 'sent', sentAt: createdAt } : { state: 'none' };
    const unread = p.status === 'new' || (est.id === 'est-1' && p.type === 'voltageFault');
    const n = makeNotification({
      id: `nt-${id}`, userId: est.ownerId, establishmentId: est.id, kind: 'alert', now: createdAt, email, banner: alert.severity === 'high', read: !unread,
      params: { alertId: id, type: p.type, severity: alert.severity, escalated: false },
    });
    notifications.push(n);
    if (email.state === 'sent') alert.emailNotificationId = n.id;
  });
  // Last month's summary for every owner with a month of data (the hero's is unread), and one budget warning for Cool Zone.
  for (const e of ESTABLISHMENTS) {
    if (e.days < 35) continue;
    const est = establishments.find((x) => x.id === `est-${e.n}`);
    notifications.push(makeNotification({
      id: `nt-summary-${est.id}`, userId: est.ownerId, establishmentId: est.id, kind: 'summary', now: monthStart(now) + 8 * HOUR,
      params: { monthStart: new Date(monthStart(monthStart(now) - DAY)).getTime() }, email: { state: 'sent', sentAt: monthStart(now) + 8 * HOUR }, read: est.id !== 'est-1',
    }));
  }
  notifications.push(makeNotification({
    id: 'nt-budget-est-5', userId: 'u-owner-5', establishmentId: 'est-5', kind: 'budget', now: now - 2 * DAY, params: { ratio: 1.02 }, read: false,
  }));
  notifications.sort((a, b) => b.createdAt - a.createdAt);

  // --- model versions (A9, A11): seeded values to be replaced by real results
  const siteMetrics = (shift) => Object.fromEntries(ESTABLISHMENTS.map((e) => {
    if (e.days < T.warmup.minDays) return [`est-${e.n}`, null];
    const precision = Math.round((0.72 + 0.16 * rnd() + shift) * 100) / 100;
    const recall = Math.round((0.66 + 0.16 * rnd() + shift) * 100) / 100;
    return [`est-${e.n}`, { precision, recall, f1: Math.round(((2 * precision * recall) / (precision + recall)) * 100) / 100, falseAlarmsPerDay: Math.round((0.1 + 0.5 * rnd() - shift) * 100) / 100 }];
  }));
  const run = (version, weeksAgo, overall, shift) => ({
    version, trainedAt: now - weeksAgo * 7 * DAY, params: { windows: T.persistence.windows, deviationLimit: T.baseline.deviationLimit, contamination: 0.05 },
    precision: overall[0], recall: overall[1], f1: overall[2], sites: siteMetrics(shift),
  });
  const modelRuns = [run('v1.0', 9, [0.71, 0.64, 0.67], -0.08), run('v1.1', 5, [0.77, 0.7, 0.73], -0.04), run('v1.2', 1, [0.82, 0.76, 0.79], 0)];

  const consents = users.filter((u) => u.role === 'owner').map((u) => ({ userId: u.id, version: CONSENT_VERSION, acceptedAt: u.createdAt + 5 * MIN }));

  return {
    meta: { schemaVersion: SCHEMA_VERSION, seededAt: now, dataVersion: 1 },
    users, establishments, profiles, devices, units, gaps,
    injections: injections.map(({ alertStart, alertEnd, ...x }) => x),
    baselines, alerts, feedback, labels, modelRuns, notifications, settings,
    specialDays: [], consents, deletionRequests: [], queue: [],
    ai: { processedUntil: Object.fromEntries(establishments.map((e) => [e.id, floorTo(now, 5 * MIN)])), lastCycleAt: now, lastRuleScanAt: now, currentModelVersion: 'v1.2' },
    run: null,
    auth: { attempts: {}, resets: {} },
    prefs: { timing: 'quick', connection: 'online', focusEstablishmentId: 'est-1' },
    session: null,
  };
}
