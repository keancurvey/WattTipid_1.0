import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha256, hashKey } from '../src/lib/hash.js';
import { DAY, HOUR, MIN, dateKey, dayStart, hourOfWeek, inQuietHours, monthStart, nextMonthStart, quietEnd, weekday } from '../src/lib/time.js';
import { buildBaseline, daysCollected, expectedAt, expectedKwhBetween, learningStatus, mad, median } from '../src/lib/baseline.js';
import { fillShortGaps, toWindows } from '../src/lib/windows.js';
import { ruleFlags, defaultLimits, voltageDeviationPct } from '../src/lib/lossRules.js';
import { classify } from '../src/lib/classify.js';
import { findMerge, flagRuns, quantify, severity } from '../src/lib/loss.js';
import { budgetState, projectMonthEnd } from '../src/lib/billing.js';
import { savingsFrom, savingsPeriods } from '../src/lib/savings.js';
import { emailDecision, defaultNotificationSettings } from '../src/lib/notify.js';
import { alertText } from '../src/lib/alertText.js';
import { canReadEstablishment, gearSections, scenarioTarget } from '../src/lib/permissions.js';
import { peso } from '../src/lib/format.js';
import { setUnitLink, getUnitLink } from '../src/lib/unitLink.js';

const SAT_8PM = Date.UTC(2026, 10, 28, 12, 8);

test('sha256 matches node:crypto, including non-ASCII text', () => {
  for (const s of ['', 'abc', 'x'.repeat(200), 'héllo ₱ wörld']) assert.equal(sha256(s), createHash('sha256').update(s).digest('hex'));
  assert.notEqual(hashKey('WT-0001', 'a'), hashKey('WT-0001', 'b'));
});

test('Manila time helpers: weekday, hour of week, month bounds, quiet hours across midnight', () => {
  assert.equal(weekday(SAT_8PM), 6);
  assert.equal(hourOfWeek(SAT_8PM), 6 * 24 + 20);
  assert.equal(dateKey(SAT_8PM), '2026-11-28');
  assert.equal(new Date(monthStart(SAT_8PM)).toISOString(), '2026-10-31T16:00:00.000Z');
  assert.equal(new Date(nextMonthStart(SAT_8PM)).toISOString(), '2026-11-30T16:00:00.000Z');
  assert.equal(dayStart(SAT_8PM) % DAY, 16 * HOUR);
  const quiet = { from: '22:00', to: '06:00' };
  assert.equal(inQuietHours(SAT_8PM, quiet), false);
  assert.equal(inQuietHours(SAT_8PM + 2 * HOUR, quiet), true);
  assert.equal(inQuietHours(SAT_8PM + 9 * HOUR, quiet), true);
  assert.equal(new Date(quietEnd(SAT_8PM + 2 * HOUR, quiet) + 8 * HOUR).toISOString().slice(11, 16), '06:00');
});

test('median, MAD and baseline by hour of week and day type', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(mad([1, 2, 3, 4, 100]), 1);
  const hours = { 0: null, 1: { open: 360, close: 1140 }, 2: { open: 360, close: 1140 }, 3: { open: 360, close: 1140 }, 4: { open: 360, close: 1140 }, 5: { open: 360, close: 1140 }, 6: { open: 360, close: 1140 } };
  const samples = [];
  for (let w = 0; w < 5; w++) samples.push({ t: SAT_8PM - w * 7 * DAY, p: 100 + w, pk: 150 });
  const b = buildBaseline(samples, { hours, now: SAT_8PM, modelVersion: 'v1.2' });
  const exp = expectedAt(b, SAT_8PM, hours);
  assert.equal(exp.e, 102);
  assert.ok(exp.s >= 15, 'spread has a floor');
  assert.equal(expectedAt(null, SAT_8PM, hours), null);
  // Special days are left out of the baseline.
  const special = [{ date: '2026-11-28', kind: 'special' }];
  const b2 = buildBaseline(samples, { hours, specialDays: special, now: SAT_8PM, modelVersion: 'v1.2' });
  assert.equal(expectedAt(b2, SAT_8PM, hours).e, 102.5);
  assert.ok(expectedKwhBetween(b, SAT_8PM, SAT_8PM + HOUR, hours) > 0);
});

test('learning status: under 7 days only the rule checks run, 14 days recommended', () => {
  assert.deepEqual(learningStatus(SAT_8PM - 3 * DAY, SAT_8PM), { learning: true, daysCollected: 3, minDays: 7, recommendedDays: 14 });
  assert.equal(learningStatus(SAT_8PM - 7 * DAY, SAT_8PM).learning, false);
  assert.equal(daysCollected(SAT_8PM, SAT_8PM - 1), 0);
});

test('short gaps (5 minutes or less) are filled and longer ones stay missing', () => {
  const row = (i, missing = false) => ({ t: i * MIN, p: 100 + i, v: 230, i: 1, pf: 0.9, f: 60, missing });
  const rows = Array.from({ length: 20 }, (_, i) => row(i, (i >= 3 && i <= 6) || (i >= 10 && i <= 16)));
  const filled = fillShortGaps(rows);
  assert.ok(filled.slice(3, 7).every((r) => !r.missing && r.filled));
  assert.ok(filled.slice(10, 17).every((r) => r.missing));
  const windows = toWindows(filled);
  assert.equal(windows.filter((w) => w.gap).length >= 1, true);
});

test('rule checks: voltage, over-current, load limit, power factor', () => {
  const L = defaultLimits();
  const w = { gap: false, vMin: 200, vMax: 231, iMax: 10, pMean: 500, pfMean: 0.92 };
  assert.equal(ruleFlags(w, L).voltage, 'low');
  assert.equal(ruleFlags({ ...w, vMin: 229, vMax: 260 }, L).voltage, 'high');
  assert.equal(ruleFlags({ ...w, vMin: 229, iMax: 28 }, L).overCurrent, true);
  assert.equal(ruleFlags({ ...w, vMin: 229, iMax: 26 }, L).overCurrent, false);
  assert.equal(ruleFlags({ ...w, vMin: 229, pMean: 3100 }, L).loadLimit, true);
  assert.equal(ruleFlags({ ...w, vMin: 229, pfMean: 0.8 }, L).lowPf, true);
  assert.equal(voltageDeviationPct(196), 15);
  assert.equal(voltageDeviationPct(205), 11);
});

test('persistence: runs of consecutive flagged windows', () => {
  const w = (i, flag, gap = false) => ({ start: i * 5 * MIN, end: (i + 1) * 5 * MIN, gap, flag });
  const windows = [w(0, true), w(1, true), w(2, false), w(3, true), w(4, true), w(5, true), w(6, true, true), w(7, true)];
  assert.deepEqual(flagRuns(windows, (x) => x.flag, 3).map((r) => r.length), [3]);
  assert.deepEqual(flagRuns(windows, (x) => x.flag, 2).map((r) => r.length), [2, 3]);
});

test('classification follows the decision rules (A5)', () => {
  assert.equal(classify({ voltage: 'low' }), 'voltageFault');
  assert.equal(classify({ overCurrent: true }), 'abnormalSpike');
  assert.equal(classify({ anomalous: true }), 'abnormalSpike');
  assert.equal(classify({ lowPf: true }), 'lowPowerFactor');
  assert.equal(classify({ aboveBaseline: true, closed: true }), 'afterHours');
  assert.equal(classify({ aboveBaseline: true, closed: false, excessRatio: 0.2 }), null);
  assert.equal(classify({ aboveBaseline: true, closed: false, excessRatio: 0.7 }), 'abnormalSpike');
});

test('quantification: loss kWh is (actual - expected) x duration, never negative, pesos at the tariff (A6)', () => {
  const win = (mean) => ({ start: 0, end: HOUR, gap: false, pMean: mean });
  const q = quantify([win(680), win(680)], () => 180, 12.8);
  assert.equal(q.lossKwh, 1);
  assert.equal(q.lossPhp, 12.8);
  assert.equal(quantify([win(100)], () => 180, 12.8).lossKwh, 0);
});

test('severity follows the table; drift types use pesos only (A7)', () => {
  assert.equal(severity({ type: 'afterHours', durationMin: 20 }), 'low');
  assert.equal(severity({ type: 'afterHours', durationMin: 30 }), 'medium');
  assert.equal(severity({ type: 'afterHours', durationMin: 120 }), 'high');
  assert.equal(severity({ type: 'afterHours', durationMin: 5, lossPhp: 20 }), 'medium');
  assert.equal(severity({ type: 'afterHours', durationMin: 5, lossPhp: 100 }), 'high');
  assert.equal(severity({ type: 'voltageFault', voltageDeviationPct: 15 }), 'high');
  assert.equal(severity({ type: 'voltageFault', voltageDeviationPct: 14, durationMin: 6 }), 'low');
  assert.equal(severity({ type: 'abnormalSpike', overCurrent: true }), 'high');
  assert.equal(severity({ type: 'baseLoadDrift', durationMin: 7200, lossPhp: 10 }), 'low');
  assert.equal(severity({ type: 'baseLoadDrift', durationMin: 7200, lossPhp: 60 }), 'medium');
});

test('a repeat flag finds the open alert to extend', () => {
  const alerts = [{ establishmentId: 'est-1', type: 'afterHours', startTs: 0, endTs: HOUR }];
  assert.ok(findMerge(alerts, 'est-1', 'afterHours', HOUR + 10 * MIN, HOUR + 30 * MIN));
  assert.equal(findMerge(alerts, 'est-1', 'afterHours', 3 * HOUR, 4 * HOUR), null);
  assert.equal(findMerge(alerts, 'est-2', 'afterHours', 0, HOUR), null);
  assert.equal(findMerge(alerts, 'est-1', 'voltageFault', 0, HOUR), null);
});

test('month-end projection and budget state (assumption 11)', () => {
  const p = projectMonthEnd({ mtdKwh: 110, mtdExpectedKwh: 100, remainingExpectedKwh: 200 });
  assert.equal(p.projectedKwh, 110 + 200 * 1.1);
  assert.equal(projectMonthEnd({ mtdKwh: 500, mtdExpectedKwh: 100, remainingExpectedKwh: 100 }).ratio, 1.25);
  assert.equal(projectMonthEnd({ mtdKwh: 10, mtdExpectedKwh: 100, remainingExpectedKwh: 100 }).ratio, 0.8);
  assert.equal(budgetState(4000, null), null);
  assert.deepEqual(budgetState(5500, 5000), { ratio: 1.1, over: true });
});

test('savings: first 14 days against the last 30, compared per day (assumption 10)', () => {
  assert.equal(savingsPeriods(SAT_8PM - 10 * DAY, SAT_8PM), null);
  const periods = savingsPeriods(SAT_8PM - 62 * DAY, SAT_8PM);
  assert.equal(periods.baseline[1] - periods.baseline[0], 14 * DAY);
  assert.equal(periods.current[1] - periods.current[0], 30 * DAY);
  const r = savingsFrom({ baselineKwh: 280, baselineDays: 14, currentKwh: 570, currentDays: 30, tariff: 12.8 });
  assert.equal(Math.round(r.savedKwh), 30);
  assert.equal(r.savedPhp, Math.round(r.savedKwh * 12.8 * 100) / 100);
});

test('email: high severity only, held in quiet hours, at most 4 an hour, per-type switches (D9)', () => {
  const settings = defaultNotificationSettings();
  const base = { now: SAT_8PM, settings, kind: 'alert', type: 'afterHours', severity: 'high' };
  assert.equal(emailDecision(base).state, 'sent');
  assert.equal(emailDecision({ ...base, severity: 'medium' }).state, 'none');
  assert.equal(emailDecision({ ...base, now: SAT_8PM + 2 * HOUR }).state, 'held');
  assert.equal(emailDecision({ ...base, sentLog: [SAT_8PM - 1, SAT_8PM - 2, SAT_8PM - 3, SAT_8PM - 4] }).state, 'limited');
  assert.equal(emailDecision({ ...base, settings: { ...settings, types: { ...settings.types, afterHours: false } } }).state, 'none');
  assert.equal(emailDecision({ ...base, settings: { ...settings, emailOn: false } }).state, 'none');
  assert.equal(emailDecision({ now: SAT_8PM, settings, kind: 'summary' }).state, 'sent');
});

test('alert text renders from stored numbers in both languages', () => {
  const t = (key, p = {}) => `${key}|${JSON.stringify(p)}`;
  const alert = { type: 'voltageFault', params: { direction: 'low', v: 196.2, time: SAT_8PM, low: 207, high: 253 } };
  const text = alertText(t, alert, 'fil');
  assert.ok(text.explanation.startsWith('alerts:explain.voltageDropped'));
  assert.ok(text.action.startsWith('alerts:action.voltageFault'));
  assert.equal(peso(1234.5).includes('₱'), true);
});

test('permissions: ownership, scenario target, gear sections', () => {
  const owner = { userId: 'u-owner-1', role: 'owner' };
  const admin = { userId: 'u-admin-1', role: 'admin' };
  const est = { id: 'est-1', ownerId: 'u-owner-1' };
  assert.equal(canReadEstablishment(owner, est), true);
  assert.equal(canReadEstablishment({ userId: 'u-owner-2', role: 'owner' }, est), false);
  assert.equal(canReadEstablishment(admin, est), true);
  assert.equal(canReadEstablishment(null, est), false);
  const list = [est, { id: 'est-2', ownerId: 'u-owner-2' }];
  assert.equal(scenarioTarget({ session: owner, requestedId: 'est-2', establishments: list }), 'est-1');
  assert.equal(scenarioTarget({ session: admin, requestedId: 'est-2', establishments: list }), 'est-2');
  assert.equal(scenarioTarget({ session: null, focusId: 'est-1', establishments: list, role: 'owner' }), 'est-1');
  assert.deepEqual(gearSections({ screen: 'splash' }), ['splash', 'reset']);
  assert.ok(gearSections({ screen: 'admin', role: 'admin' }).includes('retrain'));
  assert.ok(!gearSections({ screen: 'owner', role: 'owner' }).includes('retrain'));
});

test('the unit link refuses an adapter that lacks a method', () => {
  assert.throws(() => setUnitLink({ pair() {} }), /missing/);
  const ok = Object.fromEntries(['pair', 'status', 'start', 'stop', 'batches', 'acknowledge'].map((k) => [k, () => null]));
  setUnitLink(ok);
  assert.equal(getUnitLink(), ok);
});
