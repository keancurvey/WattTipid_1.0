// The store: all state, the API-shaped actions (spec Section 6 endpoints, with a 250 to 700 ms latency so loading and
// error states are real), the offline queue, persistence and the access rules. No screen reads anything but this.
import { HOUR, MIN, floorTo, quietEnd } from '../lib/time.js';
import { THRESHOLDS as T } from '../config/thresholds.js';
import { processBatch } from '../lib/ingest.js';
import { hashKey, hashPassword } from '../lib/hash.js';
import { isCode, normalizeEmail, normalizePhone, normalizeUnitText, validateNewPassword, validateSetup, validateSignIn, validateSignUp, isEmail } from '../lib/validate.js';
import { defaultNotificationSettings } from '../lib/notify.js';
import { getUnitLink } from '../lib/unitLink.js';
import { buildSeed } from '../sim/seed.js';
import { clearModelCache } from '../sim/modelRegistry.js';
import { profileForNew } from '../sim/profiles.js';
import { reducer } from './reducer.js';
import { StoreError } from './errors.js';
import { createMemoryPersist } from './persist.js';
import * as sel from './selectors.js';

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createStore({
  now = () => Date.now(),
  persist = createMemoryPersist(),
  latencyMs = () => T.latencyMs.min + Math.random() * (T.latencyMs.max - T.latencyMs.min),
  sleep = defaultSleep,
  seed = buildSeed,
  saveDelayMs = 400,
  random = Math.random,
} = {}) {
  let state = null;
  const listeners = new Set();
  let saveTimer = null;

  const notify = () => listeners.forEach((l) => l());
  const scheduleSave = () => {
    if (saveDelayMs == null) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => persist.save(state), saveDelayMs);
  };
  const store = {
    now,
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispatch(action) {
      state = reducer(state, action);
      notify();
      scheduleSave();
    },
    // Write to storage now (before the page closes, and in tests).
    async flush() {
      clearTimeout(saveTimer);
      await persist.save(state);
    },
  };
  const lat = async () => { await sleep(latencyMs()); };

  // ---------- lifecycle ----------
  store.init = async () => {
    const saved = await persist.load();
    state = saved ?? seed(now());
    const remembered = persist.readSession();
    if (!state.session && remembered && state.users.some((u) => u.id === remembered.userId)) {
      state = { ...state, session: { ...remembered, since: now() } };
    }
    clearModelCache();
    notify();
    if (!saved) await persist.save(state);
    return state;
  };
  // Reset data: restore the seed and sign out.
  store.reset = async () => {
    clearTimeout(saveTimer);
    await persist.clear();
    persist.writeSession(null);
    clearModelCache();
    state = seed(now());
    notify();
    await persist.save(state);
  };

  // ---------- session ----------
  // setSession and clearSession are the only places the session changes: sign in, sign up and the presenter's Switch account
  // all end here, and sign out is clearSession.
  store.setSession = (userId) => {
    const user = state.users.find((u) => u.id === userId);
    if (!user) throw new StoreError('not_found');
    const session = { userId, role: user.role, since: now() };
    store.dispatch({ type: 'set', key: 'session', value: session });
    persist.writeSession(session);
  };
  store.clearSession = () => {
    store.dispatch({ type: 'set', key: 'session', value: null });
    persist.writeSession(null);
  };

  // The language is kept on the account (spec D13 and PLAN.md Section 3); before sign-in it lives in watttipid.lang only.
  store.setLanguage = (language) => {
    const user = sel.currentUser(state);
    if (!user || !['en', 'fil'].includes(language) || user.language === language) return;
    store.dispatch({ type: 'upsert', table: 'users', record: { ...user, language } });
  };

  // ---------- presenter preferences ----------
  store.setTiming = (value) => store.dispatch({ type: 'merge', key: 'prefs', value: { timing: value } });
  store.setFocus = (estId) => store.dispatch({ type: 'merge', key: 'prefs', value: { focusEstablishmentId: estId } });
  store.setConnection = (value) => {
    store.dispatch({ type: 'merge', key: 'prefs', value: { connection: value, offlineSince: value === 'offline' ? now() : null } });
    if (value === 'online') store.flushQueue();
  };
  // The time the app's data is as of. Online it is now. With the phone offline the app shows what it last received, so reads stay
  // at the moment the connection dropped (the banner and "Updated n s ago" then tell the truth about how old it is).
  store.dataNow = () => (state?.prefs.connection === 'offline' && state.prefs.offlineSince ? state.prefs.offlineSince : now());

  // ---------- the offline queue (assumption 17) ----------
  // Edits made offline are kept locally, marked "waiting to sync", and confirmed in order when the connection returns.
  const online = () => state.prefs.connection === 'online';
  store.flushQueue = () => {
    const queue = state.queue;
    if (!queue.length) return 0;
    const actions = [];
    for (const item of queue) {
      const table = item.table;
      const rec = state[table].find((r) => r.id === item.recordId);
      if (rec) actions.push({ type: 'upsert', table, record: { ...rec, syncState: 'synced' } });
    }
    actions.push({ type: 'set', key: 'queue', value: [] });
    store.dispatch({ type: 'batch', actions });
    return queue.length;
  };
  const queueIf = (record, table, op) => {
    if (online()) return { ...record, syncState: 'synced' };
    store.dispatch({ type: 'set', key: 'queue', value: [...state.queue, { id: `q-${now()}-${state.queue.length}`, op, table, recordId: record.id, createdAt: now() }] });
    return { ...record, syncState: 'queued' };
  };

  // ---------- notifications read state (D9) ----------
  // The bell's unread count is real: a notification is read when the owner opens it or marks all as read. Owners reach their own only.
  store.markNotificationRead = (id) => {
    const s = sel.requireSession(state);
    const n = state.notifications.find((x) => x.id === id && x.userId === s.userId);
    if (!n) throw new StoreError('not_found');
    if (!n.readAt) store.dispatch({ type: 'upsert', table: 'notifications', record: { ...n, readAt: now() } });
  };
  store.markAllNotificationsRead = () => {
    const s = sel.requireSession(state);
    const t = now();
    const records = state.notifications.filter((x) => x.userId === s.userId && !x.readAt).map((x) => ({ ...x, readAt: t }));
    if (records.length) store.dispatch({ type: 'upsertMany', table: 'notifications', records });
    return records.length;
  };

  // ---------- ingestion (called by the unit, authenticated by its key) ----------
  store.ingest = (batch, deviceKey) => {
    const device = state.devices.find((d) => d.id === batch?.device_id);
    const t = now();
    const res = processBatch({ batch, deviceKey, device, now: t });
    const filledGaps = [];
    if (!res.ok) return { ...res, filledGaps };
    const actions = [];
    let next = { ...device, lastSeen: t };
    if (res.accepted.length) {
      next = { ...next, lastAcceptedTs: res.lastAcceptedTs, ring: [...device.ring, ...res.accepted].slice(-T.live.ringSize) };
      for (const g of state.gaps) {
        if (g.deviceId !== device.id || g.filledAt != null || g.lost) continue;
        const done = g.to == null ? res.lastAcceptedTs >= t - 20 * 1000 : res.lastAcceptedTs >= g.to;
        if (!done) continue;
        const filled = { ...g, to: g.to ?? res.lastAcceptedTs, filledAt: t };
        actions.push({ type: 'upsert', table: 'gaps', record: filled });
        filledGaps.push(filled);
      }
    }
    actions.push({ type: 'upsert', table: 'devices', record: next });
    store.dispatch({ type: 'batch', actions });
    return { ...res, filledGaps };
  };

  // ---------- API-shaped actions ----------
  const ownerOf = (alertOrEst) => {
    const s = sel.requireSession(state);
    const est = state.establishments.find((e) => e.id === (alertOrEst.establishmentId ?? alertOrEst.id));
    if (s.role !== 'owner' || est?.ownerId !== s.userId) throw new StoreError('forbidden');
    return est;
  };
  // Looks at a unit for pairing: the owner's own establishment, a connection, and a unit that exists, is free and whose key matches.
  const checkUnit = (deviceId, key) => {
    const s = sel.requireSession(state);
    if (s.role !== 'owner') throw new StoreError('forbidden');
    if (!online()) throw new StoreError('offline');
    const est = sel.ownEstablishment(state);
    if (!est) throw new StoreError('not_found');
    const id = normalizeUnitText(deviceId);
    const k = normalizeUnitText(key);
    const fields = { ...(id ? {} : { deviceId: 'required' }), ...(k ? {} : { key: 'required' }) };
    if (Object.keys(fields).length) throw fieldsError(fields);
    const hit = getUnitLink().pair(id, k);
    if (state.devices.some((d) => d.id === id) || !hit.ok) throw new StoreError('unit_not_recognised');
    // One unit per owner (PLAN.md assumption 1.4): another unit can be paired after the first is removed.
    if (state.devices.some((d) => d.establishmentId === est.id)) throw new StoreError('invalid', 'already_paired');
    return { est, id, k, hit };
  };
  store.actions = {
    async readings(args) { await lat(); return sel.readings(state, args.estId, args, store.dataNow()); },
    async summary(estId) { await lat(); return sel.summary(state, estId, store.dataNow()); },
    async savings(estId) { await lat(); return sel.savings(state, estId, store.dataNow()); },
    async alerts(filters) { await lat(); return sel.alerts(state, filters); },
    async alert(id) { await lat(); return sel.alertById(state, id); },
    async devices_list() { await lat(); return sel.devicesList(state, store.dataNow()); },
    async settings_get(estId) { await lat(); return sel.settingsGet(state, estId); },
    async admin_overview() { await lat(); return sel.adminOverview(state, now()); },
    async export(args) { await lat(); return sel.exportRows(state, args, store.dataNow()); },
    async notifications() { await lat(); return sel.notificationsOf(state); },

    // Owners change their own alerts only; the admin reads (assumption 5).
    async alert_patch(id, patch) {
      await lat();
      const alert = sel.alertById(state, id);
      ownerOf({ id: alert.establishmentId });
      const t = now();
      let next = { ...alert, updatedAt: t };
      const actions = [];
      if (patch.status) {
        const ok = (alert.status === 'new' && patch.status === 'acknowledged') || (alert.status !== 'resolved' && patch.status === 'resolved');
        if (!ok) throw new StoreError('invalid');
        next.status = patch.status;
        if (patch.status === 'acknowledged') next.acknowledgedAt = t;
        if (patch.status === 'resolved') {
          next.resolvedAt = t;
          next.resolveNote = patch.note ?? null;
        }
        next.timeline = [...alert.timeline, { ts: t, status: patch.status }];
      }
      if (patch.snooze) {
        const until = { '1h': t + HOUR, '4h': t + 4 * HOUR, until6am: quietEnd(t, { to: '06:00' }) }[patch.snooze];
        if (!until) throw new StoreError('invalid');
        next.snoozedUntil = until;
      }
      if (patch.feedback) {
        if (!['useful', 'false_alarm'].includes(patch.feedback.label)) throw new StoreError('invalid');
        next.feedback = patch.feedback.label;
        actions.push({ type: 'upsert', table: 'feedback', record: { id: `fb-${id}`, alertId: id, userId: state.session.userId, label: patch.feedback.label, note: patch.feedback.note ?? null, ts: t } });
      }
      next = queueIf(next, 'alerts', 'alert_patch');
      actions.push({ type: 'upsert', table: 'alerts', record: next });
      store.dispatch({ type: 'batch', actions });
      return next;
    },

    async settings_put(estId, patch) {
      await lat();
      const est = ownerOf({ id: estId });
      const next = { ...est };
      if ('name' in patch) {
        if (!String(patch.name).trim()) throw new StoreError('invalid');
        next.name = String(patch.name).trim();
      }
      if ('tariff' in patch) {
        if (!(patch.tariff > 0 && patch.tariff <= 100)) throw new StoreError('invalid');
        next.tariff = patch.tariff;
      }
      if ('budget' in patch) {
        if (patch.budget !== null && !(patch.budget > 0)) throw new StoreError('invalid');
        next.budget = patch.budget;
      }
      if ('hours' in patch) next.hours = patch.hours;
      const settings = { ...state.settings[estId] };
      if (patch.limits) settings.limits = { ...settings.limits, ...patch.limits };
      if (patch.notif) settings.notif = { ...settings.notif, ...patch.notif, types: { ...settings.notif.types, ...(patch.notif.types ?? {}) } };
      const queued = queueIf(next, 'establishments', 'settings_put');
      store.dispatch({ type: 'batch', actions: [{ type: 'upsert', table: 'establishments', record: queued }, { type: 'setIn', key: 'settings', sub: estId, value: settings }] });
      return sel.settingsGet(state, estId);
    },

    // Pairing needs a connection. A wrong key, an unknown unit and a unit paired elsewhere are refused with the same error.
    // devices_check looks at the unit (firmware, Wi-Fi, SD) and changes nothing; devices_pair then confirms.
    async devices_check({ deviceId, key }) {
      await lat();
      const { id, hit } = checkUnit(deviceId, key);
      return { deviceId: id, firmware: hit.firmware, wifi: hit.wifi, sd: hit.sd };
    },
    async devices_pair({ deviceId, key }) {
      await lat();
      const { est, id, k, hit } = checkUnit(deviceId, key);
      const t = now();
      const device = { id, establishmentId: est.id, keyHash: hashKey(id, k), firmware: hit.firmware, wifi: 'good', sd: 'ok', lastSeen: t, lastAcceptedTs: Math.floor(t / 5000) * 5000, pairedAt: t, ring: [] };
      store.dispatch({
        type: 'batch',
        actions: [
          { type: 'upsert', table: 'devices', record: device },
          { type: 'upsert', table: 'establishments', record: { ...est, deviceId: id, dataStart: t } },
          { type: 'setIn', key: 'units', sub: id, value: { lastAckedTs: device.lastAcceptedTs } },
          { type: 'merge', key: 'ai', value: { processedUntil: { ...state.ai.processedUntil, [est.id]: Math.floor(t / 300000) * 300000 } } },
        ],
      });
      getUnitLink().start(id);
      const { keyHash, ring, ...safe } = device;
      return safe;
    },

    // Establishment setup (spec D2): the owner's first run. Creates the owner's one establishment; the unit is paired next.
    async establishment_create(values) {
      await lat();
      const s = sel.requireSession(state);
      if (s.role !== 'owner') throw new StoreError('forbidden');
      if (sel.ownEstablishment(state)) throw new StoreError('invalid', 'already_set_up');
      const fields = validateSetup(values);
      if (Object.keys(fields).length) throw fieldsError(fields);
      const t = now();
      const n = Number(s.userId.split('-')[2]);
      const id = `est-${n}`;
      const est = {
        id, ownerId: s.userId, name: values.name.trim(), barangay: values.barangay.trim(), businessType: values.businessType, purok: Number(values.purok),
        hours: values.hours, tariff: values.tariff, budget: values.budget ?? null, deviceId: null, dataStart: floorTo(t, MIN), setupDone: true, createdAt: t,
        syncState: 'synced',
      };
      store.dispatch({
        type: 'batch',
        actions: [
          { type: 'upsert', table: 'establishments', record: est },
          { type: 'setIn', key: 'profiles', sub: id, value: profileForNew(values.businessType, id, n) },
          { type: 'setIn', key: 'settings', sub: id, value: { limits: {}, notif: defaultNotificationSettings() } },
          { type: 'merge', key: 'ai', value: { processedUntil: { ...state.ai.processedUntil, [id]: floorTo(t, 5 * MIN) } } },
        ],
      });
      return est;
    },
  };
  // ---------- accounts (spec D1) ----------
  // Passwords are stored as a hash. A wrong email and a wrong password give the same error. Five failed sign-ins lock that
  // email for 30 s (PLAN.md 5.11). Sign-in, sign-up and password reset work with the phone offline (assumption 17 lists what
  // needs a connection, and these are not in it).
  const fieldsError = (fields) => new StoreError('invalid', 'invalid', { fields });
  const setAuth = (patch) => store.dispatch({ type: 'merge', key: 'auth', value: patch });
  const lockMs = T.password.lockoutSec * 1000;

  store.actions.sign_in = async ({ email, password }) => {
    await lat();
    const fields = validateSignIn({ email, password });
    if (Object.keys(fields).length) throw fieldsError(fields);
    const key = normalizeEmail(email);
    const t = now();
    let rec = state.auth.attempts[key] ?? { count: 0, lockedUntil: null };
    if (rec.lockedUntil && rec.lockedUntil > t) throw new StoreError('locked', 'locked', { retryAt: rec.lockedUntil });
    if (rec.lockedUntil) rec = { count: 0, lockedUntil: null };
    const user = state.users.find((u) => u.email === key);
    if (!user || user.passwordHash !== hashPassword(key, password)) {
      const count = rec.count + 1;
      const locked = count >= T.password.lockoutAfter;
      setAuth({ attempts: { ...state.auth.attempts, [key]: { count: locked ? 0 : count, lockedUntil: locked ? t + lockMs : null } } });
      if (locked) throw new StoreError('locked', 'locked', { retryAt: t + lockMs });
      throw new StoreError('invalid_credentials');
    }
    const { [key]: _cleared, ...rest } = state.auth.attempts;
    setAuth({ attempts: rest });
    store.setSession(user.id);
    return { userId: user.id, role: user.role, language: user.language };
  };

  // Owners sign up themselves (assumption 3); the account has no establishment until setup (Prompt 4).
  store.actions.sign_up = async (values) => {
    await lat();
    const fields = validateSignUp(values);
    if (Object.keys(fields).length) throw fieldsError(fields);
    const key = normalizeEmail(values.email);
    if (state.users.some((u) => u.email === key)) throw new StoreError('email_taken', 'email_taken', { fields: { email: 'taken' } });
    const n = Math.max(0, ...state.users.filter((u) => u.role === 'owner').map((u) => Number(u.id.split('-')[2]) || 0)) + 1;
    const user = {
      id: `u-owner-${n}`, role: 'owner', name: values.name.trim(), email: key, phone: normalizePhone(values.phone),
      passwordHash: hashPassword(key, values.password), language: values.language, createdAt: now(),
    };
    store.dispatch({ type: 'upsert', table: 'users', record: user });
    store.setSession(user.id);
    return { userId: user.id, role: 'owner', language: user.language };
  };

  // The consent is recorded with the document version and the time. It is shown to owners only.
  store.actions.consent_accept = async () => {
    await lat();
    const s = sel.requireSession(state);
    if (s.role !== 'owner') throw new StoreError('forbidden');
    const record = { userId: s.userId, version: T.consent.version, acceptedAt: now() };
    store.dispatch({ type: 'set', key: 'consents', value: [...state.consents.filter((c) => c.userId !== s.userId), record] });
    return record;
  };

  // Forgot password, step 1. The answer is the same whether or not the email has an account. The code goes out by email in
  // the finished product; here it is only kept (the presenter panel reads it, see selectors.pendingResetCode).
  store.actions.password_reset_request = async ({ email }) => {
    await lat();
    if (!isEmail(email)) throw fieldsError({ email: String(email ?? '').trim() ? 'format' : 'required' });
    const key = normalizeEmail(email);
    if (state.users.some((u) => u.email === key)) {
      const code = String(Math.floor(random() * 10 ** T.password.codeDigits)).padStart(T.password.codeDigits, '0');
      setAuth({ resets: { ...state.auth.resets, [key]: { code, expiresAt: now() + T.password.codeValidMin * 60 * 1000, tries: 0 } } });
    }
    return { sent: true, validMin: T.password.codeValidMin };
  };
  // Steps 2 and 3: the code and the new password (admin accounts too). A wrong or expired code gives the same error; after
  // five wrong codes the code is discarded.
  store.actions.password_reset_confirm = async ({ email, code, password }) => {
    await lat();
    const key = normalizeEmail(email);
    const fields = { ...(isCode(code) ? {} : { code: 'format' }), ...validateNewPassword(password) };
    if (Object.keys(fields).length) throw fieldsError(fields);
    const rec = state.auth.resets[key];
    const { [key]: _gone, ...others } = state.auth.resets;
    if (!rec || rec.expiresAt < now() || rec.code !== String(code).trim()) {
      if (rec) setAuth({ resets: rec.tries + 1 >= T.password.lockoutAfter ? others : { ...state.auth.resets, [key]: { ...rec, tries: rec.tries + 1 } } });
      throw new StoreError('invalid_code');
    }
    const user = state.users.find((u) => u.email === key);
    const { [key]: _unlocked, ...attempts } = state.auth.attempts;
    store.dispatch({ type: 'upsert', table: 'users', record: { ...user, passwordHash: hashPassword(key, password) } });
    setAuth({ resets: others, attempts });
    return { changed: true };
  };
  return store;
}
