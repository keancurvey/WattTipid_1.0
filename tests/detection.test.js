import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/sim/seed.js';
import { clearModelCache } from '../src/sim/modelRegistry.js';
import * as ai from '../src/sim/ai.js';
import { NOW, DAY, MINUTE } from './helpers.js';

// Detection with no staged events: the shops' normal load must not raise anything (false alarms hurt trust).
test('no false events over 20 days of normal load, for every establishment, on two dates', () => {
  for (const now of [NOW, Date.UTC(2026, 2, 3, 5, 40)]) {
    clearModelCache();
    const seed = buildSeed(now);
    const clean = { ...seed, injections: [], alerts: [], meta: { ...seed.meta, dataVersion: 500, seededAt: now + 1 } };
    for (const est of seed.establishments) {
      const ctx = ai.ctxFromState(clean, est.id, now);
      const days = Math.min(20, Math.floor((now - est.dataStart) / DAY) - 1);
      for (let d = days; d > 0; d--) {
        const events = ai.detectEvents(ctx, ai.windowsFor(ctx, now - d * DAY, now - (d - 1) * DAY));
        assert.deepEqual(events.map((e) => e.type), [], `${est.id} on day -${d}`);
      }
      assert.deepEqual(ai.driftEvents(ctx).map((e) => e.type), [], `${est.id} drift`);
    }
  }
});

test('a learning establishment (under 7 days) only gets the rule checks', () => {
  const seed = buildSeed(NOW);
  const ctx = ai.ctxFromState(seed, 'est-7', NOW);
  assert.equal(ctx.learning, true);
  assert.equal(ctx.baseline, null);
  assert.deepEqual(ai.driftEvents(ctx), []);
  // The seeded voltage fault of two days ago is a rule event and is found without a baseline.
  const alert = seed.alerts.find((a) => a.establishmentId === 'est-7');
  const events = ai.detectEvents(ctx, ai.windowsFor(ctx, alert.startTs - 30 * MINUTE, alert.endTs + 30 * MINUTE), { rulesOnly: true });
  assert.deepEqual(events.map((e) => e.type), ['voltageFault']);
});

test('the seeded alerts match what detection finds in the load model (history and live pipeline agree)', () => {
  const seed = buildSeed(NOW);
  let checked = 0;
  for (const a of seed.alerts.filter((x) => ['afterHours', 'voltageFault', 'lowPowerFactor', 'abnormalSpike'].includes(x.type))) {
    const est = seed.establishments.find((e) => e.id === a.establishmentId);
    if (est.id === 'est-7') continue;
    const ctx = ai.ctxFromState(seed, est.id, NOW);
    const events = ai.detectEvents(ctx, ai.windowsFor(ctx, a.startTs - 30 * MINUTE, a.endTs + 30 * MINUTE));
    assert.ok(events.some((e) => e.type === a.type), `${a.id} is found again`);
    checked++;
  }
  assert.ok(checked >= 20);
});
