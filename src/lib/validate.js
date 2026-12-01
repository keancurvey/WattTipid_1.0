// Field checks for the sign-in, sign-up and password screens (PLAN.md Section 5.11, password rules). Pure: they return codes,
// and the screens map codes to translated messages in the `auth` namespace.
import { THRESHOLDS as T } from '../config/thresholds.js';
import { clockText, parseClock } from './time.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeEmail = (value) => String(value ?? '').trim().toLowerCase();
export const isEmail = (value) => EMAIL.test(normalizeEmail(value));

// Philippine mobile numbers: 09XX XXX XXXX, or the same with +63 or 63 in front. Stored as 09XX XXX XXXX.
export function normalizePhone(value) {
  let digits = String(value ?? '').replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('63') && digits.length === 12) digits = `0${digits.slice(2)}`;
  if (!/^09\d{9}$/.test(digits)) return null;
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
}

// The four password rules. `rulesOf` is also used for the live checklist on the sign-up screen.
export function passwordRules(password) {
  const p = String(password ?? '');
  return {
    length: p.length >= T.password.minLength,
    upper: /[A-Z]/.test(p),
    lower: /[a-z]/.test(p),
    number: /\d/.test(p),
  };
}
export const isStrongPassword = (password) => Object.values(passwordRules(password)).every(Boolean);

export const isCode = (value) => new RegExp(`^\\d{${T.password.codeDigits}}$`).test(String(value ?? '').trim());

// Each validator returns { field: code } for what is wrong; an empty object means valid.
export function validateSignIn({ email, password }) {
  const errors = {};
  if (!String(email ?? '').trim()) errors.email = 'required';
  else if (!isEmail(email)) errors.email = 'format';
  if (!String(password ?? '')) errors.password = 'required';
  return errors;
}

export function validateSignUp({ name, email, phone, password, language }) {
  const errors = {};
  if (String(name ?? '').trim().length < 2) errors.name = 'required';
  if (!String(email ?? '').trim()) errors.email = 'required';
  else if (!isEmail(email)) errors.email = 'format';
  if (!String(phone ?? '').trim()) errors.phone = 'required';
  else if (!normalizePhone(phone)) errors.phone = 'format';
  if (!String(password ?? '')) errors.password = 'required';
  else if (!isStrongPassword(password)) errors.password = 'weak';
  if (!['en', 'fil'].includes(language)) errors.language = 'required';
  return errors;
}

export function validateNewPassword(password) {
  if (!String(password ?? '')) return { password: 'required' };
  return isStrongPassword(password) ? {} : { password: 'weak' };
}

// ---------- establishment setup (spec D2) ----------
// The form holds hours as { 0..6: { on, open: 'HH:MM', close: 'HH:MM' } }; the store keeps { 0..6: { open, close } | null } in
// minutes after midnight (the shape the load model and the baseline read).
export const parseAmount = (value) => {
  const text = String(value ?? '').replace(/[\u20B1,\s]/g, '');
  return text === '' ? null : Number(text);
};
export function hoursFromForm(form) {
  return Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => {
    const day = form[d];
    return [d, day?.on ? { open: parseClock(day.open || '00:00'), close: parseClock(day.close || '00:00') } : null];
  }));
}
export function hoursToForm(hours) {
  return Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, hours[d]
    ? { on: true, open: clockText(hours[d].open), close: clockText(hours[d].close) }
    : { on: false, open: T.setup.defaultHours.open, close: T.setup.defaultHours.close }]));
}
export const defaultHoursForm = () => hoursToForm(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, T.setup.defaultHours.days.includes(d)
  ? { open: parseClock(T.setup.defaultHours.open), close: parseClock(T.setup.defaultHours.close) } : null])));

// Turns what the form holds into the values the store takes. A tariff or budget that is not a number becomes NaN, which the check rejects.
export function parseSetup(form) {
  return {
    name: String(form.name ?? '').trim(),
    barangay: String(form.barangay ?? '').trim(),
    purok: Number(form.purok),
    businessType: form.businessType,
    hours: hoursFromForm(form.hours),
    tariff: parseAmount(form.tariff),
    budget: parseAmount(form.budget),
  };
}

// Codes per field: required, range (a number outside its limits), noDays, order (closing time not after opening time, key hours<day>).
export function validateSetup({ name, barangay, purok, businessType, hours, tariff, budget }) {
  const errors = {};
  if (String(name ?? '').trim().length < 2) errors.name = 'required';
  if (!String(barangay ?? '').trim()) errors.barangay = 'required';
  if (!T.setup.puroks.includes(Number(purok))) errors.purok = 'required';
  if (!T.setup.businessTypes.includes(businessType)) errors.businessType = 'required';
  const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => hours?.[d]);
  if (!days.length) errors.hours = 'noDays';
  for (const d of days) if (!(hours[d].close > hours[d].open)) errors[`hours${d}`] = 'order';
  if (tariff == null) errors.tariff = 'required';
  else if (!Number.isFinite(tariff) || !(tariff > 0 && tariff <= T.setup.tariffMax)) errors.tariff = 'range';
  if (budget != null && (!Number.isFinite(budget) || !(budget > 0 && budget <= T.setup.budgetMax))) errors.budget = 'range';
  return errors;
}

// Device ID and key as the owner types them: spaces and case do not matter.
export const normalizeUnitText = (value) => String(value ?? '').trim().toUpperCase();
