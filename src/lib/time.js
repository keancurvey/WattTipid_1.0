// Time helpers. Everything is stored in UTC milliseconds; the Philippines has no daylight saving time,
// so Asia/Manila is a fixed UTC+8 offset for day and hour arithmetic. Display always goes through Intl (lib/format.js).
export const SEC = 1000;
export const MIN = 60 * SEC;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const MANILA_OFFSET = 8 * HOUR;

const mod = (a, n) => ((a % n) + n) % n;

export const floorTo = (t, unit) => Math.floor(t / unit) * unit;
export const ceilTo = (t, unit) => Math.ceil(t / unit) * unit;

// Start of the Manila calendar day that contains t.
export const dayStart = (t) => Math.floor((t + MANILA_OFFSET) / DAY) * DAY - MANILA_OFFSET;
// 0 = Sunday ... 6 = Saturday (1970-01-01 was a Thursday).
export const weekday = (t) => mod(Math.floor((t + MANILA_OFFSET) / DAY) + 4, 7);
export const minuteOfDay = (t) => Math.floor(mod(t + MANILA_OFFSET, DAY) / MIN);
export const hourOfDay = (t) => Math.floor(minuteOfDay(t) / 60);
export const hourOfWeek = (t) => weekday(t) * 24 + hourOfDay(t);

export function manilaParts(t) {
  const d = new Date(t + MANILA_OFFSET);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}
// 'YYYY-MM-DD' key of the Manila date (used for special days).
export function dateKey(t) {
  const { year, month, day } = manilaParts(t);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
export const monthStart = (t) => {
  const { year, month } = manilaParts(t);
  return Date.UTC(year, month, 1) - MANILA_OFFSET;
};
export const nextMonthStart = (t) => {
  const { year, month } = manilaParts(t);
  return Date.UTC(year, month + 1, 1) - MANILA_OFFSET;
};

// "HH:MM" to minutes after midnight, and back.
export const parseClock = (text) => {
  const [h, m] = text.split(':').map(Number);
  return h * 60 + m;
};
export const clockText = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// Quiet hours can cross midnight (10:00 PM to 6:00 AM).
export function inQuietHours(t, quiet) {
  if (!quiet || !quiet.from || !quiet.to) return false;
  const now = minuteOfDay(t);
  const from = parseClock(quiet.from);
  const to = parseClock(quiet.to);
  if (from === to) return false;
  return from < to ? now >= from && now < to : now >= from || now < to;
}
// The next time the quiet hours end, at or after t.
export function quietEnd(t, quiet) {
  const to = parseClock(quiet.to);
  const start = dayStart(t);
  let end = start + to * MIN;
  if (end <= t) end += DAY;
  return end;
}
