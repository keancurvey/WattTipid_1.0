import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeApp, NOW, DAY } from './helpers.js';
import { runInstant } from '../src/sim/scenarios.js';
import { THRESHOLDS as T } from '../src/config/thresholds.js';
import { alertsCsv, cell, exportFileName, readingsCsv, stamp, toCsv } from '../src/lib/csv.js';
import { noticeTarget } from '../src/lib/notices.js';
import { dayStart } from '../src/lib/time.js';
import {
  checkRange, defaultMonth, hourlyProfile, listMonths, monthKey, monthOfKey, monthReport, openSpan, peakOf, presetRange, previousRange, rangeKeys, resolutionFor, trendModel,
} from '../src/lib/usage.js';

const START = NOW - 62 * DAY;
const day = (i, extra = {}) => ({ ts: dayStart(NOW) - (6 - i) * DAY, missing: false, coverage: 1, kwh: 10, p_mean: 500, p_min: 100, p_max: 900, ...extra });

// ---------- periods ----------
test('presets end today and never start before the first day of data', () => {
  const r = presetRange('week', NOW, START);
  assert.equal(r.to - r.from, 7 * DAY);
  assert.equal(r.to, dayStart(NOW) + DAY);
  assert.equal(presetRange('day', NOW, START).to - presetRange('day', NOW, START).from, DAY);
  const young = presetRange('month', NOW, NOW - 2 * DAY);
  assert.equal(young.from, dayStart(NOW - 2 * DAY));
  assert.equal(resolutionFor(presetRange('day', NOW, START)), 'hour');
  assert.equal(resolutionFor(r), 'day');
  assert.deepEqual(previousRange(r), { from: r.from - 7 * DAY, to: r.from });
});

test('date range validation: required, invalid, future, before data, order and too long', () => {
  const ctx = { dataStart: START, dataNow: NOW };
  const ok = checkRange({ fromKey: '2026-11-01', toKey: '2026-11-10' }, ctx);
  assert.ok(ok.ok);
  assert.equal(ok.range.to - ok.range.from, 10 * DAY);
  assert.equal(checkRange({ fromKey: '', toKey: '2026-11-10' }, ctx).errors.from, 'required');
  assert.equal(checkRange({ fromKey: '2026-02-30', toKey: '2026-11-10' }, ctx).errors.from, 'invalid');
  assert.equal(checkRange({ fromKey: '2026-11-01', toKey: '2026-12-25' }, ctx).errors.to, 'future');
  assert.equal(checkRange({ fromKey: '2026-01-01', toKey: '2026-11-10' }, ctx).errors.from, 'beforeData');
  assert.equal(checkRange({ fromKey: '2026-11-10', toKey: '2026-11-01' }, ctx).errors.to, 'order');
  assert.equal(checkRange({ fromKey: '2026-09-30', toKey: '2026-11-28' }, { ...ctx, maxDays: 31 }).errors.to, 'tooLong');
  assert.deepEqual(rangeKeys(ok.range), { fromKey: '2026-11-01', toKey: '2026-11-10' });
});

// ---------- trends ----------
test('trend model: gaps and partial days are marked, never zero; comparison is like with like', () => {
  const range = { from: dayStart(NOW) - 6 * DAY, to: dayStart(NOW) + DAY };
  const cur = [day(0), day(1, { missing: true, coverage: 0, kwh: undefined }), day(2, { coverage: 0.8 }), day(3), day(4), day(5), day(6)];
  const prev = Array.from({ length: 7 }, (_, i) => ({ ...day(i), ts: range.from - 7 * DAY + i * DAY, kwh: 20 }));
  const m = trendModel({ range, cur, prev, dataNow: NOW });
  assert.equal(m.points[1].state, 'gap');
  assert.equal(m.points[1].kwh, null);
  assert.equal(m.points[2].state, 'partial');
  assert.ok(m.hasGap && m.hasGapState && m.hasPartial && m.hasPrev);
  assert.equal(m.kwh, 60);
  // today is unfinished and the gap day has no reading, so 5 pairs of 10 against 20 (a partial day still counts)
  assert.equal(m.compare.curKwh, 50);
  assert.equal(m.compare.prevKwh, 100);
  assert.equal(m.compare.pct, -0.5);
  assert.ok(m.compare.leftOutLatest);
  assert.equal(m.highest.kwh, 10);
});

test('trend model: a period before the first reading has no data and no comparison', () => {
  const range = { from: dayStart(NOW), to: dayStart(NOW) + DAY };
  const m = trendModel({ range, cur: [], prev: [], dataNow: NOW });
  assert.equal(m.hasData, false);
  assert.equal(m.compare, null);
  assert.equal(m.points.length, 24);
  assert.ok(m.points.every((p) => p.state === 'none'));
});

test('hourly profile averages by Manila hour of day; open span and peak', () => {
  const at = (h, p) => ({ ts: dayStart(NOW) + h * 3600000, missing: false, p_mean: p, p_max: p + 50 });
  const profile = hourlyProfile([at(9, 400), at(9, 600), at(10, 900), { ts: dayStart(NOW) + 11 * 3600000, missing: true }]);
  assert.equal(profile[9].avgW, 500);
  assert.equal(profile[10].avgW, 900);
  assert.equal(profile[11].avgW, null);
  assert.deepEqual(peakOf([at(9, 400), at(10, 900)]), { w: 950, ts: dayStart(NOW) + 10 * 3600000 });
  assert.deepEqual(openSpan({ 0: null, 1: { open: 360, close: 1140 }, 2: { open: 420, close: 1080 } }), { from: 6, to: 19 });
  assert.equal(openSpan({ 0: null }), null);
});

// ---------- months and the monthly summary ----------
test('months: keys, listing newest first, default is last month', () => {
  assert.equal(monthKey(Date.UTC(2026, 10, 30, 16, 0)), '2026-12'); // 1 Dec 00:00 in Manila
  assert.equal(monthOfKey('2026-11'), Date.UTC(2026, 9, 31, 16, 0));
  assert.equal(monthOfKey('2026-13'), null);
  const keys = listMonths(START, NOW);
  assert.deepEqual(keys, ['2026-11', '2026-10', '2026-09']);
  assert.equal(defaultMonth(keys, NOW), '2026-10');
  assert.equal(defaultMonth(listMonths(NOW - 2 * DAY, NOW), NOW), '2026-11');
});

test('monthly summary: totals at the rate, budget, losses and a comparison only for a finished month', () => {
  const start = monthOfKey('2026-10');
  const rows = [0, 1, 2].map((i) => ({ ts: start + i * DAY, missing: false, coverage: 1, kwh: 10 + i, p_max: 1000 + i * 100 }));
  const prevRows = [{ ts: start - DAY, missing: false, coverage: 1, kwh: 30, p_max: 500 }];
  const alerts = [
    { id: 'a1', startTs: start + 2 * DAY, lossKwh: 1.5, lossPhp: 19.2 },
    { id: 'a2', startTs: start - DAY, lossKwh: 9, lossPhp: 99 },
  ];
  const r = monthReport({ monthStartTs: start, dataNow: NOW, dataStart: START - 40 * DAY, tariff: 12.8, budget: 1000, rows, prevRows, alerts });
  assert.equal(r.kwh, 33);
  assert.equal(r.php, 422.4);
  assert.equal(r.highestDay.kwh, 12);
  assert.equal(r.peak.w, 1200);
  assert.equal(r.budget.over, false);
  assert.equal(r.losses.count, 1);
  assert.equal(r.compare.diffKwh, 3);
  assert.equal(r.inProgress, false);
  const now = monthReport({ monthStartTs: monthOfKey('2026-11'), dataNow: NOW, dataStart: START, tariff: 12.8, budget: null, rows: [], prevRows, alerts: [] });
  assert.equal(now.inProgress, true);
  assert.equal(now.compare, null);
  assert.equal(now.budget, null);
});

// ---------- CSV ----------
test('csv: escaping, byte order mark, CRLF and Manila times', () => {
  assert.equal(cell('a,b'), '"a,b"');
  assert.equal(cell('say "hi"'), '"say ""hi"""');
  assert.equal(cell(null), '');
  const text = toCsv([{ header: 'x', value: (r) => r.x }], [{ x: 'one,two' }]);
  assert.equal(text, '\uFEFFx\r\n"one,two"\r\n');
  assert.equal(stamp(Date.UTC(2026, 10, 30, 16, 0)), '2026-12-01 00:00');
  assert.equal(stamp(Date.UTC(2026, 10, 30, 15, 59)), '2026-11-30 23:59');
  assert.equal(stamp(Date.UTC(2026, 10, 28, 12, 8)), '2026-11-28 20:08');
  assert.equal(exportFileName('alerts', '2026-11-01', '2026-11-30'), 'watttipid-alerts-2026-11-01_2026-11-30.csv');
});

test('csv: readings columns, missing rows are blank, alerts columns', () => {
  const rows = [
    { ts: Date.UTC(2026, 10, 28, 12, 0), missing: false, coverage: 1, p_mean: 812.34, p_min: 812.34, p_max: 812.34, v_mean: 229.9, i_mean: 4.1234, pf_mean: 0.9, kwh: 0.013539 },
    { ts: Date.UTC(2026, 10, 28, 12, 1), missing: true, coverage: 0 },
  ];
  const lines = readingsCsv(rows).replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(lines[0], 'time_manila,p_mean_w,p_min_w,p_max_w,v_mean_v,i_mean_a,pf_mean,kwh,status');
  assert.equal(lines[1], '2026-11-28 20:00,812.3,812.3,812.3,229.9,4.123,0.90,0.0135,received');
  assert.equal(lines[2], '2026-11-28 20:01,,,,,,,,missing');
  const a = { id: 'al-1', type: 'afterHours', severity: 'medium', status: 'resolved', startTs: Date.UTC(2026, 10, 28, 12, 0), endTs: Date.UTC(2026, 10, 28, 13, 0), ongoing: false, expectedW: 180, actualW: 660, lossKwh: 0.48, lossPhp: 6.144, feedback: 'useful' };
  const out = alertsCsv([a], () => ({ type: 'After-hours load', explanation: 'About 480 W above normal, from 8:00 PM to 9:00 PM.' })).replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(out[0], 'alert_id,loss_type,severity,status,start_manila,end_manila,expected_power_w,actual_power_w,loss_kwh,loss_php_estimate,feedback,explanation');
  assert.equal(out[1], 'al-1,After-hours load,medium,resolved,2026-11-28 20:00,2026-11-28 21:00,180,660,0.480,6.14,useful,"About 480 W above normal, from 8:00 PM to 9:00 PM."');
});

// ---------- store: bill, export, scenarios ----------
test('bill: cost is the rate times the kWh, projection is present and the budget state follows it', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  const s = await store.actions.summary('est-1');
  assert.equal(s.month.php, Math.round(s.month.kwh * s.tariff * 100) / 100);
  assert.ok(s.month.projectedKwh > s.month.kwh);
  assert.equal(s.month.projectedPhp, Math.round(s.month.projectedKwh * s.tariff * 100) / 100);
  assert.ok(s.month.budget && s.month.budget.ratio > 0.8 && s.month.budget.ratio < 1);
  // Lilibeth has no budget: no bar.
  store.setSession('u-owner-7');
  assert.equal((await store.actions.summary('est-7')).month.budget, null);
});

test('export: hourly and 1-minute readings, a gap shows as missing, alerts in range, other establishments refused', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-5');
  const from = NOW - 6 * 3600000;
  const hourly = await store.actions.export({ kind: 'readings', estIds: ['est-5'], from, to: NOW, resolution: 'hour' });
  assert.ok(hourly.length >= 6 && hourly.length <= 7);
  assert.ok(hourly.some((r) => r.missing), 'the open gap is exported as missing');
  const minute = await store.actions.export({ kind: 'readings', estIds: ['est-5'], from, to: NOW });
  assert.ok(minute.length > 300);
  const alerts = await store.actions.export({ kind: 'alerts', estIds: ['est-5'], from: NOW - 60 * DAY, to: NOW });
  assert.ok(alerts.length >= 1 && alerts.every((a) => a.establishmentId === 'est-5'));
  await assert.rejects(store.actions.export({ kind: 'readings', estIds: ['est-1'], from, to: NOW }), (e) => e.code === 'forbidden');
});

test('Budget scenario passes the budget and the notification opens Bill; summary notification opens last month', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  assert.ok(runInstant(store, 'budget.projection', 'est-1').ok);
  const s = await store.actions.summary('est-1');
  assert.equal(s.month.budget.over, true);
  const notes = store.getState().notifications.filter((n) => n.userId === 'u-owner-1');
  const budget = notes.find((n) => n.kind === 'budget' && n.createdAt === NOW);
  assert.equal(noticeTarget(budget), '/owner/usage/bill');
  const summary = notes.find((n) => n.kind === 'summary');
  assert.equal(noticeTarget(summary), '/owner/usage/reports?month=2026-10');
});

// ---------- text ----------
const pick = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const read = (lng, ns) => JSON.parse(readFileSync(new URL(`../src/i18n/locales/${lng}/${ns}.json`, import.meta.url), 'utf8'));

test('Usage screens: every literal translation key exists in English and Filipino', () => {
  const files = ['features/usage/Usage.jsx', 'features/usage/Trends.jsx', 'features/usage/Bill.jsx', 'features/usage/Reports.jsx', 'features/usage/ReportSheet.jsx', 'components/charts/UsageCharts.jsx'];
  let checked = 0;
  for (const f of files) {
    const text = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    for (const m of text.matchAll(/\bt\(\s*'([\w:.]+)'/g)) {
      const [ns, key] = m[1].includes(':') ? m[1].split(':') : ['usage', m[1]];
      for (const lng of ['en', 'fil']) assert.equal(typeof pick(read(lng, ns), key), 'string', `${f}: ${lng} ${ns}:${key}`);
      checked += 1;
    }
  }
  assert.ok(checked > 60, `only ${checked} keys found`);
  for (const lng of ['en', 'fil']) {
    for (const k of ['required', 'invalid', 'future', 'beforeData', 'order', 'tooLong']) assert.equal(typeof pick(read(lng, 'usage'), `range.errors.${k}`), 'string');
    for (const k of ['readings1min', 'readingsHour', 'alerts']) assert.equal(typeof pick(read(lng, 'usage'), `export.kinds.${k}`), 'string');
    for (const k of ['day', 'week', 'month']) assert.equal(typeof pick(read(lng, 'usage'), `range.presets.${k}`), 'string');
    for (const k of ['trends', 'bill', 'reports']) assert.equal(typeof pick(read(lng, 'usage'), `views.${k}`), 'string');
    for (const k of ['noReadings', 'noAlerts']) assert.equal(typeof pick(read(lng, 'usage'), `export.${k}`), 'string');
  }
  assert.ok(T.usage.export.readings1min <= 31);
});

test('Budget scenario on the 1st of a month still moves this month (yesterday would be last month)', async () => {
  const { store } = await makeApp({ now: Date.UTC(2026, 11, 1, 5, 0, 0) }); // 1 Dec, 1:00 PM in Manila
  store.setSession('u-owner-1');
  assert.equal((await store.actions.summary('est-1')).month.budget.over, false);
  assert.ok(runInstant(store, 'budget.projection', 'est-1').ok);
  assert.equal((await store.actions.summary('est-1')).month.budget.over, true);
});
