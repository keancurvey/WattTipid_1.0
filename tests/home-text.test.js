import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THRESHOLDS as T } from '../src/config/thresholds.js';

const root = new URL('../src/', import.meta.url);
const read = (lng, ns) => JSON.parse(readFileSync(new URL(`i18n/locales/${lng}/${ns}.json`, root), 'utf8'));
const pick = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const has = (lng, ns, key) => typeof pick(read(lng, ns), key) === 'string';

// Every literal t('...') and tp('...') in the Prompt 4 screens points at a string in both languages.
const FILES = [
  ['features/setup/Setup.jsx', 'setup'], ['features/setup/Pairing.jsx', 'setup'], ['features/home/Home.jsx', 'home'],
  ['components/charts/LoadChart.jsx', 'home'], ['components/layout/OfflineBanner.jsx', 'common'],
];
test('Prompt 4 screens: every literal translation key exists in English and Filipino', () => {
  let checked = 0;
  for (const [file, base] of FILES) {
    const text = readFileSync(new URL(file, root), 'utf8');
    for (const m of text.matchAll(/\bt\('([\w:.]+)'(?:,\s*\{[^}]*?ns:\s*'(\w+)')?/g)) {
      const [ns, key] = m[1].includes(':') ? m[1].split(':') : [m[2] ?? base, m[1]];
      for (const lng of ['en', 'fil']) assert.ok(has(lng, ns, key), `${file}: ${lng} ${ns}:${key}`);
      checked += 1;
    }
    for (const m of text.matchAll(/\btp\('([\w.]+)'/g)) {
      for (const lng of ['en', 'fil']) assert.ok(has(lng, 'presenter', m[1]), `${file}: ${lng} presenter:${m[1]}`);
      checked += 1;
    }
  }
  assert.ok(checked > 60, `only ${checked} keys found`);
});

test('keys built from data exist in both languages: business types, chart ranges, status, unit flags, ago units, dynamic errors', () => {
  for (const lng of ['en', 'fil']) {
    for (const k of T.setup.businessTypes) assert.ok(has(lng, 'setup', `types.${k}`), `${lng} types.${k}`);
    for (const m of T.home.chartMinutes) assert.ok(has(lng, 'home', `chart.ranges.${m}`), `${lng} chart.ranges.${m}`);
    for (const k of ['good', 'weak', 'lost']) assert.ok(has(lng, 'common', `flags.wifi.${k}`));
    for (const k of ['ok', 'missing', 'full']) assert.ok(has(lng, 'common', `flags.sd.${k}`));
    for (const k of ['seconds', 'minutes', 'hours', 'days']) assert.ok(has(lng, 'common', `ago.${k}`));
    for (const k of ['notRecognised', 'offline', 'generic', 'required']) assert.ok(has(lng, 'setup', `pairing.errors.${k}`));
  }
});

test('the estimate line of CLAUDE.md Section 5.8 is exact in English', () => {
  assert.equal(read('en', 'common').bill.estimate, 'Estimated from your readings and your rate. This is not your utility bill.');
});
