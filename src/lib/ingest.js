// The ingestion endpoint's logic (spec Sections 6 and 8.1): check the key and each record, drop duplicates,
// and return the last accepted timestamp so the unit can mark everything up to it as sent. Idempotent on (device_id, ts).
import { THRESHOLDS } from '../config/thresholds.js';
import { hashKey } from './hash.js';

const FIELDS = ['v', 'i', 'p', 'pf', 'f', 'kwh'];
const DEVICE_ID = /^WT-\d{4}$/;
const FUTURE_SLACK_MS = 5 * 60 * 1000;

function checkRecord(r, now) {
  if (r === null || typeof r !== 'object') return 'not_an_object';
  const ts = typeof r.ts === 'string' ? Date.parse(r.ts) : NaN;
  if (Number.isNaN(ts)) return 'bad_timestamp';
  if (ts > now + FUTURE_SLACK_MS) return 'timestamp_in_future';
  if (!Number.isInteger(r.seq) || r.seq < 0) return 'bad_seq';
  for (const key of FIELDS) {
    const value = r[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) return `bad_${key}`;
    const [lo, hi] = THRESHOLDS.ranges[key];
    if (value < lo || value > hi) return `${key}_out_of_range`;
  }
  return null;
}

/**
 * @param batch    { device_id, records: [...] } exactly as the unit sends it
 * @param deviceKey the key the unit holds
 * @param device   the stored device (keyHash, lastAcceptedTs) or undefined
 * @returns { ok, error?, accepted: [{ts (ms), seq, v, i, p, pf, f, kwh}], duplicates, rejected: [{index, reason}], lastAcceptedTs }
 */
export function processBatch({ batch, deviceKey, device, now }) {
  const none = { accepted: [], duplicates: 0, rejected: [], lastAcceptedTs: device?.lastAcceptedTs ?? null };
  if (!batch || typeof batch.device_id !== 'string' || !DEVICE_ID.test(batch.device_id)) return { ok: false, error: 'bad_device_id', ...none };
  if (!device || device.id !== batch.device_id || device.keyHash !== hashKey(batch.device_id, deviceKey ?? '')) {
    return { ok: false, error: 'unauthorised', ...none };
  }
  if (!Array.isArray(batch.records) || batch.records.length === 0) return { ok: false, error: 'no_records', ...none };
  if (batch.records.length > THRESHOLDS.live.maxBatch) return { ok: false, error: 'too_many_records', ...none };

  const watermark = device.lastAcceptedTs ?? -Infinity;
  const seen = new Set();
  const accepted = [];
  const rejected = [];
  let duplicates = 0;
  const parsed = batch.records.map((r, index) => ({ r, index, ts: typeof r?.ts === 'string' ? Date.parse(r.ts) : NaN }));
  parsed.sort((a, b) => (Number.isNaN(a.ts) ? 1 : a.ts) - (Number.isNaN(b.ts) ? 1 : b.ts));
  for (const { r, index, ts } of parsed) {
    const problem = checkRecord(r, now);
    if (problem) {
      rejected.push({ index, reason: problem });
      continue;
    }
    if (ts <= watermark || seen.has(ts)) {
      duplicates++;
      continue;
    }
    seen.add(ts);
    accepted.push({ ts, seq: r.seq, v: r.v, i: r.i, p: r.p, pf: r.pf, f: r.f, kwh: r.kwh });
  }
  const lastAcceptedTs = accepted.length ? accepted[accepted.length - 1].ts : device.lastAcceptedTs ?? null;
  return { ok: true, accepted, duplicates, rejected, lastAcceptedTs };
}

// Split a list of records into batches of at most maxBatch, in order.
export function toBatches(deviceId, records, maxBatch = THRESHOLDS.live.maxBatch) {
  const out = [];
  for (let i = 0; i < records.length; i += maxBatch) out.push({ device_id: deviceId, records: records.slice(i, i + maxBatch) });
  return out;
}
