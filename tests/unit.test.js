import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, alertsOf, NOW, MINUTE, HOUR, DAY } from './helpers.js';
import { runtimeTick, unitTick } from '../src/sim/runtime.js';
import { getUnitLink } from '../src/lib/unitLink.js';
import { UNIT_KEYS } from '../src/sim/unitRegistry.js';
import * as sel from '../src/store/selectors.js';

test('a normal upload round: records arrive in order, the ring keeps the latest 120, the counter only grows', async () => {
  const app = await makeApp();
  app.advance(60 * 1000);
  unitTick(app.store, app.now());
  const d = app.store.getState().devices.find((x) => x.id === 'WT-0001');
  assert.ok(app.now() - d.lastAcceptedTs <= 5000);
  assert.equal(d.ring.length, 120);
  assert.ok(d.ring.every((r, i) => i === 0 || r.ts > d.ring[i - 1].ts));
  assert.ok(d.ring.every((r, i) => i === 0 || r.kwh >= d.ring[i - 1].kwh));
  assert.equal(app.store.getState().units['WT-0001'].lastAckedTs, d.lastAcceptedTs);
});

test('the unit link status: online, then offline after 3 minutes without an upload', async () => {
  const app = await makeApp();
  const link = getUnitLink();
  assert.equal(link.status('WT-0001').online, true);
  // A lost Wi-Fi flag alone does not make the unit offline: it takes 3 minutes without an upload (PLAN.md 5.5).
  app.store.dispatch({ type: 'upsert', table: 'devices', record: { ...app.store.getState().devices[0], wifi: 'lost', lastSeen: app.now() - 2 * 60000 } });
  assert.equal(link.status('WT-0001').online, true);
  app.advance(61 * 1000);
  assert.equal(link.status('WT-0001').online, false);
  assert.equal(link.pair('WT-0009', 'nope').ok, false);
});

test('Wi-Fi lost: a gap opens, the unit goes offline; on return the backlog arrives in order in batches of at most 100 and fills the gap', async () => {
  const app = await makeApp();
  const { store } = app;
  const dev = () => store.getState().devices.find((x) => x.id === 'WT-0001');
  store.dispatch({ type: 'upsert', table: 'devices', record: { ...dev(), wifi: 'lost' } });
  app.advance(2 * HOUR);
  unitTick(store, app.now());
  assert.equal(sel.unitStatus(store.getState(), 'WT-0001', app.now()).online, false);
  assert.equal(store.getState().gaps.filter((g) => g.deviceId === 'WT-0001' && g.to === null).length, 1);
  const lastBefore = dev().lastAcceptedTs;

  // Record every batch the cloud receives.
  const seen = [];
  const original = store.ingest;
  store.ingest = (batch, key) => { seen.push(batch.records.map((r) => Date.parse(r.ts))); return original(batch, key); };
  store.dispatch({ type: 'upsert', table: 'devices', record: { ...dev(), wifi: 'good' } });
  const filled = unitTick(store, app.now());

  assert.ok(seen.length >= 14, 'two hours is at least 14 batches');
  assert.ok(seen.every((b) => b.length <= 100));
  const flat = seen.flat();
  assert.ok(flat.every((t, i) => i === 0 || t > flat[i - 1]), 'in order');
  assert.ok(flat[0] > lastBefore);
  assert.equal(filled.length, 1);
  assert.equal(store.getState().gaps.find((g) => g.deviceId === 'WT-0001' && g.filledAt).filledAt, app.now());
  assert.ok(app.now() - dev().lastAcceptedTs <= 5000);
  assert.ok(store.getState().notifications.some((n) => n.kind === 'dataCaughtUp' && n.establishmentId === 'est-1'));
});

test('re-sending a batch is harmless (idempotent) and a wrong key is refused', async () => {
  const app = await makeApp();
  app.advance(30 * 1000);
  const link = getUnitLink();
  const d = app.store.getState().devices[0];
  app.store.dispatch({ type: 'setIn', key: 'units', sub: d.id, value: { lastAckedTs: d.lastAcceptedTs - 60000 } });
  const [{ key, batch }] = link.batches(d.id, app.now());
  const first = app.store.ingest(batch, key);
  const again = app.store.ingest(batch, key);
  assert.ok(first.accepted.length > 0);
  assert.equal(again.accepted.length, 0);
  assert.equal(again.duplicates, batch.records.length);
  assert.equal(app.store.ingest(batch, 'wrong').error, 'unauthorised');
  assert.equal(key, UNIT_KEYS[d.id]);
});

test('a very long absence is not replayed record by record: the old readings count as lost', async () => {
  const app = await makeApp();
  app.advance(3 * DAY);
  unitTick(app.store, app.now());
  const lost = app.store.getState().gaps.filter((g) => g.lost && g.deviceId === 'WT-0001');
  assert.equal(lost.length, 1);
  assert.ok(app.now() - app.store.getState().devices[0].lastAcceptedTs < 10 * MINUTE);
});

test('the runtime tick keeps units, the AI cycle and held emails moving', async () => {
  const app = await makeApp();
  for (let i = 0; i < 20; i++) { app.advance(60 * 1000); runtimeTick(app.store, app.now()); }
  const ai = app.store.getState().ai;
  assert.ok(app.now() - ai.lastCycleAt < 16 * MINUTE);
  assert.ok(alertsOf(app.store, 'est-1', NOW).length === 0, 'normal load raises nothing');
});
