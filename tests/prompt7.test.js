import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, NOW, DAY, HOUR } from './helpers.js';
import { startScenario } from '../src/sim/scenarios.js';
import { hoursFromForm, hoursToForm } from '../src/lib/validate.js';
import { emailDecision } from '../src/lib/notify.js';
import { FREE_UNIT } from '../src/sim/unitRegistry.js';
import { THRESHOLDS as T } from '../src/config/thresholds.js';
import { validateLabel, validateLimits, validateNotif, validateSpecialDay } from '../src/lib/validateSettings.js';
import { labelCounts, nextModelRun, previousRun, stagedComparison } from '../src/lib/models.js';
import { datasetReadingsCsv, feedbackCsv, labelsCsv, modelRunsCsv } from '../src/lib/csv.js';

const codeOf = async (p) => { try { await p; return null; } catch (e) { return e; } };

// ---------- Part A: settings (owner) ----------
test('limits and notification settings are checked, and saved limits are kept', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  const bad = await codeOf(store.actions.settings_put('est-1', { limits: { loadLimitW: 10 } }));
  assert.equal(bad.code, 'invalid');
  assert.equal(bad.details.fields.loadLimitW, 'range');
  const volts = await codeOf(store.actions.settings_put('est-1', { limits: { voltageLow: 240, voltageHigh: 235 } }));
  assert.equal(volts.details.fields.voltageLow, 'range');
  const ok = await store.actions.settings_put('est-1', { limits: { loadLimitW: 4000 }, notif: { quiet: { from: '23:00', to: '05:00' } } });
  assert.equal(ok.limits.loadLimitW, 4000);
  assert.equal(ok.notif.quiet.from, '23:00');
  assert.equal(ok.notif.types.afterHours, true);
  assert.deepEqual(validateNotif({ quiet: { from: '10:00', to: '10:00' } }), { quietTo: 'order' });
  assert.deepEqual(validateLimits({ voltageLow: 240, pfLimit: 0.9 }), { voltageLow: 'range' });
});

test('changing the tariff changes the bill (D6) and rejects bad rates', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  const before = await store.actions.summary('est-1');
  assert.equal((await codeOf(store.actions.settings_put('est-1', { tariff: 0 }))).details.fields.tariff, 'range');
  await store.actions.settings_put('est-1', { tariff: 14.4 });
  const after = await store.actions.summary('est-1');
  assert.equal(after.tariff, 14.4);
  assert.ok(Math.abs(after.month.php / after.month.kwh - 14.4) < 0.01);
  assert.ok(Math.abs(before.month.php / before.month.kwh - 12.8) < 0.01);
});

test('a closed special day changes the expected band for that date, and a special day has none', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  const from = Date.UTC(2026, 10, 27, 2, 0); // Friday 10:00 AM in Manila, an open hour for Marites
  const band = async () => (await store.actions.readings({ estId: 'est-1', from, to: from + 5 * 60000, resolution: '1min', expected: true }))[0];
  const usual = await band();
  assert.ok(usual.expected > 400);
  await store.actions.special_day_put('est-1', { date: '2026-11-27', kind: 'closed' });
  const closed = await band();
  assert.ok(closed.expected < 300, `closed-day band ${closed.expected}`);
  await store.actions.special_day_remove('est-1', '2026-11-27');
  assert.equal((await band()).expected, usual.expected);
  await store.actions.special_day_put('est-1', { date: '2026-11-27', kind: 'special' });
  assert.equal((await band()).expected, undefined);
});

test('special days are validated and cannot repeat', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  await store.actions.special_day_put('est-1', { date: '2026-11-20', kind: 'closed' });
  assert.equal((await codeOf(store.actions.special_day_put('est-1', { date: '2026-11-20', kind: 'special' }))).details.fields.date, 'taken');
  assert.equal(validateSpecialDay({ date: '2025-01-01', kind: 'closed' }, [], NOW).date, 'past');
  assert.equal(validateSpecialDay({ date: '2028-01-01', kind: 'closed' }, [], NOW).date, 'future');
  assert.equal(validateSpecialDay({ date: '2026-02-30', kind: 'closed' }, [], NOW).date, 'format');
  assert.equal(validateSpecialDay({ date: '2026-12-01', kind: 'odd' }, [], NOW).kind, 'required');
});

test('quiet hours that include the current time hold the next high-severity email (D9)', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  await store.actions.settings_put('est-1', { notif: { quiet: { from: '19:00', to: '23:00' } } }); // NOW is 8:08 PM in Manila
  const notif = store.getState().settings['est-1'].notif;
  const d = emailDecision({ now: NOW, settings: notif, kind: 'alert', type: 'voltageFault', severity: 'high' });
  assert.equal(d.state, 'held');
  await store.actions.settings_put('est-1', { notif: { quiet: { from: '01:00', to: '02:00' }, types: { voltageFault: false } } });
  assert.equal(emailDecision({ now: NOW, settings: store.getState().settings['est-1'].notif, kind: 'alert', type: 'voltageFault', severity: 'high' }).state, 'none');
});

test('an edit made offline applies at once, waits in the queue and is confirmed on reconnect (assumption 17)', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  store.setConnection('offline');
  assert.equal((await store.actions.settings_get('est-1')).establishmentId, 'est-1'); // the settings open with the connection off
  assert.equal((await store.actions.devices_list()).length, 1);
  await store.actions.settings_put('est-1', { budget: 5200 });
  assert.equal(store.getState().establishments.find((e) => e.id === 'est-1').budget, 5200);
  assert.equal(store.getState().establishments.find((e) => e.id === 'est-1').syncState, 'queued');
  await store.actions.special_day_put('est-1', { date: '2026-11-21', kind: 'closed' });
  await store.actions.special_day_remove('est-1', '2026-11-21');
  assert.equal(store.getState().specialDays.find((s) => s.date === '2026-11-21').syncState, 'queued');
  assert.equal(store.getState().queue.length >= 2, true);
  store.setConnection('online');
  assert.equal(store.getState().queue.length, 0);
  assert.equal(store.getState().establishments.find((e) => e.id === 'est-1').syncState, 'synced');
  assert.equal(store.getState().specialDays.some((s) => s.date === '2026-11-21'), false);
});

test('removing the unit keeps the history, and a unit paired again continues it with a gap in between', async () => {
  const { store, advance } = await makeApp();
  store.setSession('u-owner-1');
  const start = store.getState().establishments.find((e) => e.id === 'est-1').dataStart;
  store.setConnection('offline');
  assert.equal((await codeOf(store.actions.unit_remove())).code, 'offline');
  store.setConnection('online');
  await store.actions.unit_remove();
  let est = store.getState().establishments.find((e) => e.id === 'est-1');
  assert.equal(est.deviceId, null);
  assert.equal(store.getState().devices.some((d) => d.id === 'WT-0001'), false);
  const list = await store.actions.devices_list();
  assert.equal(list.length, 0);
  const hist = await store.actions.readings({ estId: 'est-1', from: start, to: NOW + DAY, resolution: 'day' });
  assert.ok(hist.length >= 60);
  assert.ok(hist.at(-1).ts <= NOW);
  advance(2 * HOUR);
  const key = FREE_UNIT.key;
  await store.actions.devices_pair({ deviceId: FREE_UNIT.id, key });
  est = store.getState().establishments.find((e) => e.id === 'est-1');
  assert.equal(est.deviceId, 'WT-0009');
  assert.equal(est.dataStart, start);
  assert.equal(est.unitRemovedAt, null);
  const gap = store.getState().gaps.find((g) => g.id.startsWith('gap-WT-0009-removed'));
  assert.ok(gap && gap.lost && gap.to - gap.from >= 2 * HOUR);
  assert.equal((await store.actions.summary('est-1')).learning.learning, false);
});

test('Request deletion records a pending request that the admin sees as a flag (privacy)', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  store.setConnection('offline');
  assert.equal((await codeOf(store.actions.deletion_request())).code, 'offline');
  store.setConnection('online');
  const rec = await store.actions.deletion_request();
  assert.equal(rec.status, 'pending');
  assert.equal((await codeOf(store.actions.deletion_request())).message === undefined, false);
  assert.equal((await store.actions.settings_get('est-1')).deletionRequest.status, 'pending');
  store.setSession('u-admin-1');
  const rows = await store.actions.establishments_list();
  assert.equal(rows.find((r) => r.id === 'est-1').deletionRequested, true);
  assert.equal(rows.filter((r) => r.deletionRequested).length, 1);
});

test('password change checks the current password and the rules, and the new password signs in', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  assert.equal((await codeOf(store.actions.password_change({ current: 'wrong', password: 'NewPassw0rd' }))).details.fields.current, 'wrong');
  assert.ok((await codeOf(store.actions.password_change({ current: 'WattTipid2026!', password: 'short' }))).details.fields.password);
  assert.equal((await codeOf(store.actions.password_change({ current: 'WattTipid2026!', password: 'WattTipid2026!' }))).details.fields.password, 'same');
  await store.actions.password_change({ current: 'WattTipid2026!', password: 'NewPassw0rd' });
  store.clearSession();
  assert.equal((await codeOf(store.actions.sign_in({ email: 'marites.dalangin@watttipid.ph', password: 'WattTipid2026!' }))).code, 'invalid_credentials');
  await store.actions.sign_in({ email: 'marites.dalangin@watttipid.ph', password: 'NewPassw0rd' });
  store.setSession('u-admin-1');
  await store.actions.password_change({ current: 'WattTipid2026!', password: 'AdminPassw0rd' });
});

test('Savings: the hero shows about 40 kWh and a weekly trend, the learning shop shows none (D10)', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  const s = await store.actions.savings('est-1');
  assert.equal(s.available, true);
  assert.ok(s.savedKwh > 36 && s.savedKwh < 44, `saved ${s.savedKwh}`);
  assert.ok(s.savedPhp > 450 && s.savedPhp < 560, `pesos ${s.savedPhp}`);
  assert.ok(s.weekly.length >= 8);
  assert.ok(s.weekly.every((w) => w.kwhPerDay > 0));
  assert.ok(s.resolved.count >= 1 && s.resolved.list.length === s.resolved.count);
  store.setSession('u-owner-7');
  const young = await store.actions.savings('est-7');
  assert.equal(young.available, false);
});

test('an owner still cannot read another establishment or call admin actions', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  assert.equal((await codeOf(store.actions.settings_get('est-2'))).code, 'forbidden');
  assert.equal((await codeOf(store.actions.establishments_list())).code, 'forbidden');
  assert.equal((await codeOf(store.actions.event_labels({}))).code, 'forbidden');
  assert.equal((await codeOf(store.actions.models())).code, 'forbidden');
  assert.equal((await codeOf(store.actions.label_put('x', { label: 'true_loss', lossType: 'afterHours' }))).code, 'forbidden');
  assert.equal((await codeOf(store.actions.model_rollback())).code, 'forbidden');
  store.setSession('u-admin-1');
  assert.equal((await codeOf(store.actions.settings_put('est-1', { tariff: 9 }))).code, 'forbidden');
  assert.equal((await codeOf(store.actions.unit_remove())).code, 'forbidden');
});

// ---------- text: every literal key in the new screens exists in both languages ----------
import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('../src/', import.meta.url);
const bundle = (lng, ns) => JSON.parse(readFileSync(new URL(`i18n/locales/${lng}/${ns}.json`, root), 'utf8'));
const hasKey = (lng, ns, key) => typeof key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), bundle(lng, ns)) === 'string';

test('every literal translation key in Savings, Settings and the admin screens exists in English and Filipino', () => {
  const files = ['features/savings', 'features/settings', 'features/admin', 'components/charts'].flatMap((dir) => readdirSync(new URL(`${dir}/`, root)).filter((f) => /\.jsx?$/.test(f)).map((f) => `${dir}/${f}`));
  let checked = 0;
  for (const file of files) {
    const text = readFileSync(new URL(file, root), 'utf8');
    const aliases = {};
    for (const m of text.matchAll(/const \{ t(?::\s*(\w+))?[^}]*\} = useTranslation\((?:'(\w+)')?\)/g)) (aliases[m[1] ?? 't'] ??= new Set()).add(m[2] ?? 'common');
    for (const [alias, spaces] of Object.entries(aliases)) {
      for (const m of text.matchAll(new RegExp(`\\b${alias}\\('([^'$]+)'`, 'g'))) {
        const [ns, key] = m[1].includes(':') ? m[1].split(':') : [null, m[1]];
        for (const lng of ['en', 'fil']) {
          assert.ok(ns ? hasKey(lng, ns, key) : [...spaces].some((sp) => hasKey(lng, sp, key)), `${file}: ${lng} ${ns ?? [...spaces].join('|')}:${key}`);
        }
        checked += 1;
      }
    }
  }
  assert.ok(checked > 200, `only ${checked} keys found`);
});

// ---------- Part B: admin establishments and export ----------
test('the establishments list has one row for each pilot establishment with its unit, learning state and flags', async () => {
  const { store } = await makeApp();
  store.setSession('u-admin-1');
  const rows = await store.actions.establishments_list();
  assert.equal(rows.length, store.getState().establishments.length);
  const marites = rows.find((r) => r.id === 'est-1');
  assert.equal(marites.deviceId, 'WT-0001');
  assert.equal(marites.learning.learning, false);
  assert.ok(['good', 'fair', 'poor'].includes(marites.quality.band));
  assert.ok(rows.some((r) => r.learning.learning), 'a learning establishment is listed');
  assert.equal(rows.length, 8);
  assert.equal(rows.find((r) => r.id === 'est-5').unit.online, false); // Cool Zone (Benigno): Offline
  assert.equal(rows.find((r) => r.id === 'est-8').quality.band, 'poor'); // Evangelista Hardware: Poor
  assert.ok(rows.every((r) => typeof r.deletionRequested === 'boolean'));
});

test('the admin reads an establishment but cannot change it (read-only, assumption 5)', async () => {
  const { store } = await makeApp();
  store.setSession('u-admin-1');
  assert.equal((await store.actions.summary('est-1')).establishmentId ?? 'est-1', 'est-1');
  assert.ok((await store.actions.savings('est-1')).available);
  const own = await store.actions.alerts({ estId: 'est-1' });
  assert.ok((own.list ?? own).length > 0);
  for (const call of [
    () => store.actions.alert_patch((own.list ?? own)[0].id, { status: 'acknowledged' }),
    () => store.actions.special_day_put('est-1', { date: '2026-11-20', kind: 'closed' }),
    () => store.actions.deletion_request(),
  ]) assert.equal((await codeOf(call())).code, 'forbidden');
});

test('the dataset export gives readings, alerts, feedback, labels and model runs as CSV with the establishment on each row', async () => {
  const { store } = await makeApp();
  store.setSession('u-admin-1');
  const from = NOW - 2 * DAY;
  const readings = await store.actions.export({ kind: 'readings', estIds: ['est-1', 'est-2'], from, to: NOW, resolution: '1min' });
  assert.ok(readings.length > 2000);
  const csv = datasetReadingsCsv(readings.slice(0, 50));
  assert.match(csv.replace(/^\uFEFF/, '').split('\r\n')[0], /^establishment_id,/);
  const feedback = await store.actions.export({ kind: 'feedback', estIds: store.getState().establishments.map((e) => e.id), from: 0, to: NOW });
  assert.ok(feedback.length > 0 && feedback.every((f) => f.establishmentId));
  assert.match(feedbackCsv(feedback).replace(/^\uFEFF/, ''), /^alert_id,establishment_id,label,note,time_manila/);
  const labels = await store.actions.export({ kind: 'labels', estIds: store.getState().establishments.map((e) => e.id), from: 0, to: NOW });
  assert.ok(labels.length > 0);
  assert.match(labelsCsv(labels).replace(/^\uFEFF/, ''), /^alert_id,establishment_id,label,loss_type,known_load_w,note,time_manila/);
  const runs = await store.actions.export({ kind: 'model_runs', estIds: ['est-1'], from, to: NOW });
  assert.equal(modelRunsCsv(runs, store.getState().ai.currentModelVersion).split('\r\n').length >= runs.length + 1, true);
  assert.equal(T.admin.readingsMaxDays, 7);
});

// ---------- Part C: event labels and models ----------
test('an admin label is saved once for each alert, checked, and counted for the next retrain', async () => {
  const { store } = await makeApp();
  store.setSession('u-admin-1');
  const open = (await store.actions.event_labels({ label: 'unlabelled' }));
  assert.ok(open.length > 0 && open.every((r) => !r.label));
  const alert = open[0].alert;
  assert.equal((await codeOf(store.actions.label_put(alert.id, { label: 'maybe', lossType: alert.type }))).details.fields.label, 'required');
  assert.equal((await codeOf(store.actions.label_put(alert.id, { label: 'true_loss', lossType: alert.type, knownLoadW: 500 }))).details.fields.knownLoadW, 'onlyStaged');
  assert.equal((await codeOf(store.actions.label_put(alert.id, { label: 'staged_event', lossType: alert.type, knownLoadW: -5 }))).details.fields.knownLoadW, 'range');
  const before = (await store.actions.models()).labels;
  await store.actions.label_put(alert.id, { label: 'true_loss', lossType: alert.type, note: ' confirmed on site ' });
  await store.actions.label_put(alert.id, { label: 'false_alarm', lossType: alert.type }); // replaces the first label
  const after = (await store.actions.models()).labels;
  assert.equal(after.admin, before.admin + 1);
  const rows = await store.actions.event_labels({});
  assert.equal(rows.find((r) => r.alert.id === alert.id).label.label, 'false_alarm');
  assert.equal(rows.filter((r) => !r.label).length, open.length - 1);
  assert.ok(rows.findIndex((r) => r.label) > rows.findIndex((r) => !r.label) || rows.every((r) => r.label), 'unlabelled alerts come first');
  assert.equal((await store.actions.event_labels({ label: 'false_alarm' })).some((r) => r.alert.id === alert.id), true);
  assert.deepEqual(validateLabel({ label: 'true_loss', lossType: 'afterHours', note: 'x'.repeat(T.settings.noteMaxChars + 1) }), { note: 'long' });
});

test('a staged event with a known load compares the estimated kWh with the measured kWh', async () => {
  const alert = { startTs: 0, endTs: 2 * HOUR, ongoing: false, status: 'resolved', lossKwh: 1.1 };
  const c = stagedComparison(alert, { label: 'staged_event', knownLoadW: 500 }, 3 * HOUR);
  assert.equal(c.measuredKwh, 1);
  assert.ok(Math.abs(c.diffKwh - 0.1) < 1e-9);
  assert.ok(Math.abs(c.pct - 0.1) < 1e-9);
  assert.equal(stagedComparison(alert, { label: 'true_loss', knownLoadW: 500 }, 0), null);
  assert.equal(stagedComparison(alert, { label: 'staged_event', knownLoadW: null }, 0), null);
  const open = stagedComparison({ ...alert, ongoing: true, status: 'new', endTs: null, lossKwh: 0.4 }, { label: 'staged_event', knownLoadW: 400 }, HOUR);
  assert.equal(open.measuredKwh, 0.4);
  const { store } = await makeApp();
  store.setSession('u-admin-1');
  const row = (await store.actions.event_labels({})).find((r) => r.alert.lossKwh > 0 && !r.alert.ongoing);
  await store.actions.label_put(row.alert.id, { label: 'staged_event', lossType: row.alert.type, knownLoadW: 480 });
  const labelled = (await store.actions.event_labels({})).find((r) => r.alert.id === row.alert.id);
  assert.ok(labelled.comparison && labelled.comparison.measuredKwh > 0);
});

test('Retrain now appends a version and keeps the previous; Roll back makes the previous current again', async () => {
  const { store } = await makeApp();
  store.setSession('u-admin-1');
  const start = await store.actions.models();
  assert.equal(start.currentVersion, start.runs.at(-1).version);
  assert.ok(start.previousVersion);
  const alert = (await store.actions.event_labels({ label: 'unlabelled' }))[0].alert;
  await store.actions.label_put(alert.id, { label: 'true_loss', lossType: alert.type });
  const run = await store.actions.model_retrain();
  const after = await store.actions.models();
  assert.equal(after.runs.length, start.runs.length + 1);
  assert.equal(after.currentVersion, run.version);
  assert.equal(after.previousVersion, start.currentVersion);
  assert.equal(run.labelsUsed, start.labels.total + 1);
  assert.ok(run.precision >= start.runs.at(-1).precision);
  assert.equal(store.getState().modelRuns.some((r) => r.version === start.currentVersion), true);
  const back = await store.actions.model_rollback();
  assert.equal(back.version, start.currentVersion);
  const rolled = await store.actions.models();
  assert.equal(rolled.currentVersion, start.currentVersion);
  assert.equal(rolled.runs.length, start.runs.length + 1);
  assert.equal(previousRun(start.runs.slice(0, 1), start.runs[0].version), null);
  const first = nextModelRun(start.runs, 1, 3);
  assert.equal(first.version, `v1.${Number(start.runs.at(-1).version.split('.')[1]) + 1}`);
  assert.equal(labelCounts({ labels: [{ label: 'staged_event' }, { label: 'true_loss' }], feedback: [{}] }).total, 3);
});

test('a model that is the first version cannot be rolled back', async () => {
  const { store } = await makeApp();
  store.setSession('u-admin-1');
  let guard = 0;
  while ((await store.actions.models()).previousVersion && guard++ < 10) await store.actions.model_rollback();
  assert.equal((await codeOf(store.actions.model_rollback())).code, 'invalid');
});

// ---------- Part D: nothing left over ----------
test('the temporary pages are gone and no TEMP marker remains in the app source', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, dir)) : [new URL(e.name, dir)]));
  const files = walk(root).filter((u) => /\.(jsx?|css)$/.test(u.pathname));
  for (const u of files) {
    const text = readFileSync(u, 'utf8');
    assert.ok(!/\/\/\s*TEMP|\/\*\s*TEMP/.test(text), `${u.pathname} still has a TEMP marker`);
    assert.ok(!/TempPage|TempSettings/.test(text), `${u.pathname} still refers to a temporary page`);
  }
  assert.equal(files.some((u) => u.pathname.includes('/features/temp/')), false);
});

test('no banned showcase wording in the app source except code comments and the HTML placeholder attribute (CLAUDE.md Section 5)', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, dir)) : [new URL(e.name, dir)]));
  const BANNED = /\b(demo|sample|simulated|fake|mock|dummy|lorem ipsum|coming soon|tbd)\b/i;
  for (const u of walk(root).filter((f) => /\.jsx$/.test(f.pathname))) {
    const code = readFileSync(u, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\s\/\/.*$/, '')).join('\n');
    assert.ok(!BANNED.test(code), `${u.pathname} has banned wording`);
  }
});

test('operating hours are saved and checked (closing after opening, at least one open day)', async () => {
  const { store } = await makeApp();
  store.setSession('u-owner-1');
  const s = await store.actions.settings_get('est-1');
  const bad = hoursToForm(s.hours);
  bad[1].close = bad[1].open;
  assert.equal((await codeOf(store.actions.settings_put('est-1', { hours: hoursFromForm(bad) }))).details.fields.hours1, 'order');
  const none = hoursToForm(s.hours);
  for (const d of Object.keys(none)) none[d].on = false;
  assert.equal((await codeOf(store.actions.settings_put('est-1', { hours: hoursFromForm(none) }))).details.fields.hours, 'noDays');
  const good = hoursToForm(s.hours);
  good[0] = { ...good[0], on: true, open: '09:00', close: '12:00' };
  const saved = await store.actions.settings_put('est-1', { hours: hoursFromForm(good), purok: 3, businessType: 'bakery' });
  assert.deepEqual(saved.hours[0], { open: 540, close: 720 });
  assert.equal(saved.purok, 3);
  assert.equal(saved.businessType, 'bakery');
});

test('the loss pesos of a new alert follow the tariff the owner set (D6, D13)', async () => {
  const app = await makeApp();
  app.store.setSession('u-owner-1');
  await app.store.actions.settings_put('est-1', { tariff: 20 });
  assert.ok(startScenario({ store: app.store, engine: app.engine, id: 'loss.afterHours', estId: 'est-1' }).ok);
  app.advance(90 * 1000);
  const a = app.store.getState().alerts.filter((x) => x.establishmentId === 'est-1').sort((x, y) => y.startTs - x.startTs)[0];
  assert.equal(a.tariff, 20);
  assert.ok(Math.abs(a.lossPhp - a.lossKwh * 20) < 0.02);
});
