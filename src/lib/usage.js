// Pure logic behind the Usage tab (D5 history and trends, D6 bill, D11 reports). Periods are Manila calendar days, stored as
// UTC milliseconds [from, to) where `from` is the start of the first day and `to` the start of the day after the last one.
import { THRESHOLDS as T } from '../config/thresholds.js';
import { costOf } from './billing.js';
import { DAY, HOUR, MANILA_OFFSET, dateKey, dayStart, hourOfDay, manilaParts, monthStart, nextMonthStart } from './time.js';

const sum = (list) => list.reduce((s, x) => s + x, 0);

// ---------- dates and ranges ----------
// 'YYYY-MM-DD' (what a date field holds) and the start of that Manila day.
export const startOfDateKey = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d) - MANILA_OFFSET;
};
export const isDateKey = (text) => typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text) && dateKey(startOfDateKey(text)) === text;

// Day, Week and Month end today. A period never starts before the first day of data.
export function presetRange(preset, dataNow, dataStart) {
  const days = { day: 1, week: 7, month: 30 }[preset];
  if (!days) throw new Error(`unknown preset ${preset}`);
  const today = dayStart(dataNow);
  return { from: Math.max(today - (days - 1) * DAY, dayStart(dataStart)), to: today + DAY };
}
export const rangeKeys = (range) => ({ fromKey: dateKey(range.from), toKey: dateKey(range.to - DAY) });
export const rangeDays = (range) => Math.round((range.to - range.from) / DAY);
// One day shows hours; longer periods show days.
export const resolutionFor = (range) => (range.to - range.from <= DAY ? 'hour' : 'day');
// The period of the same length right before this one.
export const previousRange = (range) => ({ from: range.from - (range.to - range.from), to: range.from });

// Checks a chosen period (two date fields). Returns { ok, range, errors } with errors keyed by field: from or to.
// Codes: required, invalid, future, beforeData, order, tooLong.
export function checkRange({ fromKey, toKey }, { dataStart, dataNow, maxDays = T.usage.trendsMaxDays }) {
  const errors = {};
  const today = dateKey(dataNow);
  const first = dateKey(dataStart);
  for (const [field, key] of [['from', fromKey], ['to', toKey]]) {
    if (!key) errors[field] = 'required';
    else if (!isDateKey(key)) errors[field] = 'invalid';
    else if (key > today) errors[field] = 'future';
  }
  if (!errors.from && fromKey < first) errors.from = 'beforeData';
  if (!errors.from && !errors.to && toKey < fromKey) errors.to = 'order';
  if (!errors.from && !errors.to && (startOfDateKey(toKey) - startOfDateKey(fromKey)) / DAY + 1 > maxDays) errors.to = 'tooLong';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, errors, range: { from: startOfDateKey(fromKey), to: startOfDateKey(toKey) + DAY } };
}

// ---------- trends (D5) ----------
// rows are `readings` rows at the period's resolution (hour for one day, day otherwise); prev the same for the previous period.
// A bucket has one of four states: ok, partial (some readings missing), gap (none received) or none (no data to speak of yet:
// before the first reading, or still in the future).
export function trendModel({ range, cur, prev, dataNow }) {
  const resolution = resolutionFor(range);
  const step = resolution === 'hour' ? HOUR : DAY;
  const prevFrom = range.from - (range.to - range.from);
  const curBy = new Map(cur.map((r) => [r.ts, r]));
  const prevBy = new Map(prev.map((r) => [r.ts, r]));
  const points = [];
  for (let ts = range.from, i = 0; ts < range.to; ts += step, i += 1) {
    const c = curBy.get(ts);
    const prevTs = prevFrom + i * step;
    const p = prevBy.get(prevTs);
    points.push({
      ts, prevTs,
      state: !c ? 'none' : c.missing ? 'gap' : c.coverage < T.usage.partialCoverage ? 'partial' : 'ok',
      coverage: c ? c.coverage : null,
      kwh: c && !c.missing ? c.kwh : null,
      peak: c && !c.missing ? Math.round(c.p_max) : null,
      prevKwh: p && !p.missing ? p.kwh : null,
      prevPeak: p && !p.missing ? Math.round(p.p_max) : null,
      complete: ts + step <= dataNow,
    });
  }
  const received = points.filter((p) => p.kwh != null);
  const kwh = sum(received.map((p) => p.kwh));
  const high = received.reduce((best, p) => (!best || p.kwh > best.kwh ? p : best), null);
  const dayCount = new Set(received.map((p) => dayStart(p.ts))).size;
  // Like with like: only buckets that are finished and have a reading in both periods (a gap never pulls the comparison).
  const pairs = points.filter((p) => p.complete && p.kwh != null && p.prevKwh != null);
  let compare = null;
  if (pairs.length) {
    const c = sum(pairs.map((p) => p.kwh));
    const b = sum(pairs.map((p) => p.prevKwh));
    compare = { curKwh: c, prevKwh: b, diffKwh: c - b, pct: b > 0 ? (c - b) / b : null, leftOutLatest: received.some((p) => !p.complete) };
  }
  return {
    resolution, points, kwh, compare,
    averagePerDay: dayCount > 1 ? kwh / dayCount : null,
    highest: high ? { ts: high.ts, kwh: high.kwh } : null,
    hasGap: points.some((p) => p.state === 'gap' || p.state === 'partial'),
    hasGapState: points.some((p) => p.state === 'gap'),
    hasPartial: points.some((p) => p.state === 'partial'),
    hasPrev: points.some((p) => p.prevKwh != null),
    hasData: received.length > 0,
  };
}

// The highest power of the period and the hour it happened in, from hourly rows.
export function peakOf(hourRows) {
  let best = null;
  for (const r of hourRows) if (!r.missing && (!best || r.p_max > best.w)) best = { w: Math.round(r.p_max), ts: r.ts };
  return best;
}

// The hourly load profile (D5): average power for each hour of the day over the period (Manila hours).
export function hourlyProfile(hourRows) {
  const total = Array(24).fill(0);
  const count = Array(24).fill(0);
  for (const r of hourRows) {
    if (r.missing) continue;
    const h = hourOfDay(r.ts);
    total[h] += r.p_mean;
    count[h] += 1;
  }
  return Array.from({ length: 24 }, (_, hour) => ({ hour, avgW: count[hour] ? Math.round(total[hour] / count[hour]) : null }));
}
export const busiestHour = (profile) => profile.reduce((best, p) => (p.avgW != null && (!best || p.avgW > best.avgW) ? p : best), null);

// The hours of the day the shop is open on any day (from the first opening to the last closing), for marking the profile.
export function openSpan(hours) {
  const spans = Object.values(hours ?? {}).filter(Boolean);
  if (!spans.length) return null;
  return { from: Math.floor(Math.min(...spans.map((s) => s.open)) / 60), to: Math.ceil(Math.max(...spans.map((s) => s.close)) / 60) };
}

// ---------- months (D11) ----------
export const monthKey = (ts) => {
  const { year, month } = manilaParts(ts);
  return `${year}-${String(month + 1).padStart(2, '0')}`;
};
export const monthOfKey = (key) => {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key ?? '');
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) - MANILA_OFFSET : null;
};
// Months with readings, newest first: from the month of the first reading to the current month.
export function listMonths(dataStart, dataNow) {
  const keys = [];
  for (let t = monthStart(dataStart); t <= dataNow; t = nextMonthStart(t)) keys.unshift(monthKey(t));
  return keys;
}
// Last month when it has readings, otherwise the current one.
export function defaultMonth(keys, dataNow) {
  const last = monthKey(monthStart(dataNow) - DAY);
  return keys.includes(last) ? last : keys[0];
}

// What the printable monthly summary shows. rows are daily `readings` rows for the month; prevRows those of the month before.
// All pesos are estimates at the establishment's rate.
export function monthReport({ monthStartTs, dataNow, dataStart, tariff, budget, rows, prevRows = [], alerts = [] }) {
  const end = nextMonthStart(monthStartTs);
  const from = Math.max(monthStartTs, dayStart(dataStart));
  const to = Math.min(end, dataNow);
  const got = rows.filter((r) => !r.missing);
  const kwh = sum(got.map((r) => r.kwh));
  const php = costOf(kwh, tariff);
  const highDay = got.reduce((best, r) => (!best || r.kwh > best.kwh ? r : best), null);
  const peakDay = got.reduce((best, r) => (!best || r.p_max > best.p_max ? r : best), null);
  const inProgress = end > dataNow;
  const prevStart = monthStart(monthStartTs - DAY);
  const prevGot = prevRows.filter((r) => !r.missing);
  // A month-on-month comparison needs a finished month and a previous month that was there from its first day.
  const canCompare = !inProgress && prevGot.length > 0 && dayStart(dataStart) <= prevStart;
  const prevKwh = sum(prevGot.map((r) => r.kwh));
  const inMonth = alerts.filter((a) => a.startTs >= from && a.startTs < to).sort((a, b) => a.startTs - b.startTs);
  const max = T.usage.report.maxAlertRows;
  return {
    from, to, inProgress, kwh, php, tariff,
    days: got.length,
    averagePerDay: got.length ? kwh / got.length : null,
    highestDay: highDay ? { ts: highDay.ts, kwh: highDay.kwh } : null,
    peak: peakDay ? { ts: peakDay.ts, w: Math.round(peakDay.p_max) } : null,
    receivedPct: rows.length ? Math.round((sum(rows.map((r) => r.coverage ?? 0)) / rows.length) * 100) : 100,
    compare: canCompare ? { prevKwh, diffKwh: kwh - prevKwh, pct: prevKwh > 0 ? (kwh - prevKwh) / prevKwh : null } : null,
    budget: budget > 0 ? { budget, ratio: php / budget, over: php > budget } : null,
    losses: {
      count: inMonth.length,
      kwh: sum(inMonth.map((a) => a.lossKwh)),
      php: sum(inMonth.map((a) => a.lossPhp)),
      rows: inMonth.slice(0, max),
      more: Math.max(0, inMonth.length - max),
    },
  };
}
