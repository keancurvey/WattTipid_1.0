// The one interface through which the app reaches the Smart Power Monitoring Unit (CLAUDE.md Section 5, rule 5).
// A real HTTPS implementation can replace sim/unitSim.js without touching a screen.
//
//   pair(deviceId, key)         -> { ok, firmware, wifi, sd } | { ok: false }   check a unit before pairing
//   status(deviceId)            -> { online, wifi, sd, firmware, lastSeen }
//   start(deviceId)             -> begin recording and uploading
//   stop(deviceId)              -> stop
//   batches(deviceId, now)      -> [{ key, batch: { device_id, records: [...] } }]   what the unit would upload now, in order, at most 100 records each
//   acknowledge(deviceId, lastAcceptedTs) -> the unit marks everything up to that timestamp as sent
const REQUIRED = ['pair', 'status', 'start', 'stop', 'batches', 'acknowledge'];
let adapter = null;

export function setUnitLink(impl) {
  for (const name of REQUIRED) {
    if (typeof impl?.[name] !== 'function') throw new Error(`unitLink: adapter is missing ${name}()`);
  }
  adapter = impl;
}
export function getUnitLink() {
  if (!adapter) throw new Error('unitLink: no adapter registered');
  return adapter;
}
export const UNIT_LINK_METHODS = REQUIRED;
