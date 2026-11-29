// The simulated cloud's background work: the unit uploads, the AI scans and cycles, held emails go out and baselines refresh.
// A tick runs every 10 seconds in the browser; tests call the functions directly with a chosen time.
import { DAY, MIN, floorTo } from '../lib/time.js';
import { THRESHOLDS as T } from '../config/thresholds.js';
import { getUnitLink } from '../lib/unitLink.js';
import { dueHeld, makeNotification } from '../lib/notify.js';
import { detect, runCycle, buildEstablishmentBaseline } from './ai.js';
import { getModel } from './modelRegistry.js';

// Write the records an AI run returned.
export function applyAiResult(store, result, extra = []) {
  const actions = [];
  if (result.alerts?.length) actions.push({ type: 'upsertMany', table: 'alerts', records: result.alerts });
  if (result.notifications?.length) actions.push({ type: 'upsertMany', table: 'notifications', records: result.notifications });
  if (result.processedUntil && Object.keys(result.processedUntil).length) {
    actions.push({ type: 'merge', key: 'ai', value: { processedUntil: { ...store.getState().ai.processedUntil, ...result.processedUntil } } });
  }
  if (actions.length || extra.length) store.dispatch({ type: 'batch', actions: [...actions, ...extra] });
}

// A gap that stays open is created as soon as the unit stops reaching the cloud.
export function ensureOpenGap(store, device, now) {
  const state = store.getState();
  if (state.gaps.some((g) => g.deviceId === device.id && g.to == null && g.filledAt == null)) return;
  store.dispatch({ type: 'upsert', table: 'gaps', record: { id: `gap-${device.id}-${now}`, deviceId: device.id, from: device.lastAcceptedTs, to: null, filledAt: null } });
}

// One upload round for every unit. Returns the gaps that were filled (their windows are recomputed here).
export function unitTick(store, now = store.now()) {
  const link = getUnitLink();
  const filled = [];
  for (const d of store.getState().devices) {
    if (d.wifi === 'lost') {
      ensureOpenGap(store, d, now);
      continue;
    }
    // A very long absence is not replayed record by record: older readings count as lost.
    const unit = store.getState().units[d.id];
    if (now - unit.lastAckedTs > 2 * DAY) {
      const from = unit.lastAckedTs;
      store.dispatch({
        type: 'batch',
        actions: [
          { type: 'upsert', table: 'gaps', record: { id: `gap-${d.id}-${now}`, deviceId: d.id, from, to: now - 5 * MIN, filledAt: null, lost: true } },
          { type: 'setIn', key: 'units', sub: d.id, value: { ...unit, lastAckedTs: now - 5 * MIN } },
          { type: 'upsert', table: 'devices', record: { ...store.getState().devices.find((x) => x.id === d.id), lastAcceptedTs: now - 5 * MIN } },
        ],
      });
    }
    for (const { key, batch } of link.batches(d.id, now)) {
      const res = store.ingest(batch, key);
      if (!res.ok) break;
      link.acknowledge(d.id, res.lastAcceptedTs);
      filled.push(...res.filledGaps);
    }
  }
  for (const gap of filled) recomputeAfterLateData(store, gap, now);
  return filled;
}

// Late data arrived: recompute the affected windows (never treat the gap as zero load) and tell the owner.
export function recomputeAfterLateData(store, gap, now) {
  const state = store.getState();
  const device = state.devices.find((d) => d.id === gap.deviceId);
  if (!device) return;
  const est = state.establishments.find((e) => e.id === device.establishmentId);
  const result = detect(state, est.id, floorTo(gap.from - 30 * MIN, 5 * MIN), now, now, { drift: false });
  const caught = makeNotification({ userId: est.ownerId, establishmentId: est.id, kind: 'dataCaughtUp', now, params: { from: gap.from, to: gap.to ?? now } });
  applyAiResult(store, { ...result, notifications: [...result.notifications, caught] });
}

// Rule scans every minute, the full AI cycle every 15 minutes.
export function aiTick(store, now = store.now()) {
  const ai = store.getState().ai;
  if (now - ai.lastCycleAt >= T.windows.cycleMin * MIN) {
    applyAiResult(store, runCycle(store.getState(), now, { mode: 'full' }), [{ type: 'merge', key: 'ai', value: { lastCycleAt: now, lastRuleScanAt: now } }]);
  } else if (now - ai.lastRuleScanAt >= T.windows.ruleScanMin * MIN) {
    applyAiResult(store, runCycle(store.getState(), now, { mode: 'rules' }), [{ type: 'merge', key: 'ai', value: { lastRuleScanAt: now } }]);
  }
}

export function releaseHeldEmails(store, now = store.now()) {
  const due = dueHeld(store.getState().notifications, now);
  if (due.length) store.dispatch({ type: 'upsertMany', table: 'notifications', records: due.map((n) => ({ ...n, email: { state: 'sent', sentAt: n.email.heldUntil } })) });
}

// The baseline updates weekly (and on retrain).
export function refreshBaselines(store, now = store.now(), force = false) {
  const state = store.getState();
  for (const est of state.establishments) {
    const b = state.baselines[est.id];
    if (!b || (!force && now - b.updatedAt < T.baseline.updateDays * DAY)) continue;
    const model = getModel(state, est.id);
    const sp = state.specialDays.filter((s) => s.establishmentId === est.id);
    store.dispatch({ type: 'setIn', key: 'baselines', sub: est.id, value: buildEstablishmentBaseline(model, est, sp, now, state.ai.currentModelVersion) });
  }
}

export function runtimeTick(store, now = store.now()) {
  unitTick(store, now);
  aiTick(store, now);
  releaseHeldEmails(store, now);
  refreshBaselines(store, now);
}

// Browser loop: a tick every 10 seconds, and straight away when the page becomes visible again.
export function startRuntime(store) {
  const tick = () => {
    try {
      runtimeTick(store);
    } catch {
      // A failed tick is retried on the next one; the app keeps running.
    }
  };
  const id = setInterval(tick, T.live.uploadSec * 1000);
  const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
  document.addEventListener('visibilitychange', onVisible);
  tick();
  return () => {
    clearInterval(id);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
