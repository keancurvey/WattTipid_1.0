import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, DAY, HOUR, MINUTE, NOW } from './helpers.js';
import { THRESHOLDS as T } from '../src/config/thresholds.js';
import { PASSWORD } from '../src/sim/seed.js';
import { FREE_UNIT, UNIT_KEYS } from '../src/sim/unitRegistry.js';
import { profileForNew } from '../src/sim/profiles.js';
import { createModel } from '../src/sim/loadModel.js';
import { runtimeTick } from '../src/sim/runtime.js';
import * as sel from '../src/store/selectors.js';
import { agoParts } from '../src/lib/ago.js';
import { buildLoadChart } from '../src/lib/chartModel.js';
import { caughtUpNotice, establishmentStatus, unitOnline } from '../src/lib/status.js';
import { defaultHoursForm, hoursFromForm, hoursToForm, parseAmount, parseSetup, validateSetup } from '../src/lib/validate.js';

const rejects = (promise, code) => assert.rejects(promise, (e) => e.code === code);
const RAMIL = { name: 'Ramil Panaligan', email: 'ramil.panaligan@watttipid.ph', phone: '0917 555 1109', password: PASSWORD, language: 'fil' };
const FORM = { name: 'Panaligan Laundry Shop', barangay: 'Tinga Labac', purok: '1', businessType: 'laundry', hours: defaultHoursForm(), tariff: '13.20', budget: '4,500' };

// A new owner who has signed up and accepted the consent, like Ramil.
async function ramil() {
  const app = await makeApp();
  await app.store.actions.sign_up(RAMIL);
  await app.store.actions.consent_accept();
  return app;
}

// ---------- setup form ----------
test('setup: default hours are Monday to Saturday 8 AM to 5 PM and survive the form round trip', () => {
  const hours = hoursFromForm(defaultHoursForm());
  assert.equal(hours[0], null);
  for (const d of [1, 2, 3, 4, 5, 6]) assert.deepEqual(hours[d], { open: 480, close: 1020 });
  assert.deepEqual(hoursFromForm(hoursToForm(hours)), hours);
});

test('setup: amounts accept the peso sign, thousands commas and blanks', () => {
  assert.equal(parseAmount('₱ 4,500.50'), 4500.5);
  assert.equal(parseAmount(''), null);
  assert.ok(Number.isNaN(parseAmount('abc')));
});

test('setup: validation codes per field', () => {
  assert.deepEqual(validateSetup(parseSetup(FORM)), {});
  assert.deepEqual(validateSetup(parseSetup({ ...FORM, budget: '' })), {}, 'the budget is optional');
  const bad = validateSetup(parseSetup({ ...FORM, name: ' ', purok: '', businessType: '', tariff: '', budget: '0' }));
  assert.deepEqual(bad, { name: 'required', purok: 'required', businessType: 'required', tariff: 'required', budget: 'range' });
  assert.equal(validateSetup(parseSetup({ ...FORM, tariff: '0' })).tariff, 'range');
  assert.equal(validateSetup(parseSetup({ ...FORM, tariff: '101' })).tariff, 'range');
  assert.equal(validateSetup(parseSetup({ ...FORM, tariff: 'x' })).tariff, 'range');
  const closed = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { on: false, open: '08:00', close: '17:00' }]));
  assert.equal(validateSetup(parseSetup({ ...FORM, hours: closed })).hours, 'noDays');
  const reversed = { ...defaultHoursForm(), 2: { on: true, open: '17:00', close: '08:00' } };
  assert.equal(validateSetup(parseSetup({ ...FORM, hours: reversed })).hours2, 'order');
});

// ---------- establishment_create ----------
test('setup: Ramil saves his shop and gets an establishment with a profile, settings and no unit', async () => {
  const { store } = await ramil();
  const est = await store.actions.establishment_create(parseSetup(FORM));
  assert.equal(est.id, 'est-9');
  assert.equal(est.ownerId, 'u-owner-9');
  assert.equal(est.setupDone, true);
  assert.equal(est.deviceId, null);
  assert.equal(est.businessType, 'laundry');
  assert.equal(est.tariff, 13.2);
  assert.equal(est.budget, 4500);
  const s = store.getState();
  assert.ok(s.profiles['est-9'] && s.settings['est-9'].notif, 'profile and notification settings exist');
  const visitor = sel.visitorOf(s);
  assert.equal(visitor.hasEstablishment, true);
  assert.equal(visitor.hasUnit, false);
  assert.equal((await store.actions.settings_get('est-9')).name, 'Panaligan Laundry Shop');
});

test('setup: invalid values are refused with the field codes, an admin and a second shop are refused', async () => {
  const { store } = await ramil();
  await assert.rejects(store.actions.establishment_create(parseSetup({ ...FORM, name: '', tariff: '0' })), (e) => e.code === 'invalid' && e.details.fields.name === 'required' && e.details.fields.tariff === 'range');
  await store.actions.establishment_create(parseSetup(FORM));
  await rejects(store.actions.establishment_create(parseSetup(FORM)), 'invalid');
  store.setSession('u-admin-1');
  await rejects(store.actions.establishment_create(parseSetup(FORM)), 'forbidden');
});

test('setup: every business type gets a profile whose load is positive in any opening hours', () => {
  for (const type of T.setup.businessTypes) {
    const profile = profileForNew(type, 'est-9', 9);
    const model = createModel({ profile, hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { open: 22 * 60, close: 23 * 60 }])), dataStart: NOW - 3 * DAY, specialDays: [], injections: [] });
    const open = model.minute(Math.floor((NOW - DAY) / MINUTE) * MINUTE);
    assert.ok(Number.isFinite(open.p) && open.p > 0, `${type} produces power`);
  }
});

// ---------- the new owner's whole path (Prompt 4 Done-when) ----------
test('Ramil: set up, pair WT-0009, first reading arrives, Home reads Learning day 1 with no baseline band', async () => {
  const app = await ramil();
  const { store } = app;
  await store.actions.establishment_create(parseSetup(FORM));
  // Before pairing: no unit, zero use, learning.
  let summary = await store.actions.summary('est-9');
  assert.equal(summary.learning.learning, true);
  assert.equal(summary.status, 'normal');
  assert.ok(summary.today.kwh < 0.01, 'next to no use before the unit is paired');
  assert.equal(sel.latestRecord(store.getState(), 'est-9', app.now()), null);

  // Checking a unit changes nothing; the same refusal for a wrong key and a unit in use.
  await rejects(store.actions.devices_check({ deviceId: FREE_UNIT.id, key: 'K000-0000-0000' }), 'unit_not_recognised');
  await rejects(store.actions.devices_check({ deviceId: 'WT-0004', key: UNIT_KEYS['WT-0004'] }), 'unit_not_recognised');
  await assert.rejects(store.actions.devices_check({ deviceId: ' ', key: '' }), (e) => e.details.fields.deviceId === 'required' && e.details.fields.key === 'required');
  const found = await store.actions.devices_check({ deviceId: ` ${FREE_UNIT.id.toLowerCase()} `, key: FREE_UNIT.key.toLowerCase() });
  assert.deepEqual(Object.keys(found).sort(), ['deviceId', 'firmware', 'sd', 'wifi']);
  assert.equal(store.getState().devices.some((d) => d.id === FREE_UNIT.id), false, 'checking does not pair');

  const device = await store.actions.devices_pair({ deviceId: FREE_UNIT.id, key: FREE_UNIT.key });
  assert.equal(device.keyHash, undefined, 'the key hash never leaves the store');
  assert.equal(store.getState().establishments.find((e) => e.id === 'est-9').deviceId, FREE_UNIT.id);
  assert.equal(sel.visitorOf(store.getState()).hasUnit, true);
  assert.equal(sel.latestRecord(store.getState(), 'est-9', app.now()), null, 'no reading until the first upload');
  await rejects(store.actions.devices_check({ deviceId: FREE_UNIT.id, key: FREE_UNIT.key }), 'unit_not_recognised');

  // The unit uploads every 10 seconds.
  app.advance(10000);
  runtimeTick(store, app.now());
  app.advance(10000);
  runtimeTick(store, app.now());
  const list = await store.actions.devices_list();
  const mine = list.find((d) => d.establishmentId === 'est-9');
  assert.ok(mine.latest && mine.latest.p > 0, 'a live reading arrived');
  assert.equal(mine.status.online, true);
  summary = await store.actions.summary('est-9');
  assert.equal(summary.learning.learning, true);
  assert.equal(summary.learning.daysCollected, 0, 'Home shows "Learning, day 1"');
  assert.equal(summary.month.projectedPhp, null, 'no projection while learning');
  const rows = await store.actions.readings({ estId: 'est-9', from: app.now() - 30 * MINUTE, to: app.now(), resolution: '1min', expected: true });
  assert.ok(rows.every((r) => r.lo === undefined), 'no expected band while learning');
  assert.equal((await store.actions.savings('est-9')).available, false);
});

test('pairing: an owner who already has a unit cannot pair a second; an admin cannot pair', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  await rejects(store.actions.devices_pair({ deviceId: FREE_UNIT.id, key: FREE_UNIT.key }), 'invalid');
  await rejects(store.actions.devices_check({ deviceId: FREE_UNIT.id, key: FREE_UNIT.key }), 'invalid');
  store.setSession('u-admin-1');
  await rejects(store.actions.devices_check({ deviceId: FREE_UNIT.id, key: FREE_UNIT.key }), 'forbidden');
});

// ---------- Home data ----------
test('home: Marites has a live reading, a status, an expected band that holds most readings, and a latest alert', async () => {
  const { store, now } = await makeApp();
  store.setSession('u-owner-1');
  const [list, summary, alerts] = await Promise.all([store.actions.devices_list(), store.actions.summary('est-1'), store.actions.alerts({ estId: 'est-1' })]);
  const unit = list[0];
  assert.equal(unit.status.online, true);
  assert.deepEqual(unit.status.gapList, []);
  assert.ok(unit.latest.ts <= now() && now() - unit.latest.ts < 20000, 'the latest reading is recent');
  assert.ok(unit.latest.p > 0 && unit.latest.v > 200 && unit.latest.pf > 0.5 && unit.latest.f > 59);
  assert.ok(['normal', 'attention', 'alert'].includes(summary.status));
  assert.ok(alerts.length > 0);
  const t = now() - 6 * HOUR;
  const rows = sel.readings(store.getState(), 'est-1', { from: t - HOUR, to: t, resolution: '1min', expected: true }, t);
  const banded = rows.filter((r) => !r.missing && r.lo != null);
  assert.ok(banded.length > 50, 'the band is there');
  assert.ok(banded.every((r) => r.lo <= r.expected && r.expected <= r.hi));
  assert.ok(banded.filter((r) => r.p_mean < r.lo || r.p_mean > r.hi).length / banded.length < 0.05, 'normal use stays inside the band');
});

test('home: Lilibeth is learning with 3 days and no band; Benigno shows Offline, Lost Wi-Fi and an open gap', async () => {
  const { store, now } = await makeApp();
  store.setSession('u-owner-7');
  const s7 = await store.actions.summary('est-7');
  assert.equal(s7.learning.learning, true);
  assert.equal(s7.learning.daysCollected, 3);
  assert.equal(s7.month.projectedPhp, null);
  store.setSession('u-owner-5');
  const unit = (await store.actions.devices_list())[0];
  assert.equal(unit.status.online, false);
  assert.equal(unit.status.wifi, 'lost');
  assert.equal(unit.status.gapList.length, 1);
  assert.equal(unit.status.gapList[0].to, null);
  const rows = await store.actions.readings({ estId: 'est-5', from: now() - 30 * MINUTE, to: now(), resolution: '1min', expected: true });
  const chart = buildLoadChart({ rows, alerts: [], gaps: unit.status.gapList, from: now() - 30 * MINUTE, to: now() });
  assert.ok(chart.points.every((p) => p.missing), 'a gap is never drawn as zero load');
  assert.equal(chart.gapPeriods.length, 1);
  assert.equal(chart.latestW, null);
});

test('home: a unit with a lost Wi-Fi flag stays Online for 3 minutes without an upload, then shows Offline', async () => {
  const app = await makeApp();
  app.store.setSession('u-owner-1');
  const d = app.store.getState().devices.find((x) => x.id === 'WT-0001');
  app.store.dispatch({ type: 'upsert', table: 'devices', record: { ...d, wifi: 'lost', lastSeen: app.now() } });
  const at = (ms) => sel.unitStatus(app.store.getState(), 'WT-0001', app.now() + ms);
  assert.equal(at(2 * MINUTE).online, true);
  assert.equal(at(2 * MINUTE).wifi, 'lost');
  assert.equal(at(3 * MINUTE).online, false);
  assert.equal(unitOnline(0, 179000, T.live.offlineAfterMin), true);
  assert.equal(unitOnline(0, 180000, T.live.offlineAfterMin), false);
});

test('offline: reads stay as of the moment the connection dropped and come back to now when it returns', async () => {
  const app = await makeApp();
  const { store } = app;
  store.setSession('u-owner-1');
  assert.equal(store.dataNow(), app.now());
  const dropped = app.now();
  store.setConnection('offline');
  app.advance(20 * MINUTE);
  assert.equal(store.dataNow(), dropped, 'data time stands still');
  assert.equal(store.getState().prefs.offlineSince, dropped);
  const frozen = (await store.actions.devices_list())[0];
  assert.ok(frozen.latest.ts <= dropped, 'the latest reading is the last one received before the drop');
  store.setConnection('online');
  assert.equal(store.getState().prefs.offlineSince, null);
  assert.equal(store.dataNow(), app.now());
});

test('status: Alert for an open high alert, Needs attention for a lower one or power above the band, otherwise Normal', () => {
  const a = (severity, status = 'new') => ({ severity, status });
  assert.equal(establishmentStatus({ openAlerts: [], aboveBand: false }), 'normal');
  assert.equal(establishmentStatus({ openAlerts: [a('low')], aboveBand: false }), 'attention');
  assert.equal(establishmentStatus({ openAlerts: [], aboveBand: true }), 'attention');
  assert.equal(establishmentStatus({ openAlerts: [a('low'), a('high', 'acknowledged')], aboveBand: false }), 'alert');
});

test('status in the summary: resolved alerts do not count, an open low one needs attention, an open high one is an alert', async () => {
  const { store, now } = await makeApp();
  store.setSession('u-owner-1');
  const mine = store.getState().alerts.filter((x) => x.establishmentId === 'est-1');
  const setAll = (status, severity) => store.dispatch({ type: 'batch', actions: mine.map((x) => ({ type: 'upsert', table: 'alerts', record: { ...x, status, severity: severity ?? x.severity } })) });
  setAll('resolved');
  assert.equal(sel.summary(store.getState(), 'est-1', now()).status, 'normal');
  setAll('new', 'low');
  assert.equal(sel.summary(store.getState(), 'est-1', now()).status, 'attention');
  setAll('acknowledged', 'high');
  assert.equal(sel.summary(store.getState(), 'est-1', now()).status, 'alert');
});

test('caught-up notice shows for a few minutes after the backlog arrives, only to its own user', () => {
  const n = { userId: 'u1', kind: 'dataCaughtUp', createdAt: 1000000, params: {} };
  const list = [n, { ...n, userId: 'u2' }, { ...n, kind: 'alert' }];
  assert.equal(caughtUpNotice(list, 'u1', 1000000 + 5 * MINUTE, 10), n);
  assert.equal(caughtUpNotice(list, 'u1', 1000000 + 11 * MINUTE, 10), null);
  assert.equal(caughtUpNotice(list, 'u3', 1000000 + MINUTE, 10), null);
});

test('ago: seconds, minutes, hours and days', () => {
  assert.deepEqual(agoParts(4000), { unit: 'seconds', n: 4 });
  assert.deepEqual(agoParts(59000), { unit: 'seconds', n: 59 });
  assert.deepEqual(agoParts(5 * MINUTE), { unit: 'minutes', n: 5 });
  assert.deepEqual(agoParts(3 * HOUR), { unit: 'hours', n: 3 });
  assert.deepEqual(agoParts(2 * DAY), { unit: 'days', n: 2 });
  assert.deepEqual(agoParts(-5), { unit: 'seconds', n: 0 });
});

test('chart model: band, loss periods clipped to the window, gaps, and summary figures', () => {
  const rows = [
    { ts: 0, missing: false, p_mean: 500.4, expected: 480, lo: 400, hi: 600 },
    { ts: 60000, missing: false, p_mean: 700, expected: 480, lo: 400, hi: 600 },
    { ts: 120000, missing: true },
  ];
  const chart = buildLoadChart({ rows, alerts: [{ startTs: -50000, endTs: 30000 }, { startTs: 500000, endTs: 600000 }, { startTs: 100000, ongoing: true, endTs: null }], gaps: [{ from: 120000, to: null }], from: 0, to: 180000 });
  assert.equal(chart.hasBand, true);
  assert.deepEqual(chart.lossPeriods, [{ from: 0, to: 30000 }, { from: 100000, to: 180000 }]);
  assert.deepEqual(chart.gapPeriods, [{ from: 120000, to: 180000 }]);
  assert.equal(chart.minW, 500);
  assert.equal(chart.maxW, 700);
  assert.equal(chart.latestW, 700);
  assert.equal(chart.points[2].p, null);
  assert.equal(buildLoadChart({ rows: [{ ts: 0, missing: false, p_mean: 10 }], from: 0, to: 1 }).hasBand, false);
});
