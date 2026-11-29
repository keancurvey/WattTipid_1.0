// The simulated Smart Power Monitoring Unit: the only implementation of lib/unitLink.js. It emits batch JSON exactly as
// spec Section 6, records every 5 s, uploads every 10 s (the runtime calls batches() on that rhythm), buffers to its card
// when Wi-Fi is lost and sends the backlog in order on return. The card is implicit: records are a pure function of the
// load model, so everything since the last acknowledged timestamp is still there to send.
import { THRESHOLDS as T } from '../config/thresholds.js';
import { MIN, floorTo } from '../lib/time.js';
import { toBatches } from '../lib/ingest.js';
import { getModel } from './modelRegistry.js';
import { UNIT_FIRMWARE, UNIT_KEYS } from './unitRegistry.js';

export function createUnitSim(store) {
  const running = new Set();
  return {
    pair(deviceId, key) {
      if (!UNIT_KEYS[deviceId] || UNIT_KEYS[deviceId] !== key) return { ok: false };
      return { ok: true, firmware: UNIT_FIRMWARE, wifi: 'good', sd: 'ok' };
    },
    status(deviceId) {
      const d = store.getState().devices.find((x) => x.id === deviceId);
      if (!d) return null;
      const online = d.wifi !== 'lost' && store.now() - d.lastSeen < T.live.offlineAfterMin * MIN;
      return { online, wifi: d.wifi, sd: d.sd, firmware: d.firmware, lastSeen: d.lastSeen };
    },
    start: (deviceId) => running.add(deviceId),
    stop: (deviceId) => running.delete(deviceId),
    batches(deviceId, now) {
      const state = store.getState();
      const d = state.devices.find((x) => x.id === deviceId);
      if (!d || d.wifi === 'lost') return [];
      const from = state.units[deviceId].lastAckedTs + T.live.recordSec * 1000;
      const to = floorTo(now, T.live.recordSec * 1000);
      if (to < from) return [];
      const records = getModel(state, d.establishmentId).records(from, to);
      return toBatches(deviceId, records, T.live.maxBatch).map((batch) => ({ key: UNIT_KEYS[deviceId], batch }));
    },
    acknowledge(deviceId, lastAcceptedTs) {
      const unit = store.getState().units[deviceId];
      if (lastAcceptedTs > unit.lastAckedTs) store.dispatch({ type: 'setIn', key: 'units', sub: deviceId, value: { ...unit, lastAckedTs: lastAcceptedTs } });
    },
  };
}
