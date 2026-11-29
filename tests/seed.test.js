import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed, PASSWORD } from '../src/sim/seed.js';
import { createModel } from '../src/sim/loadModel.js';
import { clearModelCache } from '../src/sim/modelRegistry.js';
import { hashKey, hashPassword } from '../src/lib/hash.js';
import { UNIT_KEYS, FREE_UNIT } from '../src/sim/unitRegistry.js';
import * as sel from '../src/store/selectors.js';
import { learningStatus } from '../src/lib/baseline.js';
import { NOW, DAY } from './helpers.js';

const count = (list, key) => list.reduce((a, x) => ({ ...a, [x[key]]: (a[x[key]] ?? 0) + 1 }), {});
let seed;
test.before(() => { seed = buildSeed(NOW); });

test('eight establishments, their owners, two admins and a unit each (Section 5.3)', () => {
  assert.equal(seed.establishments.length, 8);
  assert.deepEqual(seed.establishments.map((e) => e.name), [
    'Kainan ni Marites', 'Tinapay ni Ka Ruben', 'Sari-Sari ni Aling Dolor', 'Tubig ni Mang Berto',
    'Cool Zone Ice Storage', 'ClickPrint Computer Shop', 'Gupit Pinoy Barbershop', 'Evangelista Hardware',
  ]);
  assert.equal(seed.users.filter((u) => u.role === 'owner').length, 8);
  assert.equal(seed.users.filter((u) => u.role === 'admin').length, 2);
  assert.equal(seed.devices.length, 8);
  assert.ok(seed.establishments.every((e) => e.barangay === 'Tinga Labac'));
  assert.deepEqual(seed.establishments.map((e) => e.budget), [5000, 9500, 2300, 6000, 21000, 6500, null, 2500]);
});

test('accounts: password hashed, never stored in plain text; device keys hashed', () => {
  const text = JSON.stringify(seed);
  assert.ok(!text.includes(PASSWORD), 'no plain password in the state');
  for (const u of seed.users) assert.equal(u.passwordHash, hashPassword(u.email, PASSWORD));
  for (const d of seed.devices) {
    assert.equal(d.keyHash, hashKey(d.id, UNIT_KEYS[d.id]));
    assert.ok(!text.includes(UNIT_KEYS[d.id]), 'no plain device key in the state');
  }
  assert.ok(!seed.devices.some((d) => d.id === FREE_UNIT.id), 'WT-0009 is free for the pairing wizard');
  assert.equal(FREE_UNIT.key, 'K7M2-9QXD-4TPA');
});

test('36 alerts over 60 days with the distributions of Section 5.8', () => {
  const a = seed.alerts;
  assert.equal(a.length, 36);
  assert.deepEqual(count(a, 'type'), { afterHours: 8, baseLoadDrift: 5, abnormalSpike: 5, inefficiencyDrift: 4, lowPowerFactor: 7, voltageFault: 7 });
  assert.deepEqual(count(a, 'status'), { resolved: 32, acknowledged: 2, new: 2 });
  assert.deepEqual(count(a, 'severity'), { high: 8, medium: 17, low: 11 });
  assert.deepEqual(count(a.map((x) => ({ k: x.establishmentId })), 'k'), { 'est-1': 6, 'est-2': 7, 'est-3': 4, 'est-4': 5, 'est-5': 5, 'est-6': 5, 'est-7': 1, 'est-8': 3 });
  assert.equal(seed.feedback.filter((f) => f.label === 'useful').length, 24);
  assert.equal(seed.feedback.filter((f) => f.label === 'false_alarm').length, 5);
  assert.equal(seed.labels.length, 18);
  assert.ok(a.every((x) => x.startTs > NOW - 62 * DAY && x.endTs <= NOW));
  assert.ok(a.every((x) => x.lossKwh >= 0 && x.lossPhp >= 0 && x.tariff > 0));
  const open = a.filter((x) => x.status !== 'resolved').map((x) => `${x.establishmentId}:${x.type}:${x.status}`).sort();
  assert.deepEqual(open, ['est-2:inefficiencyDrift:acknowledged', 'est-5:inefficiencyDrift:new', 'est-6:lowPowerFactor:acknowledged', 'est-8:lowPowerFactor:new']);
});

test('the hero: about 40 kWh and 500 pesos saved, six resolved alerts, projection near 92 percent of budget', () => {
  const s = sel.savings(seed, 'est-1', NOW, true);
  assert.ok(s.available);
  assert.ok(s.savedKwh > 36 && s.savedKwh < 44, `saved ${s.savedKwh}`);
  assert.ok(s.savedPhp > 460 && s.savedPhp < 560, `saved php ${s.savedPhp}`);
  assert.equal(s.resolved.count, 6);
  const m = sel.summary(seed, 'est-1', NOW, true).month;
  assert.ok(m.budget.ratio > 0.88 && m.budget.ratio < 0.96, `ratio ${m.budget.ratio}`);
});

test('every establishment with a budget projects between 70 and 105 percent (Section 5.9)', () => {
  for (const e of seed.establishments.filter((x) => x.budget)) {
    const r = sel.summary(seed, e.id, NOW, true).month.budget.ratio;
    assert.ok(r >= 0.68 && r <= 1.07, `${e.id} ratio ${r}`);
  }
});

test('the projection and savings stay in range on other dates', () => {
  for (const now of [Date.UTC(2026, 0, 3, 2, 17), Date.UTC(2026, 4, 27, 18, 17), Date.UTC(2026, 8, 15, 10, 17)]) {
    clearModelCache();
    const s = buildSeed(now);
    const hero = sel.summary(s, 'est-1', now, true).month.budget.ratio;
    assert.ok(hero > 0.86 && hero < 0.98, `hero ${hero}`);
    const sv = sel.savings(s, 'est-1', now, true);
    assert.ok(sv.savedKwh > 34 && sv.savedKwh < 46, `savings ${sv.savedKwh}`);
  }
});

test('Gupit is learning (3 days, no budget); Cool Zone is offline with a gap forming; Evangelista has about 82 percent data quality', () => {
  const gupit = seed.establishments[6];
  assert.equal(learningStatus(gupit.dataStart, NOW).daysCollected, 3);
  assert.equal(learningStatus(gupit.dataStart, NOW).learning, true);
  assert.equal(gupit.budget, null);
  assert.equal(seed.baselines['est-7'], undefined);
  const cool = sel.unitStatus(seed, 'WT-0005', NOW);
  assert.equal(cool.online, false);
  assert.equal(cool.wifi, 'lost');
  assert.ok(seed.gaps.some((g) => g.deviceId === 'WT-0005' && g.to === null && g.filledAt === null));
  assert.equal(sel.unitStatus(seed, 'WT-0001', NOW).online, true);
  const q = sel.dataQuality(seed, 'WT-0008', NOW).pct;
  assert.ok(q > 80 && q < 84, `quality ${q}`);
});

test('the seed is a pure function of "now": same input, same state; relative to now', () => {
  const again = buildSeed(NOW);
  assert.deepEqual(again, seed);
  const later = buildSeed(NOW + 5 * DAY);
  assert.equal(later.establishments[0].dataStart - NOW - 5 * DAY, seed.establishments[0].dataStart - NOW);
  assert.ok(JSON.stringify(seed).length < 400 * 1024, 'the seed stays small');
});

test('notifications: the hero has two unread, last month summaries, one budget warning for another shop', () => {
  const hero = seed.notifications.filter((n) => n.userId === 'u-owner-1');
  assert.equal(hero.filter((n) => !n.readAt).length, 2);
  assert.ok(hero.some((n) => n.kind === 'summary' && n.email.state === 'sent'));
  assert.equal(seed.notifications.filter((n) => n.kind === 'budget').length, 1);
  assert.equal(seed.notifications.find((n) => n.kind === 'budget').establishmentId, 'est-5');
});

test('three model versions with per-site metrics; the learning shop has none', () => {
  assert.deepEqual(seed.modelRuns.map((r) => r.version), ['v1.0', 'v1.1', 'v1.2']);
  assert.equal(seed.ai.currentModelVersion, 'v1.2');
  assert.equal(seed.modelRuns[2].sites['est-7'], null);
  assert.ok(seed.modelRuns[2].sites['est-1'].precision > 0);
});

test('load model: pure, in range, counter never decreases, records match the spec batch JSON', () => {
  const est = seed.establishments[0];
  const model = createModel({ profile: seed.profiles['est-1'], hours: est.hours, dataStart: est.dataStart, injections: [] });
  assert.deepEqual(model.minute(29_000_000), model.minute(29_000_000));
  let last = -1;
  for (let m = Math.floor(NOW / 60000) - 300; m < Math.floor(NOW / 60000); m += 7) {
    const r = model.minute(m);
    assert.ok(r.v >= 227.5 && r.v <= 232.5);
    assert.ok(r.pf > 0.5 && r.pf <= 1);
    assert.ok(r.p >= 0 && r.p < 2500);
    const k = model.kwhAt(m * 60000);
    assert.ok(k >= last);
    last = k;
  }
  const aligned = NOW - (NOW % 5000);
  const rec = model.records(aligned - 15000, aligned);
  assert.deepEqual(Object.keys(rec[0]).sort(), ['f', 'i', 'kwh', 'p', 'pf', 'seq', 'ts', 'v']);
  assert.match(rec[0].ts, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  assert.equal(rec.length, 4);
});
