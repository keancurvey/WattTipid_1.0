import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { SCENARIOS } from '../src/sim/scenarios.js';
import { LOSS_TYPES } from '../src/lib/classify.js';
import { alertText } from '../src/lib/alertText.js';

const root = new URL('../src/', import.meta.url);
const read = (lng, ns) => JSON.parse(readFileSync(new URL(`i18n/locales/${lng}/${ns}.json`, root), 'utf8'));
const pick = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);

test('every scenario has a label in English and Filipino', () => {
  for (const lng of ['en', 'fil']) {
    const p = read(lng, 'presenter');
    for (const s of SCENARIOS) assert.equal(typeof pick(p, s.labelKey), 'string', `${lng} ${s.labelKey}`);
  }
});

test('every translation key used by the presenter components exists in both languages', () => {
  const dir = new URL('components/presenter/', root);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.jsx'))) {
    const text = readFileSync(new URL(file, dir), 'utf8');
    const defaultNs = file === 'ScenarioToasts.jsx' ? 'common' : 'presenter';
    for (const m of text.matchAll(/\bt\('([\w:.]+)'/g)) {
      const [ns, key] = m[1].includes(':') ? m[1].split(':') : [defaultNs, m[1]];
      for (const lng of ['en', 'fil']) assert.equal(typeof pick(read(lng, ns), key), 'string', `${file}: ${lng} ${ns}:${key}`);
    }
  }
  for (const lng of ['en', 'fil']) {
    const p = read(lng, 'presenter');
    for (const k of ['noUnit', 'noBudget', 'wifiNotLost', 'wifiAlreadyLost', 'noEstablishment']) assert.equal(typeof p.unavailable[k], 'string');
    for (const k of ['scenarios', 'unit', 'retrain', 'timing', 'connection', 'switch', 'reset', 'splash']) assert.equal(typeof p.section[k], 'string');
  }
});

test('alert type names, explanations and suggested actions exist for all six loss types (Section 5.12)', () => {
  for (const lng of ['en', 'fil']) {
    const a = read(lng, 'alerts');
    for (const type of LOSS_TYPES) {
      assert.equal(typeof a.type[type], 'string', `${lng} type ${type}`);
      assert.equal(typeof a.action[type], 'string', `${lng} action ${type}`);
    }
    for (const k of ['afterHours', 'baseLoadDrift', 'abnormalSpike', 'inefficiencyDrift', 'lowPowerFactor', 'voltageDropped', 'voltageRose']) assert.equal(typeof a.explain[k], 'string');
  }
  assert.equal(read('en', 'alerts').type.afterHours, 'After-hours load');
  assert.equal(read('en', 'alerts').type.abnormalSpike, 'Abnormal spike or overload');
});

test('every alert text keeps all its placeholders filled in, in both languages', () => {
  const t = (lng) => (key, p = {}) => {
    const [ns, k] = key.split(':');
    return pick(read(lng, ns), k).replace(/\{\{(\w+)\}\}/g, (_, n) => (n in p ? String(p[n]) : `<<${n}>>`));
  };
  const now = Date.UTC(2026, 10, 28, 12, 0);
  const alerts = [
    { type: 'afterHours', params: { x: 480, start: now, end: now + 3600000 } },
    { type: 'baseLoadDrift', params: { x: 80, n: 5 } },
    { type: 'abnormalSpike', params: { peak: 5700, time: now, x: 3800 } },
    { type: 'inefficiencyDrift', params: { x: 19, n: 2 } },
    { type: 'lowPowerFactor', params: { pf: 0.72, durationMin: 80, limit: 0.85 } },
    { type: 'voltageFault', params: { direction: 'low', v: 196, time: now, low: 207, high: 253 } },
    { type: 'voltageFault', params: { direction: 'high', v: 258, time: now, low: 207, high: 253 } },
  ];
  for (const lng of ['en', 'fil']) {
    for (const a of alerts) {
      const out = alertText(t(lng), a, lng);
      assert.ok(!out.explanation.includes('<<') && !out.explanation.includes('{{'), `${lng} ${a.type}: ${out.explanation}`);
      assert.ok(out.explanation.length > 20 && out.action.length > 20 && out.typeName.length > 3);
    }
  }
});
