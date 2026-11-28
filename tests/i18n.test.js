import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../src/i18n/locales/', import.meta.url);
const NAMESPACES = ['common', 'auth', 'consent', 'setup', 'home', 'usage', 'alerts', 'savings', 'settings', 'admin', 'presenter'];

const read = (lng, ns) => JSON.parse(readFileSync(new URL(`${lng}/${ns}.json`, root), 'utf8'));

function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([key, value]) =>
    value !== null && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]],
  );
}

test('English and Filipino have the same namespaces (PLAN.md Section 3)', () => {
  for (const lng of ['en', 'fil']) {
    assert.deepEqual(readdirSync(new URL(`${lng}/`, root)).sort(), NAMESPACES.map((n) => `${n}.json`).sort());
  }
});

for (const ns of NAMESPACES) {
  test(`i18n key parity and non-empty text: ${ns}`, () => {
    const en = flatten(read('en', ns));
    const fil = flatten(read('fil', ns));
    assert.deepEqual(en.map(([k]) => k).sort(), fil.map(([k]) => k).sort());
    for (const [key, value] of [...en, ...fil]) {
      assert.equal(typeof value, 'string', key);
      assert.ok(value.trim().length > 0, `${ns}:${key} is empty`);
    }
  });
}

test('common namespace is filled in both languages', () => {
  assert.ok(flatten(read('en', 'common')).length > 20);
});

// CLAUDE.md Section 5, rule 1: words that must never reach the UI.
const BANNED = /\b(demo|sample|simulated|fake|mock|dummy|placeholder|test data|lorem ipsum|coming soon|tbd)\b/i;

test('no banned showcase wording in any visible string', () => {
  for (const lng of ['en', 'fil']) {
    for (const ns of NAMESPACES) {
      for (const [key, value] of flatten(read(lng, ns))) {
        assert.ok(!BANNED.test(value), `${lng}/${ns}:${key} contains banned wording`);
      }
    }
  }
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(!BANNED.test(html), 'index.html contains banned wording');
});
