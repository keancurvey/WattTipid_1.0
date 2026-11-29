import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, alertsOf, NOW, MINUTE, HOUR } from './helpers.js';
import { buildRun, runInstant, startScenario, unavailableReason, SCENARIOS } from '../src/sim/scenarios.js';
import { runtimeTick } from '../src/sim/runtime.js';
import * as sel from '../src/store/selectors.js';

const run = (app, id, estId = 'est-1') => startScenario({ store: app.store, engine: app.engine, id, estId });
const created = (app, estId = 'est-1') => alertsOf(app.store, estId, NOW);

test('Loss: after-hours load: medium after about 40 s, then the same alert rises to high and the email is sent (no duplicate)', async () => {
  const app = await makeApp();
  const r = run(app, 'loss.afterHours');
  assert.ok(r.ok);
  assert.ok(app.store.getState().run, 'running');
  app.advance(45 * 1000);
  let list = created(app);
  assert.equal(list.length, 1);
  assert.equal(list[0].type, 'afterHours');
  assert.equal(list[0].severity, 'medium');
  const id = list[0].id;
  app.advance(45 * 1000);
  list = created(app);
  assert.equal(list.length, 1, 'no duplicate alert');
  assert.equal(list[0].id, id);
  assert.equal(list[0].severity, 'high');
  const mails = app.store.getState().notifications.filter((n) => n.createdAt >= NOW && n.params.alertId === id);
  assert.equal(mails.filter((n) => n.email.state === 'sent').length, 1, 'one email, on the rise to high');
  assert.equal(app.store.getState().run, null, 'the run is over');
  assert.ok(list[0].lossKwh > 0 && list[0].lossPhp > 0);
});

test('each loss scenario writes an alert of the right type and severity (Section 6)', async () => {
  const expected = {
    'loss.baseDrift': ['baseLoadDrift', 'medium'],
    'loss.spike': ['abnormalSpike', 'high'],
    'loss.inefficiency': ['inefficiencyDrift', 'medium'],
    'loss.lowPf': ['lowPowerFactor', 'medium'],
    'loss.voltage': ['voltageFault', 'high'],
  };
  for (const [id, [type, severity]] of Object.entries(expected)) {
    const app = await makeApp();
    run(app, id);
    app.advance(100 * 1000);
    const list = created(app);
    assert.equal(list.length, 1, `${id}: ${list.map((a) => a.type)}`);
    assert.equal(list[0].type, type, id);
    assert.equal(list[0].severity, severity, id);
    assert.equal(app.store.getState().run, null);
  }
});

test('base load drift starts low and rises to medium (a time-lapse of five days)', async () => {
  const app = await makeApp();
  run(app, 'loss.baseDrift');
  app.advance(45 * 1000);
  assert.equal(created(app)[0].severity, 'low');
  app.advance(45 * 1000);
  assert.equal(created(app)[0].severity, 'medium');
  assert.equal(created(app).length, 1);
});

test('high-severity alerts raise a banner notification; voltage in quiet hours holds the email', async () => {
  const app = await makeApp();
  run(app, 'loss.spike');
  app.advance(20 * 1000);
  const n = app.store.getState().notifications.find((x) => x.createdAt >= NOW && x.kind === 'alert');
  assert.equal(n.banner, true);
  assert.equal(n.email.state, 'sent');
  const late = await makeApp({ now: Date.UTC(2026, 10, 28, 15, 30) }); // 11:30 PM in Manila
  run(late, 'loss.voltage');
  late.advance(20 * 1000);
  const held = late.store.getState().notifications.find((x) => x.kind === 'alert' && x.createdAt >= Date.UTC(2026, 10, 28, 15, 30));
  assert.equal(held.email.state, 'held');
  assert.ok(held.email.heldUntil > late.now());
});

test('the after-hours event sits in a closed period whatever time it is run (open shop: the previous night)', async () => {
  const noon = Date.UTC(2026, 10, 28, 4, 0); // 12:00 PM in Manila: Kainan ni Marites is open
  const app = await makeApp({ now: noon });
  run(app, 'loss.afterHours');
  app.advance(100 * 1000);
  const [a] = alertsOf(app.store, 'est-1', noon);
  assert.equal(a.type, 'afterHours');
  assert.equal(a.severity, 'high');
  assert.ok(a.endTs < noon);
});

test('Realistic timing: the event starts now and the rule scan and 15-minute cycle find it within about 30 minutes', async () => {
  const app = await makeApp();
  app.store.setTiming('realistic');
  run(app, 'loss.afterHours');
  assert.equal(created(app).length, 0);
  let firstAlertAt = null;
  for (let m = 1; m <= 40; m++) {
    app.advance(MINUTE);
    runtimeTick(app.store, app.now());
    if (!firstAlertAt && created(app).length) firstAlertAt = m;
  }
  assert.ok(firstAlertAt && firstAlertAt >= 15 && firstAlertAt <= 30, `first alert after ${firstAlertAt} min`);
  assert.equal(created(app).length, 1);
});

test('finishing at once: starting a new run, or reloading, applies what is still waiting', async () => {
  const app = await makeApp();
  run(app, 'loss.afterHours');
  assert.equal(created(app).length, 0, 'nothing is found before the first alert step');
  run(app, 'loss.voltage');
  const types = created(app).map((a) => a.type).sort();
  assert.deepEqual(types, ['afterHours']);
  assert.equal(created(app)[0].severity, 'high', 'the first run was finished, so the alert is already high');
  app.engine.finishNow();
  assert.deepEqual(created(app).map((a) => a.type).sort(), ['afterHours', 'voltageFault']);
  assert.equal(app.store.getState().run, null);

  // A reload mid-run: the saved state still has the run; resuming finishes it at once.
  const first = await makeApp();
  run(first, 'loss.spike');
  assert.ok(first.store.getState().run);
  await first.store.flush();
  const second = await makeApp({ persist: first.persist, now: first.now() + 5000 });
  assert.ok(second.store.getState().run, 'saved with the run');
  second.engine.resume();
  assert.equal(second.store.getState().run, null);
  assert.equal(alertsOf(second.store, 'est-1', NOW).filter((a) => a.type === 'abnormalSpike').length, 1);
});

test('signing out does not stop a run', async () => {
  const app = await makeApp();
  app.store.setSession('u-owner-1');
  run(app, 'loss.afterHours');
  app.store.clearSession();
  assert.ok(app.store.getState().run, 'still running');
  app.advance(100 * 1000);
  assert.equal(created(app)[0].severity, 'high');
});

test('stopping (reset) clears a run without applying it', async () => {
  const app = await makeApp();
  run(app, 'loss.afterHours');
  app.engine.stop();
  assert.equal(app.store.getState().run, null);
  app.advance(100 * 1000);
  assert.equal(created(app).length, 0, 'cancelled timers never fire');
});

test('Unit: Wi-Fi drops, then returns: the unit shows offline, a gap forms, the backlog catches up', async () => {
  const app = await makeApp();
  const dev = () => app.store.getState().devices.find((d) => d.id === 'WT-0001');
  run(app, 'unit.wifiDrops');
  assert.equal(dev().wifi, 'lost');
  app.advance(15 * 1000);
  assert.equal(sel.unitStatus(app.store.getState(), 'WT-0001', app.now()).online, false);
  assert.ok(app.store.getState().gaps.some((g) => g.deviceId === 'WT-0001' && g.to === null));
  const r = runInstant(app.store, 'unit.wifiReturns', 'est-1');
  assert.equal(r.ok, true);
  assert.equal(r.filledGaps, 1);
  assert.equal(dev().wifi, 'good');
  assert.equal(sel.unitStatus(app.store.getState(), 'WT-0001', app.now()).online, true);
});

test('Unit: late upload reveals a loss: the gap is not zero load and the alert appears after the upload', async () => {
  const app = await makeApp({ now: Date.UTC(2026, 10, 28, 15, 0) });
  run(app, 'unit.lateUpload', 'est-6');
  assert.equal(app.store.getState().devices.find((d) => d.id === 'WT-0006').wifi, 'lost');
  assert.equal(alertsOf(app.store, 'est-6', app.now() - HOUR).length, 0, 'nothing is known before the upload');
  app.advance(20 * 1000);
  const [a] = alertsOf(app.store, 'est-6', app.now() - HOUR);
  assert.equal(a.type, 'afterHours');
  assert.equal(app.store.getState().devices.find((d) => d.id === 'WT-0006').wifi, 'good');
  assert.ok(a.startTs < app.now() - 60 * MINUTE, 'it happened inside the gap');
  assert.ok(app.store.getState().gaps.filter((g) => g.deviceId === 'WT-0006' && g.filledAt).length >= 1);
});

test('Unit toggles: weak Wi-Fi and missing memory card flip and flip back', async () => {
  const app = await makeApp();
  const dev = () => app.store.getState().devices.find((d) => d.id === 'WT-0001');
  runInstant(app.store, 'unit.weakWifi', 'est-1');
  assert.equal(dev().wifi, 'weak');
  assert.equal(sel.unitStatus(app.store.getState(), 'WT-0001', app.now()).online, true);
  runInstant(app.store, 'unit.weakWifi', 'est-1');
  assert.equal(dev().wifi, 'good');
  runInstant(app.store, 'unit.cardMissing', 'est-1');
  assert.equal(dev().sd, 'missing');
  runInstant(app.store, 'unit.cardMissing', 'est-1');
  assert.equal(dev().sd, 'ok');
});

test('Bill: a heavy-use day pushes the projection past the budget and a warning arrives', async () => {
  const app = await makeApp();
  const before = sel.summary(app.store.getState(), 'est-1', app.now(), true).month.budget.ratio;
  const r = runInstant(app.store, 'budget.projection', 'est-1');
  assert.equal(r.ok, true);
  assert.ok(r.extraKwh >= 30);
  const after = sel.summary(app.store.getState(), 'est-1', app.now(), true).month.budget;
  assert.ok(before < 1 && after.ratio > 1 && after.over);
  assert.ok(app.store.getState().notifications.some((n) => n.kind === 'budget' && n.establishmentId === 'est-1' && n.createdAt >= NOW));
});

test('Monthly summary: a notification arrives with the email sent', async () => {
  const app = await makeApp();
  const r = runInstant(app.store, 'summary.ready', 'est-1');
  assert.equal(r.email, 'sent');
  assert.ok(app.store.getState().notifications.some((n) => n.kind === 'summary' && n.createdAt >= NOW && n.email.state === 'sent'));
});

test('Admin: retrain takes about 10 s and adds a model version with refreshed baselines', async () => {
  const app = await makeApp();
  run(app, 'admin.retrain');
  app.advance(5000);
  assert.equal(app.store.getState().modelRuns.length, 3);
  app.advance(6000);
  const s = app.store.getState();
  assert.equal(s.modelRuns.length, 4);
  assert.equal(s.ai.currentModelVersion, 'v1.3');
  assert.ok(s.modelRuns[3].precision > s.modelRuns[2].precision);
  assert.ok(s.baselines['est-1'].updatedAt >= NOW + 9000, 'baseline refreshed at the retrain');
});

test('scenarios say why they cannot run', async () => {
  const app = await makeApp();
  const state = app.store.getState();
  assert.equal(unavailableReason(state, 'budget.projection', 'est-7'), 'noBudget');
  assert.equal(unavailableReason(state, 'unit.wifiReturns', 'est-1'), 'wifiNotLost');
  assert.equal(unavailableReason(state, 'unit.wifiReturns', 'est-5'), null);
  assert.equal(unavailableReason(state, 'unit.wifiDrops', 'est-5'), 'wifiAlreadyLost');
  assert.equal(run(app, 'unit.wifiDrops', 'est-5').ok, false);
  assert.equal(runInstant(app.store, 'budget.projection', 'est-7').ok, false);
});

test('every scenario in the catalog builds a timeline or runs at once', async () => {
  const app = await makeApp();
  for (const s of SCENARIOS.filter((x) => x.kind === 'run')) {
    for (const timing of ['quick', 'realistic']) {
      app.store.setTiming(timing);
      const built = buildRun(app.store.getState(), s.id, 'est-1', app.now());
      assert.ok(built.steps.length >= 1, `${s.id} ${timing}`);
      assert.ok(built.steps.every((st) => typeof st.at === 'number' && st.op));
    }
  }
});
