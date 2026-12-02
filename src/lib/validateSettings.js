// Checks for the Settings screens (spec D13) and the admin label sheet (D12). Each returns { field: code }; an empty object is valid.
// Codes: required, range (a number outside its limits), format, order, past, future, taken.
import { THRESHOLDS as T } from '../config/thresholds.js';
import { dateKey, dayStart, parseClock, DAY } from './time.js';
import { parseAmount } from './validate.js';
import { LOSS_TYPES } from './classify.js';

const inRange = (n, [lo, hi]) => Number.isFinite(n) && n >= lo && n <= hi;

// limits: { loadLimitW, ratedAmps, pfLimit, voltageLow, voltageHigh }, numbers.
export function validateLimits(limits) {
  const errors = {};
  for (const [key, range] of Object.entries(T.settings.limits)) {
    if (!(key in limits)) continue;
    const n = limits[key];
    if (n == null || Number.isNaN(n)) errors[key] = 'required';
    else if (!inRange(n, range)) errors[key] = 'range';
  }
  return errors;
}

const isClock = (text) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(text ?? ''));
// notif: { emailOn, quiet: { from, to }, types }. Quiet hours may cross midnight; from and to must differ.
export function validateNotif(notif) {
  const errors = {};
  if (notif.quiet) {
    if (!isClock(notif.quiet.from)) errors.quietFrom = 'format';
    if (!isClock(notif.quiet.to)) errors.quietTo = 'format';
    if (!errors.quietFrom && !errors.quietTo && parseClock(notif.quiet.from) === parseClock(notif.quiet.to)) errors.quietTo = 'order';
  }
  return errors;
}

// A special day: a date as 'YYYY-MM-DD' (not too far back, not too far ahead), a kind, and a date not marked yet.
export function validateSpecialDay({ date, kind }, existing = [], now = Date.now()) {
  const errors = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ''))) errors.date = 'required';
  else {
    const [y, m, d] = date.split('-').map(Number);
    const ts = Date.UTC(y, m - 1, d) - 8 * 3600000;
    if (dateKey(ts) !== date) errors.date = 'format';
    else if (ts < dayStart(now) - T.settings.specialPastDays * DAY) errors.date = 'past';
    else if (ts > dayStart(now) + T.settings.specialFutureDays * DAY) errors.date = 'future';
    else if (existing.some((s) => s.date === date)) errors.date = 'taken';
  }
  if (!T.settings.specialKinds.includes(kind)) errors.kind = 'required';
  return errors;
}

// The tariff and the budget as the owner types them (the same bounds as setup).
export function validateMoney(values) {
  const { tariff, budget } = values;
  const errors = {};
  if ('tariff' in values) {
    if (tariff == null || Number.isNaN(tariff)) errors.tariff = 'required';
    else if (!(tariff > 0 && tariff <= T.setup.tariffMax)) errors.tariff = 'range';
  }
  if ('budget' in values && budget != null && !(Number.isFinite(budget) && budget > 0 && budget <= T.setup.budgetMax)) errors.budget = 'range';
  return errors;
}

// The admin's label of an alert (spec D12, PLAN.md assumption 16). A staged event may carry a known load in watts.
export function validateLabel({ label, lossType, knownLoadW, note }) {
  const errors = {};
  if (!T.admin.labelKinds.includes(label)) errors.label = 'required';
  if (!LOSS_TYPES.includes(lossType)) errors.lossType = 'required';
  if (knownLoadW != null) {
    if (label !== 'staged_event') errors.knownLoadW = 'onlyStaged';
    else if (!(Number.isFinite(knownLoadW) && knownLoadW > 0 && knownLoadW <= T.admin.knownLoadMaxW)) errors.knownLoadW = 'range';
  }
  if (note != null && String(note).length > T.settings.noteMaxChars) errors.note = 'long';
  return errors;
}

export { parseAmount };
