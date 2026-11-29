import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processBatch, toBatches } from '../src/lib/ingest.js';
import { hashKey } from '../src/lib/hash.js';
import { UNIT_KEYS } from '../src/sim/unitRegistry.js';
import { createModel } from '../src/sim/loadModel.js';
import { buildSeed } from '../src/sim/seed.js';
import { NOW } from './helpers.js';

const seed = buildSeed(NOW);
const est = seed.establishments[0];
const model = createModel({ profile: seed.profiles['est-1'], hours: est.hours, dataStart: est.dataStart });
const aligned = NOW - (NOW % 5000);
const device = { id: 'WT-0001', keyHash: hashKey('WT-0001', UNIT_KEYS['WT-0001']), lastAcceptedTs: aligned - 60000 };
const batchOf = (n, from = aligned - 55000) => ({ device_id: 'WT-0001', records: model.records(from, from + (n - 1) * 5000) });
const send = (batch, extra = {}) => processBatch({ batch, deviceKey: UNIT_KEYS['WT-0001'], device, now: NOW, ...extra });

test('a valid batch is accepted and the last accepted timestamp is returned', () => {
  const batch = batchOf(10);
  const r = send(batch);
  assert.equal(r.ok, true);
  assert.equal(r.accepted.length, 10);
  assert.equal(r.lastAcceptedTs, Date.parse(batch.records[9].ts));
});

test('the device key is checked; unknown and mismatched devices are refused', () => {
  assert.equal(send(batchOf(2), { deviceKey: 'wrong' }).error, 'unauthorised');
  assert.equal(send({ ...batchOf(2), device_id: 'WT-0002' }).error, 'unauthorised');
  assert.equal(send({ ...batchOf(2), device_id: 'bad' }).error, 'bad_device_id');
});

test('at most 100 records a batch; empty batches are refused', () => {
  assert.equal(send(batchOf(101)).error, 'too_many_records');
  assert.equal(send(batchOf(100)).ok, true);
  assert.equal(send({ device_id: 'WT-0001', records: [] }).error, 'no_records');
});

test('records are range-checked one by one; bad ones are rejected, the rest accepted', () => {
  const batch = batchOf(5);
  batch.records[1] = { ...batch.records[1], v: 999 };
  batch.records[2] = { ...batch.records[2], pf: 'x' };
  batch.records[3] = { ...batch.records[3], ts: 'not a time' };
  const r = send(batch);
  assert.equal(r.accepted.length, 2);
  assert.deepEqual(r.rejected.map((x) => x.reason).sort(), ['bad_pf', 'bad_timestamp', 'v_out_of_range']);
});

test('duplicates are dropped and the same batch sent twice is idempotent on (device_id, ts)', () => {
  const batch = batchOf(10);
  const first = send(batch);
  const after = { ...device, lastAcceptedTs: first.lastAcceptedTs };
  const again = processBatch({ batch, deviceKey: UNIT_KEYS['WT-0001'], device: after, now: NOW });
  assert.equal(again.accepted.length, 0);
  assert.equal(again.duplicates, 10);
  assert.equal(again.lastAcceptedTs, first.lastAcceptedTs);
  const doubled = { device_id: 'WT-0001', records: [...batch.records, ...batch.records] };
  assert.equal(send(doubled).accepted.length, 10);
});

test('timestamps in the future are rejected', () => {
  const batch = batchOf(1);
  batch.records[0].ts = new Date(NOW + 3600000).toISOString();
  assert.equal(send(batch).rejected[0].reason, 'timestamp_in_future');
});

test('a long list of records is split into batches of at most 100, in order', () => {
  const records = model.records(aligned - 3600000, aligned);
  const batches = toBatches('WT-0001', records);
  assert.ok(batches.every((b) => b.records.length <= 100));
  assert.deepEqual(batches.flatMap((b) => b.records), records);
});
