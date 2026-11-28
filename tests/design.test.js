import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const repo = new URL('../', import.meta.url).pathname;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

test('no hard-coded colours outside src/styles/tokens.css (CLAUDE.md Section 6)', () => {
  const files = walk(join(repo, 'src')).filter((f) => /\.(css|jsx|js)$/.test(f) && !f.endsWith('tokens.css'));
  assert.ok(files.length > 20);
  const hex = /#[0-9a-fA-F]{3,8}\b/;
  const fn = /\b(rgb|rgba|hsl|hsla)\(/;
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!hex.test(text), `hex colour in ${file}`);
    assert.ok(!fn.test(text), `rgb/hsl colour in ${file}`);
  }
});

test('no image or font requests leave the app (CLAUDE.md Section 6, rule 6)', () => {
  const files = walk(join(repo, 'src')).filter((f) => /\.(css|jsx|js)$/.test(f));
  for (const file of files) {
    assert.ok(!/https?:\/\//.test(readFileSync(file, 'utf8')), `absolute URL in ${file}`);
  }
});

// The six supplied logo files are used unchanged (never recoloured, cropped or regenerated).
const LOGOS = {
  'logo.png': '22a70e0d78b6e337faed425834b6a4d27311e9e4a9298cbf0846bb6c0d6096a7',
  'favicon.png': '300a5c27f401bdded5ed1f5612e95c59d7105dd6d2a6ce95de91bc6a811191f6',
  'apple-touch-icon.png': '5de403375cb2cb9d3c8963539b14c860aca13c96ce0d673a59156281dcfa161b',
  'pwa-192x192.png': '346bedbe3c647d5d8cf69f4f119de241453d92d61b2b16e08d77b0d4f9b640c1',
  'pwa-512x512.png': 'ffea43fc7a23181d7537a158adaba41fe25bdfcb55f4afb295b1e9ea48bb3e8b',
  'pwa-maskable-512x512.png': '238c8f1095c9203c2cf6b2caa6128917044af15b770e503f44d5de3b12456ebb',
};

for (const [name, sha] of Object.entries(LOGOS)) {
  test(`public/${name} is the supplied file`, () => {
    const bytes = readFileSync(join(repo, 'public', name));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha);
  });
}

test('PWA and page settings match PLAN.md (Prompt 1)', () => {
  const config = readFileSync(join(repo, 'vite.config.js'), 'utf8');
  assert.match(config, /base = '\/WattTipid_1\.0\/'/);
  assert.match(config, /theme_color: '#0A52A3'/);
  assert.match(config, /background_color: '#FFFFFF'/);
  assert.match(config, /display: 'standalone'/);
  assert.match(config, /purpose: 'maskable'/);
  const html = readFileSync(join(repo, 'index.html'), 'utf8');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /name="theme-color" content="#0A52A3"/);
});

test('only approved dependencies are installed', () => {
  const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
  const approved = ['react', 'react-dom', 'react-router-dom', 'i18next', 'react-i18next', 'vite-plugin-pwa', 'recharts', 'lucide-react', '@fontsource/open-sans', '@fontsource/roboto'];
  for (const name of Object.keys(pkg.dependencies)) assert.ok(approved.includes(name), `${name} is not approved`);
  // vite is the build tool named in the stack; vite-plugin-pwa is approved.
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), ['vite', 'vite-plugin-pwa']);
});
