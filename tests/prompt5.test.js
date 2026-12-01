import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { makeApp, alertsOf, NOW, MINUTE, HOUR } from './helpers.js';
import { startScenario } from '../src/sim/scenarios.js';
import { bannerQueue, emailBadge, noticeTarget } from '../src/lib/notices.js';
import { chartWindow } from '../src/lib/chartModel.js';
import { gearScreenOfPath, gearSections } from '../src/lib/permissions.js';
import { unreadCount } from '../src/store/selectors.js';

const run = (app, id, estId = 'est-1') => startScenario({ store: app.store, engine: app.engine, id, estId });

test('a snoozed alert that rises to high raises no banner and sends no email (D7, D9)', async () => {
  const app = await makeApp();
  app.store.setSession('u-owner-1');
  run(app, 'loss.afterHours');
  app.advance(45 * 1000);
  const alert = alertsOf(app.store, 'est-1', NOW)[0];
  assert.equal(alert.severity, 'medium');
  await app.store.actions.alert_patch(alert.id, { snooze: '4h' });
  app.advance(45 * 1000);
  const after = alertsOf(app.store, 'est-1', NOW);
  assert.equal(after.length, 1);
  assert.equal(after[0].severity, 'high');
  const rose = app.store.getState().notifications.filter((n) => n.params.alertId === alert.id && n.params.escalated);
  assert.equal(rose.length, 1, 'the bell still lists the rise');
  assert.equal(rose[0].email.state, 'none');
  assert.equal(rose[0].banner, false);
});

test('without a snooze the same rise raises a banner and sends one email', async () => {
  const app = await makeApp();
  run(app, 'loss.afterHours');
  app.advance(90 * 1000);
  const rose = app.store.getState().notifications.filter((n) => n.params.escalated && n.establishmentId === 'est-1' && n.createdAt >= NOW);
  assert.equal(rose.length, 1);
  assert.equal(rose[0].banner, true);
  assert.equal(rose[0].email.state, 'sent');
});

test('Gupit Pinoy (learning): the voltage scenario gives a rule alert, the baseline scenarios give none', async () => {
  const app = await makeApp();
  assert.ok(run(app, 'loss.afterHours', 'est-7').ok);
  app.advance(120 * 1000);
  assert.equal(alertsOf(app.store, 'est-7', NOW).length, 0, 'no baseline alert while learning');
  assert.ok(run(app, 'loss.voltage', 'est-7').ok);
  app.advance(60 * 1000);
  const list = alertsOf(app.store, 'est-7', NOW);
  assert.equal(list.length, 1);
  assert.equal(list[0].type, 'voltageFault');
  assert.equal(list[0].severity, 'high');
});

test('a repeated flag updates the open alert instead of creating another (A7)', async () => {
  const app = await makeApp();
  run(app, 'loss.afterHours');
  app.advance(45 * 1000);
  const id = alertsOf(app.store, 'est-1', NOW)[0].id;
  app.advance(300 * 1000);
  const list = alertsOf(app.store, 'est-1', NOW);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, id);
});

test('read state: opening or marking all reads only the signed-in owner\'s notifications', async () => {
  const app = await makeApp();
  app.store.setSession('u-owner-1');
  const before = unreadCount(app.store.getState());
  assert.equal(before, 2, 'the hero has 2 unread');
  const first = app.store.getState().notifications.find((n) => n.userId === 'u-owner-1' && !n.readAt);
  app.store.markNotificationRead(first.id);
  assert.equal(unreadCount(app.store.getState()), 1);
  const otherOwners = app.store.getState().notifications.filter((n) => n.userId !== 'u-owner-1' && !n.readAt).length;
  assert.ok(otherOwners > 0);
  assert.throws(() => app.store.markNotificationRead(app.store.getState().notifications.find((n) => n.userId !== 'u-owner-1').id), { code: 'not_found' });
  assert.equal(app.store.markAllNotificationsRead(), 1);
  assert.equal(unreadCount(app.store.getState()), 0);
  assert.equal(app.store.getState().notifications.filter((n) => n.userId !== 'u-owner-1' && !n.readAt).length, otherOwners, 'others untouched');
});

test('read state needs a signed-in account', async () => {
  const app = await makeApp();
  app.store.clearSession();
  assert.throws(() => app.store.markAllNotificationsRead(), { code: 'unauthenticated' });
});

test('what a notification opens, and its email badge', () => {
  assert.equal(noticeTarget({ kind: 'alert', params: { alertId: 'al-1' } }), '/owner/alerts/al-1');
  assert.equal(noticeTarget({ kind: 'budget', params: {} }), '/owner/usage/bill');
  assert.equal(noticeTarget({ kind: 'summary', params: {} }), '/owner/usage/reports');
  assert.equal(noticeTarget({ kind: 'dataCaughtUp', params: {} }), '/owner/home');
  assert.equal(emailBadge({ email: { state: 'none' } }), null);
  assert.deepEqual(emailBadge({ email: { state: 'sent', sentAt: 1 } }), { variant: 'emailSent', key: 'sent', ts: null });
  assert.deepEqual(emailBadge({ email: { state: 'held', heldUntil: 5 } }), { variant: 'emailHeld', key: 'held', ts: 5 });
  assert.equal(emailBadge({ email: { state: 'limited' } }).key, 'limited');
});

test('the banner queue: high alerts, unread, recent, not resolved, not dismissed, newest first, at most 3', () => {
  const n = (id, createdAt, over = {}) => ({ id, userId: 'u', kind: 'alert', banner: true, readAt: null, createdAt, params: { alertId: `a-${id}` }, ...over });
  const alerts = [1, 2, 3, 4, 5, 6, 7].map((i) => ({ id: `a-n${i}`, status: i === 6 ? 'resolved' : 'new' }));
  const list = [n('n1', 100), n('n2', 200), n('n3', 300), n('n4', 400), n('n5', 50), n('n6', 500), n('n7', 600, { readAt: 1 })]
    .concat([n('x', 700, { userId: 'other' }), n('y', 700, { banner: false }), n('z', 700, { kind: 'budget' })]);
  const ids = (o) => bannerQueue({ notifications: list, alerts, userId: 'u', since: 100, hidden: new Set(), ...o }).map((x) => x.id);
  assert.deepEqual(ids({}), ['n4', 'n3', 'n2']);
  assert.deepEqual(ids({ hidden: new Set(['n4']) }), ['n3', 'n2', 'n1']);
  assert.deepEqual(ids({ max: 1 }), ['n4']);
});

test('the chart window of an alert: minutes around an event, hours around a drift', () => {
  const ev = chartWindow({ startTs: 10 * HOUR, endTs: 10 * HOUR + 30 * MINUTE }, 100 * HOUR);
  assert.equal(ev.resolution, '1min');
  assert.equal(ev.from, 9 * HOUR);
  assert.equal(ev.to, 10 * HOUR + 90 * MINUTE);
  const drift = chartWindow({ startTs: 100 * HOUR, endTs: 220 * HOUR }, 230 * HOUR);
  assert.equal(drift.resolution, 'hour');
  assert.equal(drift.axis, 'day');
  assert.equal(drift.to, 230 * HOUR, 'never past the data');
});

test('the gear shows "Fill" on an alert detail and keeps the owner sections', () => {
  assert.equal(gearScreenOfPath('/owner/alerts/al-1'), 'ownerAlert');
  assert.equal(gearScreenOfPath('/owner/alerts'), 'owner');
  assert.equal(gearScreenOfPath('/owner/notifications'), 'owner');
  const s = gearSections({ screen: 'ownerAlert', role: 'owner' });
  assert.ok(s.includes('fill') && s.includes('scenarios') && s.includes('reset'));
});

test('every alerts key used by the new screens exists in English and Filipino', () => {
  const read = (lng, ns) => JSON.parse(readFileSync(new URL(`../src/i18n/locales/${lng}/${ns}.json`, import.meta.url), 'utf8'));
  const pick = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
  const has = (o, path) => pick(o, path) !== undefined || pick(o, `${path}_other`) !== undefined;
  const tops = Object.keys(read('en', 'alerts')).filter((k) => !['type', 'explain', 'action', 'duration'].includes(k));
  const dirs = ['components/alerts', 'features/alerts', 'features/notifications'];
  let checked = 0;
  for (const d of dirs) {
    for (const f of readdirSync(new URL(`../src/${d}/`, import.meta.url)).filter((x) => x.endsWith('.jsx'))) {
      const text = readFileSync(new URL(`../src/${d}/${f}`, import.meta.url), 'utf8');
      for (const m of text.matchAll(/'((?:[a-zA-Z]+:)?[a-zA-Z]+(?:\.[\w]+)+)'/g)) {
        const [ns, key] = m[1].includes(':') ? m[1].split(':') : ['alerts', m[1]];
        if (ns === 'alerts' && !tops.includes(key.split('.')[0])) continue;
        if (!['alerts', 'common', 'presenter'].includes(ns)) continue;
        for (const lng of ['en', 'fil']) {
          assert.ok(has(read(lng, ns), key), `${f}: ${lng} ${ns}:${key}`);
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 60, `checked ${checked}`);
});
