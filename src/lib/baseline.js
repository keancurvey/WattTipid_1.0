// A2 baseline learning: expected power per hour of week and day type (an operating day or a closed day),
// from the median and the median absolute deviation of past weeks. Special days are left out.
import { DAY, HOUR, dateKey, hourOfWeek, minuteOfDay, weekday } from './time.js';
import { THRESHOLDS } from '../config/thresholds.js';

export function median(values) {
  if (!values.length) return 0;
  const a = [...values].sort((x, y) => x - y);
  const mid = a.length >> 1;
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}
export function mad(values, med = median(values)) {
  return median(values.map((v) => Math.abs(v - med)));
}
export function quantile(values, q) {
  if (!values.length) return 0;
  const a = [...values].sort((x, y) => x - y);
  const pos = (a.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

export function specialKind(t, specialDays) {
  const key = dateKey(t);
  return specialDays.find((s) => s.date === key)?.kind ?? null;
}
// Open hours per weekday: { 0..6: { open, close } | null } in minutes after midnight.
export function isOperatingDay(t, hours, specialDays = []) {
  if (specialKind(t, specialDays) === 'closed') return false;
  return Boolean(hours[weekday(t)]);
}
export function isOpenAt(t, hours, specialDays = []) {
  if (!isOperatingDay(t, hours, specialDays)) return false;
  const span = hours[weekday(t)];
  const md = minuteOfDay(t);
  return md >= span.open && md < span.close;
}
const slotKey = (t, hours, specialDays) => `${hourOfWeek(t)}:${isOperatingDay(t, hours, specialDays) ? 'o' : 'c'}`;

/**
 * samples: [{ t, p, pk? }] window-level power values from the past (any spacing); pk is the highest minute in the window.
 * Returns the baseline table.
 * slots[key] = [expected W (median), spread W (scaled MAD, with a floor), usual peak W (95th percentile), sample count]
 */
export function buildBaseline(samples, { hours, specialDays = [], now, modelVersion }) {
  const groups = new Map();
  const peaks = new Map();
  for (const s of samples) {
    if (specialKind(s.t, specialDays)) continue;
    const key = slotKey(s.t, hours, specialDays);
    if (!groups.has(key)) {
      groups.set(key, []);
      peaks.set(key, []);
    }
    groups.get(key).push(s.p);
    peaks.get(key).push(s.pk ?? s.p);
  }
  const slots = {};
  const openPeaks = samples.filter((s) => !specialKind(s.t, specialDays) && isOpenAt(s.t, hours, specialDays)).map((s) => s.pk ?? s.p);
  const { madScale, spreadFloorW } = THRESHOLDS.baseline;
  for (const [key, values] of groups) {
    const med = median(values);
    const spread = Math.max(spreadFloorW, madScale * mad(values, med));
    slots[key] = [round1(med), round1(spread), round1(quantile(peaks.get(key), 0.95)), values.length];
  }
  // openPeak: the highest usual peak of the whole shop while open, since a motor start or a surge can come at any open hour.
  return { slots, openPeak: round1(quantile(openPeaks, 0.995)), updatedAt: now, modelVersion };
}
const round1 = (x) => Math.round(x * 10) / 10;

function closedSlot(baseline, how) {
  for (let d = 0; d < 7; d++) {
    const hit = baseline.slots[`${d * 24 + (how % 24)}:c`];
    if (hit) return hit;
  }
  return null;
}

// Expected power, spread and usual peak for the hour of week and day type of t. Falls back to the other day type.
export function expectedAt(baseline, t, hours, specialDays = []) {
  if (!baseline) return null;
  // A day the owner marked as special has no usual pattern to compare with: no expected band and no baseline flags that day.
  if (specialKind(t, specialDays) === 'special') return null;
  const how = hourOfWeek(t);
  const type = isOperatingDay(t, hours, specialDays) ? 'o' : 'c';
  // A day the owner marked as closed has no closed samples for that weekday yet: use the closed pattern of the same hour on any weekday.
  const hit = baseline.slots[`${how}:${type}`] ?? (type === 'c' ? closedSlot(baseline, how) : null) ?? baseline.slots[`${how}:${type === 'o' ? 'c' : 'o'}`];
  if (!hit) return null;
  const open = isOpenAt(t, hours, specialDays);
  return { e: hit[0], s: hit[1], pk: open ? Math.max(hit[2], baseline.openPeak ?? 0) : hit[2] };
}

// Expected kWh between two times (used by the month-end projection), by hour of week.
export function expectedKwhBetween(baseline, t0, t1, hours, specialDays = []) {
  let kwh = 0;
  let t = t0;
  while (t < t1) {
    const next = Math.min(t1, Math.floor(t / HOUR) * HOUR + HOUR);
    const exp = expectedAt(baseline, t, hours, specialDays);
    if (exp) kwh += (exp.e * (next - t)) / HOUR / 1000;
    t = next;
  }
  return kwh;
}

// Learning status (A2, spec Section 11): under 7 days only the rule checks run; 14 days are recommended.
export function daysCollected(dataStart, now) {
  return Math.max(0, Math.floor((now - dataStart) / DAY));
}
export function learningStatus(dataStart, now) {
  const days = daysCollected(dataStart, now);
  const { minDays, recommendedDays } = THRESHOLDS.warmup;
  return { learning: days < minDays, daysCollected: days, minDays, recommendedDays };
}
