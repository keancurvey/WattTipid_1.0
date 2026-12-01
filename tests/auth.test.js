import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, MINUTE } from './helpers.js';
import { PASSWORD } from '../src/sim/seed.js';
import { THRESHOLDS as T } from '../src/config/thresholds.js';
import * as sel from '../src/store/selectors.js';
import {
  isEmail, isStrongPassword, normalizePhone, passwordRules, validateNewPassword, validateSignIn, validateSignUp,
} from '../src/lib/validate.js';
import {
  GEAR_ACCOUNTS, areaFor, areaOfPath, gearScreenOfPath, gearSections, guardRedirect, landingPath,
} from '../src/lib/permissions.js';

const MARITES = 'marites.dalangin@watttipid.ph';
const RAMIL = {
  name: 'Ramil Panaligan', email: 'ramil.panaligan@watttipid.ph', phone: '0917 555 1109', password: PASSWORD, language: 'fil',
};
const code = (e) => (e instanceof Error ? e.code : undefined);
const rejects = async (promise) => { try { await promise; } catch (e) { return e; } assert.fail('expected a StoreError'); };

// ---------- field checks ----------
test('email: format is checked and case is ignored', () => {
  assert.ok(isEmail('Marites.Dalangin@watttipid.ph'));
  for (const bad of ['', 'marites', 'marites@', 'a b@c.ph', '@watttipid.ph', 'a@b']) assert.ok(!isEmail(bad), bad);
});

test('phone: Philippine mobile numbers in three notations normalise to 09XX XXX XXXX', () => {
  assert.equal(normalizePhone('0917 555 1109'), '0917 555 1109');
  assert.equal(normalizePhone('09175551109'), '0917 555 1109');
  assert.equal(normalizePhone('+63 917 555 1109'), '0917 555 1109');
  assert.equal(normalizePhone('639175551109'), '0917 555 1109');
  assert.equal(normalizePhone('0917-555-1109'), '0917 555 1109');
  for (const bad of ['', '12345', '0817 555 1109', '0917 555 110', '0917 555 11099', 'abc']) assert.equal(normalizePhone(bad), null, bad);
});

test('password rules: 8 or more characters with a capital, a small letter and a number', () => {
  assert.deepEqual(passwordRules('WattTipid2026!'), { length: true, upper: true, lower: true, number: true });
  for (const weak of ['', 'Short1a', 'alllowercase1', 'ALLUPPERCASE1', 'NoNumbersHere']) assert.ok(!isStrongPassword(weak), weak);
  assert.ok(isStrongPassword('Abcdefg1'));
  assert.deepEqual(validateNewPassword('abc'), { password: 'weak' });
  assert.deepEqual(validateNewPassword(''), { password: 'required' });
  assert.deepEqual(validateNewPassword('Abcdefg1'), {});
});

test('sign-in and sign-up validation return a code per field', () => {
  assert.deepEqual(validateSignIn({ email: '', password: '' }), { email: 'required', password: 'required' });
  assert.deepEqual(validateSignIn({ email: 'nope', password: 'x' }), { email: 'format' });
  assert.deepEqual(validateSignUp(RAMIL), {});
  assert.deepEqual(
    validateSignUp({ name: ' ', email: 'x', phone: '12', password: 'abc', language: '' }),
    { name: 'required', email: 'format', phone: 'format', password: 'weak', language: 'required' },
  );
});

// ---------- sign in ----------
test('sign in: seeded owner and admin get a session with their role; the session is remembered for a reload', async () => {
  const { store, persist } = await makeApp();
  const owner = await store.actions.sign_in({ email: MARITES, password: PASSWORD });
  assert.equal(owner.role, 'owner');
  assert.equal(store.getState().session.userId, 'u-owner-1');
  assert.deepEqual(persist.readSession(), { userId: 'u-owner-1', role: 'owner' });
  store.clearSession();
  const admin = await store.actions.sign_in({ email: ' Leonora.Bituin@watttipid.ph ', password: PASSWORD });
  assert.equal(admin.role, 'admin');
  assert.equal(admin.language, 'en');
  assert.equal(persist.readSession().role, 'admin');
});

test('sign in: wrong password and unknown email give the same error and no session', async () => {
  const { store } = await makeApp();
  const a = await rejects(store.actions.sign_in({ email: MARITES, password: 'WrongPass1' }));
  const b = await rejects(store.actions.sign_in({ email: 'nobody@watttipid.ph', password: PASSWORD }));
  assert.equal(code(a), 'invalid_credentials');
  assert.equal(code(b), 'invalid_credentials');
  assert.equal(a.message, b.message);
  assert.equal(store.getState().session, null);
});

test('sign in: empty and malformed fields are field errors, not a failed attempt', async () => {
  const { store } = await makeApp();
  const e = await rejects(store.actions.sign_in({ email: '', password: '' }));
  assert.equal(code(e), 'invalid');
  assert.deepEqual(e.details.fields, { email: 'required', password: 'required' });
  assert.deepEqual(store.getState().auth.attempts, {});
});

test('sign in: the fifth failed try locks that email for 30 s, even for the right password, then it opens again', async () => {
  const { store, setNow, now } = await makeApp();
  for (let i = 1; i < T.password.lockoutAfter; i++) {
    assert.equal(code(await rejects(store.actions.sign_in({ email: MARITES, password: 'WrongPass1' }))), 'invalid_credentials', `try ${i}`);
  }
  const fifth = await rejects(store.actions.sign_in({ email: MARITES, password: 'WrongPass1' }));
  assert.equal(code(fifth), 'locked');
  assert.equal(fifth.details.retryAt, now() + 30 * 1000);
  const during = await rejects(store.actions.sign_in({ email: MARITES, password: PASSWORD }));
  assert.equal(code(during), 'locked');
  assert.equal(store.getState().session, null);
  // another email is not affected
  assert.equal((await store.actions.sign_in({ email: 'leonora.bituin@watttipid.ph', password: PASSWORD })).role, 'admin');
  store.clearSession();
  setNow(now() + 31 * 1000);
  assert.equal((await store.actions.sign_in({ email: MARITES, password: PASSWORD })).userId, 'u-owner-1');
});

test('sign in: after the lock ends the count starts again, and a good sign-in clears earlier failures', async () => {
  const { store, setNow, now } = await makeApp();
  for (let i = 0; i < 4; i++) await rejects(store.actions.sign_in({ email: MARITES, password: 'WrongPass1' }));
  await store.actions.sign_in({ email: MARITES, password: PASSWORD });
  store.clearSession();
  assert.deepEqual(store.getState().auth.attempts, {});
  for (let i = 0; i < 5; i++) await rejects(store.actions.sign_in({ email: MARITES, password: 'WrongPass1' }));
  setNow(now() + 31 * 1000);
  assert.equal(code(await rejects(store.actions.sign_in({ email: MARITES, password: 'WrongPass1' }))), 'invalid_credentials');
});

test('sign in: failed tries on an unknown email are counted too, so the lock does not reveal which emails exist', async () => {
  const { store } = await makeApp();
  let last;
  for (let i = 0; i < 5; i++) last = await rejects(store.actions.sign_in({ email: 'nobody@watttipid.ph', password: 'WrongPass1' }));
  assert.equal(code(last), 'locked');
});

// ---------- sign up ----------
test('sign up: Ramil gets an owner account with the chosen language, is signed in, and has no establishment yet', async () => {
  const { store, persist } = await makeApp();
  const res = await store.actions.sign_up(RAMIL);
  assert.equal(res.role, 'owner');
  const s = store.getState();
  const user = sel.currentUser(s);
  assert.equal(user.email, RAMIL.email);
  assert.equal(user.language, 'fil');
  assert.equal(user.phone, '0917 555 1109');
  assert.notEqual(user.passwordHash, RAMIL.password);
  assert.equal(user.id, 'u-owner-9');
  assert.equal(persist.readSession().userId, 'u-owner-9');
  assert.equal(sel.ownEstablishment(s), null);
  assert.deepEqual(sel.visitorOf(s), { session: s.session, hasConsent: false, hasEstablishment: false, hasUnit: false });
  // the account works for a later sign-in with the same password
  store.clearSession();
  assert.equal((await store.actions.sign_in({ email: RAMIL.email, password: RAMIL.password })).userId, 'u-owner-9');
});

test('sign up: an email that already has an account, and invalid values, are refused', async () => {
  const { store } = await makeApp();
  const taken = await rejects(store.actions.sign_up({ ...RAMIL, email: MARITES.toUpperCase() }));
  assert.equal(code(taken), 'email_taken');
  const bad = await rejects(store.actions.sign_up({ ...RAMIL, phone: '123', password: 'weak' }));
  assert.equal(code(bad), 'invalid');
  assert.deepEqual(bad.details.fields, { phone: 'format', password: 'weak' });
  assert.equal(store.getState().users.length, 10);
  assert.equal(store.getState().session, null);
});

test('a new owner cannot read any establishment (access rules still hold without an establishment)', async () => {
  const { store } = await makeApp();
  await store.actions.sign_up(RAMIL);
  await assert.rejects(store.actions.summary('est-1'), (e) => e.code === 'forbidden');
  await assert.rejects(store.actions.alerts({ estId: 'est-1' }), (e) => ['forbidden', 'not_found'].includes(e.code));
});

// ---------- consent ----------
test('consent: accepting records the document version and the time; admins have no consent to give', async () => {
  const { store, now } = await makeApp();
  await store.actions.sign_up(RAMIL);
  const rec = await store.actions.consent_accept();
  assert.deepEqual(rec, { userId: 'u-owner-9', version: T.consent.version, acceptedAt: now() });
  assert.equal(sel.consentOf(store.getState()).acceptedAt, now());
  assert.equal(store.getState().consents.filter((c) => c.userId === 'u-owner-9').length, 1);
  assert.equal(sel.visitorOf(store.getState()).hasConsent, true);
  store.clearSession();
  await store.actions.sign_in({ email: 'leonora.bituin@watttipid.ph', password: PASSWORD });
  await assert.rejects(store.actions.consent_accept(), (e) => e.code === 'forbidden');
  store.clearSession();
  await assert.rejects(store.actions.consent_accept(), (e) => e.code === 'unauthenticated');
});

test('consent: a seeded owner has accepted the current version and an older version would block access', async () => {
  const { store } = await makeApp();
  await store.actions.sign_in({ email: MARITES, password: PASSWORD });
  assert.equal(sel.visitorOf(store.getState()).hasConsent, true);
  const s = store.getState();
  const older = sel.visitorFrom(s.session, s.consents.map((c) => ({ ...c, version: '0.9' })), s.establishments);
  assert.equal(older.hasConsent, false);
});

// ---------- forgot password ----------
test('forgot password: request, code, new password; the old password stops working and the lock is cleared', async () => {
  const { store } = await makeApp();
  assert.deepEqual(await store.actions.password_reset_request({ email: MARITES }), { sent: true, validMin: 10 });
  const c = sel.pendingResetCode(store.getState(), MARITES);
  assert.match(c, /^\d{6}$/);
  for (let i = 0; i < 5; i++) await rejects(store.actions.sign_in({ email: MARITES, password: 'WrongPass1' }));
  assert.deepEqual(await store.actions.password_reset_confirm({ email: MARITES, code: c, password: 'BrandNew2027' }), { changed: true });
  assert.equal(sel.pendingResetCode(store.getState(), MARITES), null);
  assert.equal(code(await rejects(store.actions.sign_in({ email: MARITES, password: PASSWORD }))), 'invalid_credentials');
  assert.equal((await store.actions.sign_in({ email: MARITES, password: 'BrandNew2027' })).role, 'owner');
});

test('forgot password works for admin accounts too', async () => {
  const { store } = await makeApp();
  const email = 'gerardo.manalo@watttipid.ph';
  await store.actions.password_reset_request({ email });
  await store.actions.password_reset_confirm({ email, code: sel.pendingResetCode(store.getState(), email), password: 'AdminNew2027' });
  assert.equal((await store.actions.sign_in({ email, password: 'AdminNew2027' })).role, 'admin');
});

test('forgot password: an unknown email gets the same answer and no code; a wrong code and an expired code are refused', async () => {
  const { store, setNow, now } = await makeApp();
  assert.deepEqual(await store.actions.password_reset_request({ email: 'nobody@watttipid.ph' }), { sent: true, validMin: 10 });
  assert.equal(sel.pendingResetCode(store.getState(), 'nobody@watttipid.ph'), null);
  assert.equal(code(await rejects(store.actions.password_reset_confirm({ email: 'nobody@watttipid.ph', code: '123456', password: 'BrandNew2027' }))), 'invalid_code');
  assert.equal(code(await rejects(store.actions.password_reset_request({ email: 'bad' }))), 'invalid');

  await store.actions.password_reset_request({ email: MARITES });
  const c = sel.pendingResetCode(store.getState(), MARITES);
  const wrong = c === '000000' ? '111111' : '000000';
  assert.equal(code(await rejects(store.actions.password_reset_confirm({ email: MARITES, code: wrong, password: 'BrandNew2027' }))), 'invalid_code');
  assert.equal(code(await rejects(store.actions.password_reset_confirm({ email: MARITES, code: '12ab', password: 'BrandNew2027' }))), 'invalid');
  assert.equal(code(await rejects(store.actions.password_reset_confirm({ email: MARITES, code: c, password: 'weak' }))), 'invalid');
  setNow(now() + 11 * MINUTE);
  assert.equal(code(await rejects(store.actions.password_reset_confirm({ email: MARITES, code: c, password: 'BrandNew2027' }))), 'invalid_code');
});

test('forgot password: five wrong codes discard the code', async () => {
  const { store } = await makeApp();
  await store.actions.password_reset_request({ email: MARITES });
  const c = sel.pendingResetCode(store.getState(), MARITES);
  const wrong = c === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await rejects(store.actions.password_reset_confirm({ email: MARITES, code: wrong, password: 'BrandNew2027' }));
  assert.equal(code(await rejects(store.actions.password_reset_confirm({ email: MARITES, code: c, password: 'BrandNew2027' }))), 'invalid_code');
  assert.equal(sel.pendingResetCode(store.getState(), MARITES), null);
});

// ---------- sign out and language ----------
test('sign out clears the session and the remembered session; a run keeps going (PLAN.md Section 6)', async () => {
  const { store, persist } = await makeApp();
  await store.actions.sign_in({ email: MARITES, password: PASSWORD });
  store.dispatch({ type: 'set', key: 'run', value: { id: 'x', steps: [] } });
  store.clearSession();
  assert.equal(store.getState().session, null);
  assert.equal(persist.readSession(), null);
  assert.deepEqual(store.getState().run, { id: 'x', steps: [] });
});

test('the language is kept on the account', async () => {
  const { store } = await makeApp();
  store.setLanguage('fil'); // signed out: nothing to save on
  await store.actions.sign_in({ email: MARITES, password: PASSWORD });
  assert.equal(sel.currentUser(store.getState()).language, 'en');
  store.setLanguage('fil');
  assert.equal(sel.currentUser(store.getState()).language, 'fil');
  store.setLanguage('xx');
  assert.equal(sel.currentUser(store.getState()).language, 'fil');
  store.clearSession();
  const again = await store.actions.sign_in({ email: MARITES, password: PASSWORD });
  assert.equal(again.language, 'fil');
});

test('Reset data restores the seed accounts and removes the new owner and any pending code', async () => {
  const { store } = await makeApp();
  await store.actions.sign_up(RAMIL);
  await store.actions.password_reset_request({ email: MARITES });
  await store.reset();
  const s = store.getState();
  assert.equal(s.users.length, 10);
  assert.equal(s.session, null);
  assert.deepEqual(s.auth, { attempts: {}, resets: {} });
});

// ---------- landing and guards (lib/permissions.js) ----------
const v = (role, hasConsent, hasEstablishment, hasUnit = hasEstablishment) => ({ session: role ? { userId: 'u', role } : null, hasConsent, hasEstablishment, hasUnit });

test('landing: signed out, admin, owner without consent, owner without establishment, owner with both', () => {
  assert.equal(landingPath(v(null, false, false)), '/signin');
  assert.equal(landingPath(v('admin', false, false)), '/admin/overview');
  assert.equal(landingPath(v('owner', false, false)), '/consent');
  assert.equal(landingPath(v('owner', false, true)), '/consent');
  assert.equal(landingPath(v('owner', true, false)), '/setup');
  assert.equal(landingPath(v('owner', true, true)), '/owner/home');
  assert.equal(areaFor(v('admin', true, true)), 'admin');
});

test('guards: every visitor may open only the routes of their own area (owner cannot open admin, admin cannot open owner)', () => {
  const visitors = {
    out: v(null, false, false), admin: v('admin', false, false), consent: v('owner', false, false), setup: v('owner', true, false), owner: v('owner', true, true),
  };
  const paths = {
    public: ['/signin', '/signup', '/forgot', '/', '/nothing'],
    owner: ['/owner', '/owner/home', '/owner/alerts/al-1'],
    admin: ['/admin', '/admin/overview', '/admin/establishments/est-1'],
    consent: ['/consent'],
    setup: ['/setup'],
  };
  paths.owner.push('/pairing');
  const areaOfVisitor = { out: 'public', admin: 'admin', consent: 'consent', setup: 'setup', owner: 'owner' };
  for (const [who, visitor] of Object.entries(visitors)) {
    for (const [area, list] of Object.entries(paths)) {
      for (const p of list) {
        assert.equal(areaOfPath(p), area, p);
        const redirect = guardRedirect(p, visitor);
        if (area === areaOfVisitor[who]) assert.equal(redirect, null, `${who} may open ${p}`);
        else assert.equal(redirect, landingPath(visitor), `${who} is sent away from ${p}`);
      }
    }
  }
  // Prompt 4: an owner who has just saved the setup (no unit yet) is taken to the pairing wizard; one with a unit goes Home.
  assert.equal(guardRedirect('/setup', v('owner', true, true, false)), '/pairing');
  assert.equal(guardRedirect('/setup', v('owner', true, true, true)), '/owner/home');
  assert.equal(guardRedirect('/pairing', v('owner', true, true, false)), null, 'pairing can be reopened without a unit');
  assert.equal(guardRedirect('/pairing', v('owner', true, false)), '/setup', 'setup comes before pairing');
  assert.equal(guardRedirect('/pairing', v('owner', false, false)), '/consent');
  assert.equal(guardRedirect('/pairing', v('admin', false, false)), '/admin/overview');
  assert.equal(guardRedirect('/pairing', v(null, false, false)), '/signin');
  assert.equal(guardRedirect('/admin/overview', visitors.owner), '/owner/home');
  assert.equal(guardRedirect('/owner/home', visitors.admin), '/admin/overview');
  assert.equal(guardRedirect('/owner/home', visitors.out), '/signin');
});

test('gear: the screen comes from the URL, and each screen shows only what fits it', () => {
  assert.equal(gearScreenOfPath('/signin'), 'signin');
  assert.equal(gearScreenOfPath('/signup'), 'signup');
  assert.equal(gearScreenOfPath('/forgot'), 'forgot');
  assert.equal(gearScreenOfPath('/consent'), 'consent');
  assert.equal(gearScreenOfPath('/setup'), 'setup');
  assert.equal(gearScreenOfPath('/owner/home'), 'owner');
  assert.equal(gearScreenOfPath('/admin/models'), 'admin');
  assert.deepEqual(gearSections({ screen: 'signin', role: 'owner' }), ['fill', 'reset']);
  assert.ok(gearSections({ screen: 'owner', role: 'owner' }).includes('switch'));
  assert.ok(!gearSections({ screen: 'consent', role: 'owner' }).includes('switch'));
});

test('gear accounts: Marites, Lilibeth, Benigno, Leonora, Gerardo exist in the store with the expected roles', async () => {
  const { store } = await makeApp();
  const users = store.getState().users;
  const byId = (id) => users.find((u) => u.id === id);
  assert.deepEqual(GEAR_ACCOUNTS.map((a) => a.key), ['marites', 'lilibeth', 'benigno', 'leonora', 'gerardo']);
  assert.deepEqual(GEAR_ACCOUNTS.map((a) => byId(a.userId).role), ['owner', 'owner', 'owner', 'admin', 'admin']);
  assert.equal(byId('u-owner-7').name, 'Lilibeth Caraan');
  assert.equal(byId('u-owner-5').name, 'Benigno Arguelles');
  assert.equal(byId('u-admin-1').email, 'leonora.bituin@watttipid.ph');
});
