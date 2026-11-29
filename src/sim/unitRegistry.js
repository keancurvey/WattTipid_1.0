// The units themselves (hardware side): which device IDs exist, with the key each one holds and its firmware.
// The cloud only ever stores the hash of a key (lib/hash.js). WT-0001 to WT-0008 are the paired pilot units;
// WT-0009 is the free unit used by the pairing wizard (PLAN.md Section 5.5).
import { sha256 } from '../lib/hash.js';

const keyFor = (id) => {
  const h = sha256(`unit-key:${id}`).toUpperCase();
  return `K${h.slice(0, 3)}-${h.slice(3, 7)}-${h.slice(7, 11)}`;
};

export const UNIT_IDS = Array.from({ length: 9 }, (_, i) => `WT-${String(i + 1).padStart(4, '0')}`);
export const FREE_UNIT = { id: 'WT-0009', key: 'K7M2-9QXD-4TPA' };

export const UNIT_KEYS = Object.fromEntries(UNIT_IDS.map((id) => [id, id === FREE_UNIT.id ? FREE_UNIT.key : keyFor(id)]));
export const UNIT_FIRMWARE = '1.0.3';
