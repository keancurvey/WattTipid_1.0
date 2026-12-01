// Display formatting through Intl, never by hand (CLAUDE.md Section 6, Locale). Times are shown in Asia/Manila.
const TZ = 'Asia/Manila';
const localeFor = (lng) => (lng === 'fil' ? 'fil-PH' : 'en-PH');

export const peso = (n, lng = 'en') => new Intl.NumberFormat(localeFor(lng), { style: 'currency', currency: 'PHP' }).format(n);
export const kwh = (n, digits = 1, lng = 'en') => new Intl.NumberFormat(localeFor(lng), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
export const watts = (n, lng = 'en') => new Intl.NumberFormat(localeFor(lng), { maximumFractionDigits: 0 }).format(n);

export const timeOfDay = (ts, lng = 'en') =>
  new Intl.DateTimeFormat(localeFor(lng), { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).format(ts);
export const dateTime = (ts, lng = 'en') =>
  new Intl.DateTimeFormat(localeFor(lng), { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(ts);
export const dateOnly = (ts, lng = 'en') =>
  new Intl.DateTimeFormat(localeFor(lng), { timeZone: TZ, year: 'numeric', month: 'short', day: 'numeric' }).format(ts);

// "5 min ago" style text.
export function relative(ts, now, lng = 'en') {
  const rtf = new Intl.RelativeTimeFormat(localeFor(lng), { numeric: 'auto' });
  const diff = Math.round((ts - now) / 1000);
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(diff, 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

// Labels for chart axes and report lines (Usage).
const loc = (lng) => (lng === 'fil' ? 'fil-PH' : 'en-PH');
export const hourLabel = (ts, lng = 'en') => new Intl.DateTimeFormat(loc(lng), { timeZone: TZ, hour: 'numeric', hour12: true }).format(ts);
// An hour of the day (0 to 23) as a label, for the hourly profile.
export const hourOfDayLabel = (h, lng = 'en') => new Intl.DateTimeFormat(loc(lng), { timeZone: 'UTC', hour: 'numeric', hour12: true }).format(Date.UTC(2000, 0, 1, h));
export const dayLabel = (ts, lng = 'en') => new Intl.DateTimeFormat(loc(lng), { timeZone: TZ, month: 'short', day: 'numeric' }).format(ts);
export const weekdayDay = (ts, lng = 'en') => new Intl.DateTimeFormat(loc(lng), { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' }).format(ts);
export const monthYear = (ts, lng = 'en') => new Intl.DateTimeFormat(loc(lng), { timeZone: TZ, month: 'long', year: 'numeric' }).format(ts);
export const percent = (ratio, lng = 'en') => new Intl.NumberFormat(loc(lng), { style: 'percent', maximumFractionDigits: 0 }).format(ratio);
