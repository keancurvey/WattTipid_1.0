import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, NOW, HOUR } from './helpers.js';
import { createMemoryPersist, createPersist } from '../src/store/persist.js';
import { reducer } from '../src/store/reducer.js';
import { UNIT_KEYS, FREE_UNIT } from '../src/sim/unitRegistry.js';
import { SCHEMA_VERSION } from '../src/sim/seed.js';
import { hashKey } from '../src/lib/hash.js';

const rejects = (promise, code) => assert.rejects(promise, (e) => e.code === code);

test('access rules: an owner reads only their own establishment; every other read is refused', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  const range = { from: NOW - 3 * HOUR, to: NOW, resolution: 'hour' };
  assert.ok((await store.actions.readings({ estId: 'est-1', ...range })).length > 0);
  await rejects(store.actions.readings({ estId: 'est-2', ...range }), 'forbidden');
  await rejects(store.actions.summary('est-2'), 'forbidden');
  await rejects(store.actions.settings_get('est-2'), 'forbidden');
  await rejects(store.actions.alerts({ estId: 'est-2' }), 'forbidden');
  await rejects(store.actions.export({ kind: 'alerts', estIds: ['est-2'] }), 'forbidden');
  await rejects(store.actions.export({ kind: 'labels' }), 'forbidden');
  await rejects(store.actions.admin_overview(), 'forbidden');
  const alerts = await store.actions.alerts();
  assert.equal(alerts.length, 6);
  assert.ok(alerts.every((a) => a.establishmentId === 'est-1'));
  await rejects(store.actions.readings({ estId: 'est-99', ...range }), 'not_found');
});

test('no session: nothing can be read', async () => {
  const { store } = await makeApp();
  await rejects(store.actions.alerts(), 'unauthenticated');
  await rejects(store.actions.devices_list(), 'unauthenticated');
});

test('the admin reads every establishment but changes nothing of the owners (assumption 5)', async () => {
  const { store } = await makeApp();
  store.setSession('u-admin-1');
  assert.equal((await store.actions.alerts()).length, 36);
  assert.equal((await store.actions.devices_list()).length, 8);
  assert.ok((await store.actions.readings({ estId: 'est-8', from: NOW - 3 * HOUR, to: NOW, resolution: 'hour' })).length > 0);
  const overview = await store.actions.admin_overview();
  assert.equal(overview.paired, 8);
  assert.equal(overview.online, 7);
  assert.equal(overview.model.version, 'v1.2');
  assert.ok(overview.falseAlarmShare > 0);
  await rejects(store.actions.alert_patch(store.getState().alerts[0].id, { status: 'resolved' }), 'forbidden');
  await rejects(store.actions.settings_put('est-1', { tariff: 13 }), 'forbidden');
  assert.ok((await store.actions.export({ kind: 'labels' })).length === 18);
  assert.equal((await store.actions.export({ kind: 'model_runs' })).length, 3);
});

test('device keys never leave the store', async () => {
  const { store } = await makeApp();
  for (const who of ['u-owner-1', 'u-admin-1']) {
    store.setSession(who);
    const text = JSON.stringify(await store.actions.devices_list());
    assert.ok(!text.includes('keyHash'));
    assert.ok(!text.includes(UNIT_KEYS['WT-0001']));
    assert.ok(!text.includes('"ring"'));
  }
});

test('owners patch only their own alerts: status, feedback and snooze', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-6');
  const alert = (await store.actions.alerts({ statuses: ['acknowledged'] }))[0];
  const resolved = await store.actions.alert_patch(alert.id, { status: 'resolved', note: 'Unplugged the old fridge' });
  assert.equal(resolved.status, 'resolved');
  assert.equal(resolved.resolveNote, 'Unplugged the old fridge');
  assert.equal(resolved.timeline.at(-1).status, 'resolved');
  await rejects(store.actions.alert_patch(alert.id, { status: 'acknowledged' }), 'invalid');
  const fb = await store.actions.alert_patch(alert.id, { feedback: { label: 'useful' } });
  assert.equal(fb.feedback, 'useful');
  assert.equal(store.getState().feedback.find((f) => f.alertId === alert.id).label, 'useful');
  const snoozed = await store.actions.alert_patch(alert.id, { snooze: '4h' });
  assert.equal(snoozed.snoozedUntil, NOW + 4 * HOUR);
  const otherId = store.getState().alerts.find((a) => a.establishmentId === 'est-1').id;
  await rejects(store.actions.alert_patch(otherId, { status: 'resolved' }), 'forbidden');
  await rejects(store.actions.alert_patch(alert.id, { feedback: { label: 'great' } }), 'invalid');
});

test('the store-and-forward queue: edits made offline wait, then confirm in order on reconnect', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-8');
  store.setConnection('offline');
  const alert = (await store.actions.alerts({ statuses: ['new'] }))[0];
  const patched = await store.actions.alert_patch(alert.id, { status: 'acknowledged' });
  assert.equal(patched.syncState, 'queued');
  await store.actions.settings_put('est-8', { tariff: 13.5 });
  assert.equal(store.getState().queue.length, 2);
  assert.equal(store.getState().establishments.find((e) => e.id === 'est-8').syncState, 'queued');
  assert.equal(store.getState().establishments.find((e) => e.id === 'est-8').tariff, 13.5, 'the edit is kept locally');
  store.setConnection('online');
  assert.equal(store.getState().queue.length, 0);
  assert.equal(store.getState().alerts.find((a) => a.id === alert.id).syncState, 'synced');
  assert.equal(store.getState().establishments.find((e) => e.id === 'est-8').syncState, 'synced');
});

test('settings are validated; a tariff change reaches new alert pesos at once', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  await rejects(store.actions.settings_put('est-1', { tariff: 0 }), 'invalid');
  await rejects(store.actions.settings_put('est-1', { budget: -5 }), 'invalid');
  await rejects(store.actions.settings_put('est-1', { name: '  ' }), 'invalid');
  const out = await store.actions.settings_put('est-1', { tariff: 14, budget: null, limits: { loadLimitW: 4000 }, notif: { types: { voltageFault: false } } });
  assert.equal(out.tariff, 14);
  assert.equal(out.budget, null);
  assert.equal(out.limits.loadLimitW, 4000);
  assert.equal(out.notif.types.voltageFault, false);
  assert.equal(out.notif.types.afterHours, true);
});

test('pairing: needs a connection; a wrong key, an unknown unit and a unit paired elsewhere are refused alike', async () => {
  const { store } = await makeApp();
  // Give owner 7 a shop without a unit, like a new sign-up.
  store.dispatch({ type: 'batch', actions: [{ type: 'remove', table: 'devices', id: 'WT-0007' }] });
  store.setSession('u-owner-7');
  store.setConnection('offline');
  await rejects(store.actions.devices_pair({ deviceId: FREE_UNIT.id, key: FREE_UNIT.key }), 'offline');
  store.setConnection('online');
  await rejects(store.actions.devices_pair({ deviceId: FREE_UNIT.id, key: 'K000-0000-0000' }), 'unit_not_recognised');
  await rejects(store.actions.devices_pair({ deviceId: 'WT-0042', key: 'K000-0000-0000' }), 'unit_not_recognised');
  await rejects(store.actions.devices_pair({ deviceId: 'WT-0001', key: UNIT_KEYS['WT-0001'] }), 'unit_not_recognised');
  const device = await store.actions.devices_pair({ deviceId: FREE_UNIT.id, key: FREE_UNIT.key });
  assert.equal(device.id, FREE_UNIT.id);
  assert.ok(!('keyHash' in device));
  const stored = store.getState().devices.find((d) => d.id === FREE_UNIT.id);
  assert.equal(stored.keyHash, hashKey(FREE_UNIT.id, FREE_UNIT.key));
  assert.ok(!JSON.stringify(store.getState()).includes(FREE_UNIT.key));
  assert.equal(store.getState().establishments.find((e) => e.id === 'est-7').deviceId, FREE_UNIT.id);
  await rejects(store.actions.devices_pair({ deviceId: FREE_UNIT.id, key: FREE_UNIT.key }), 'unit_not_recognised');
});

test('readings: aggregates on demand, missing where no data was received', async () => {
  const { store } = await makeApp();
  store.setSession('u-admin-1');
  const hourly = await store.actions.readings({ estId: 'est-5', from: NOW - 6 * HOUR, to: NOW, resolution: 'hour' });
  assert.ok(hourly.some((r) => r.missing), 'the offline unit shows a gap');
  assert.ok(hourly.some((r) => !r.missing && r.p_mean > 0));
  const minutes = await store.actions.readings({ estId: 'est-1', from: NOW - HOUR, to: NOW, resolution: '1min' });
  assert.equal(minutes.length, 60);
  assert.ok(minutes.every((r) => !r.missing && r.p_min <= r.p_max));
  await rejects(store.actions.readings({ estId: 'est-1', from: 0, to: NOW, resolution: 'week' }), 'invalid');
});

test('summary: today, month to date and the projection against the budget', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  const s = await store.actions.summary('est-1');
  assert.ok(s.today.kwh > 0 && s.today.php > 0);
  assert.ok(s.month.kwh > s.today.kwh);
  assert.ok(s.month.projectedKwh > s.month.kwh);
  assert.ok(s.month.budget.ratio > 0.85 && s.month.budget.ratio < 1);
  store.setSession('u-owner-7');
  const learning = await store.actions.summary('est-7');
  assert.equal(learning.learning.learning, true);
  assert.equal(learning.month.projectedKwh, null);
});

test('persistence: state survives a reload; a different schema version starts again; reset restores the seed and signs out', async () => {
  const persist = createMemoryPersist();
  const first = await makeApp({ persist });
  first.store.setSession('u-owner-1');
  first.store.setTiming('realistic');
  await first.store.flush();
  const second = await makeApp({ persist });
  assert.equal(second.store.getState().meta.seededAt, first.store.getState().meta.seededAt);
  assert.equal(second.store.getState().prefs.timing, 'realistic');
  assert.equal(second.store.getState().session.userId, 'u-owner-1', 'the session is remembered');
  const old = createPersist({ idb: null, ls: null, schemaVersion: SCHEMA_VERSION + 1 });
  await old.save(first.store.getState());
  assert.equal(await old.load(), null);
  await second.store.reset();
  assert.equal(second.store.getState().session, null);
  assert.equal(second.store.getState().prefs.timing, 'quick');
  assert.equal(second.store.getState().alerts.length, 36);
});

test('the reducer bumps the data version only when the load model would change', () => {
  const state = { meta: { dataVersion: 1 }, injections: [], alerts: [], prefs: {} };
  const a = reducer(state, { type: 'upsert', table: 'alerts', record: { id: 'x' } });
  assert.equal(a.meta.dataVersion, 1);
  const b = reducer(state, { type: 'upsert', table: 'injections', record: { id: 'i' } });
  assert.equal(b.meta.dataVersion, 2);
  const c = reducer(state, { type: 'batch', actions: [{ type: 'merge', key: 'prefs', value: { a: 1 } }, { type: 'upsert', table: 'injections', record: { id: 'j' } }] });
  assert.equal(c.meta.dataVersion, 2);
});
