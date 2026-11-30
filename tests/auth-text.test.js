import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CONSENT_SECTIONS } from '../src/features/auth/consentDoc.js';
import { ALL_ERROR_KEYS, fieldErrorKey, formErrorKey } from '../src/features/auth/errorText.js';
import { GEAR_ACCOUNTS } from '../src/lib/permissions.js';

const root = new URL('../src/', import.meta.url);
const read = (lng, ns) => JSON.parse(readFileSync(new URL(`i18n/locales/${lng}/${ns}.json`, root), 'utf8'));
const pick = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const LANGS = ['en', 'fil'];
const has = (lng, ns, key) => typeof pick(read(lng, ns), key) === 'string';

function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([k, v]) => (v !== null && typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));
}

// Every literal t('...') and tp('...') in the sign-in screens and the temporary pages points at a string in both languages.
test('every translation key used by the sign-in, sign-up, forgot password and consent screens exists in both languages', () => {
  const files = [
    ...readdirSync(new URL('features/auth/', root)).filter((f) => f.endsWith('.jsx')).map((f) => `features/auth/${f}`),
    'features/temp/TempSetup.jsx', 'features/temp/TempSettings.jsx',
  ];
  let checked = 0;
  for (const file of files) {
    const text = readFileSync(new URL(file, root), 'utf8');
    const base = file.includes('temp/') ? 'common' : file.endsWith('Consent.jsx') ? 'consent' : 'auth';
    for (const m of text.matchAll(/\bt\('([\w:.]+)'(?:,\s*\{[^}]*?ns:\s*'(\w+)')?/g)) {
      const [ns, key] = m[1].includes(':') ? m[1].split(':') : [m[2] ?? base, m[1]];
      for (const lng of LANGS) assert.ok(has(lng, ns, key), `${file}: ${lng} ${ns}:${key}`);
      checked += 1;
    }
    for (const m of text.matchAll(/\btp\('([\w.]+)'/g)) {
      for (const lng of LANGS) assert.ok(has(lng, 'presenter', m[1]), `${file}: ${lng} presenter:${m[1]}`);
      checked += 1;
    }
  }
  assert.ok(checked > 40, `only ${checked} keys found`);
});

test('keys built at run time exist too: error messages, password rules, consent sections, gear account names', () => {
  for (const lng of LANGS) {
    for (const key of ALL_ERROR_KEYS) assert.ok(has(lng, 'auth', `errors.${key}`), `${lng} errors.${key}`);
    for (const rule of ['length', 'upper', 'lower', 'number']) assert.ok(has(lng, 'auth', `rules.${rule}`), `${lng} rules.${rule}`);
    for (const k of ['met', 'unmet', 'title']) assert.ok(has(lng, 'auth', `rules.${k}`));
    for (const { id, intro, parts } of CONSENT_SECTIONS) {
      assert.ok(has(lng, 'consent', `sections.${id}.title`), `${lng} ${id}.title`);
      if (intro) assert.ok(has(lng, 'consent', `sections.${id}.${intro}`), `${lng} ${id}.${intro}`);
      for (const p of parts) assert.ok(has(lng, 'consent', `sections.${id}.${p}`), `${lng} ${id}.${p}`);
    }
    for (const { key } of GEAR_ACCOUNTS) assert.ok(has(lng, 'presenter', `account.${key}`), `${lng} account.${key}`);
    for (const k of ['account', 'newOwner', 'email', 'code', 'newPassword', 'accept']) assert.ok(has(lng, 'presenter', `fill.${k}`), `${lng} fill.${k}`);
  }
  // the mapping from codes to keys only ever returns a key that exists
  for (const field of ['name', 'email', 'phone', 'password', 'code', 'language']) {
    for (const code of ['required', 'format', 'weak', 'taken']) assert.ok(ALL_ERROR_KEYS.includes(fieldErrorKey(field, code)), `${field} ${code}`);
  }
  for (const code of ['invalid_credentials', 'locked', 'invalid_code', 'anything']) assert.ok(ALL_ERROR_KEYS.includes(formErrorKey({ code })), code);
});

test('English and Filipino use the same {{placeholders}} in every string of auth, consent and presenter', () => {
  const names = (s) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');
  for (const ns of ['auth', 'consent', 'presenter', 'setup', 'settings', 'common']) {
    const fil = Object.fromEntries(flatten(read('fil', ns)));
    for (const [key, value] of flatten(read('en', ns))) assert.equal(names(fil[key]), names(value), `${ns}:${key}`);
  }
  const en = read('en', 'auth');
  assert.equal(names(en.forgot.codeIntro), 'digits,email,minutes');
  assert.equal(names(en.signin.retryIn), 'seconds');
});

test('the consent text covers what the spec asks for, in both languages (spec Section 9 Privacy)', () => {
  const sections = CONSENT_SECTIONS.map((s) => s.id);
  assert.deepEqual(sections, ['about', 'collect', 'use', 'who', 'keep', 'rights', 'notBill']);
  const en = read('en', 'consent');
  const fil = read('fil', 'consent');
  // collects electrical readings and contact details only; who sees it; retention period; delete on request; the law
  assert.match(en.sections.collect.readings, /voltage.*kWh/);
  assert.match(en.sections.collect.contact, /email/);
  assert.match(en.sections.who.team, /admins/);
  assert.match(en.sections.keep.raw, /30 days/);
  assert.match(en.sections.keep.summaries, /study period/);
  assert.match(en.sections.rights.delete, /delete your data/);
  assert.match(en.sections.rights.law, /10173/);
  assert.match(fil.sections.keep.raw, /30 araw/);
  assert.match(fil.sections.rights.law, /10173/);
  // the statement of CLAUDE.md Section 5.8: monitoring, not meter readings or official bills
  assert.match(en.sections.notBill.text, /monitoring/);
  assert.match(en.sections.notBill.text, /not utility meter readings/);
  assert.match(en.sections.notBill.text, /not official bills/);
  assert.match(fil.sections.notBill.text, /pagsubaybay/);
  assert.match(fil.sections.notBill.text, /meter reading ng utility/);
  assert.match(fil.sections.notBill.text, /opisyal na bill/);
});

test('the not-a-bill statement is in the consent text only, not repeated on the other signed-out screens', () => {
  for (const lng of LANGS) {
    for (const ns of ['auth', 'setup', 'settings']) {
      for (const [key, value] of flatten(read(lng, ns))) assert.ok(!/official bill|opisyal na bill/i.test(value), `${lng} ${ns}:${key}`);
    }
  }
});

test('the sign-in screen carries no hint about accounts or the seeded password (CLAUDE.md Section 5, rule 10)', () => {
  for (const lng of LANGS) {
    const a = read(lng, 'auth');
    for (const [key, value] of flatten({ signin: a.signin, fields: a.fields, errors: a.errors })) {
      assert.ok(!/watttipid\.ph|WattTipid2026|marites|leonora|gerardo|benigno|lilibeth/i.test(value), `${lng} ${key}`);
    }
  }
  const screens = ['SignIn', 'SignUp', 'ForgotPassword', 'Consent'].map((f) => readFileSync(new URL(`features/auth/${f}.jsx`, root), 'utf8'));
  for (const text of screens) {
    assert.ok(!/placeholder=/.test(text));
    assert.ok(!/WattTipid2026|@watttipid\.ph/.test(text), 'a screen contains a seeded account value');
  }
});
