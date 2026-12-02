// What the gear types into forms (PLAN.md Section 5.3 and Section 7). Screens take their fill values from here, so no screen
// imports seed data. Nothing here is shown anywhere except by the gear.
import { PASSWORD } from '../../sim/seed.js';
import { FREE_UNIT, UNIT_KEYS } from '../../sim/unitRegistry.js';

export const ACCOUNT_PASSWORD = PASSWORD;
// The new owner of the sign-up fill. The language is left as the person chose it.
export const NEW_OWNER = {
  name: 'Ramil Panaligan',
  email: 'ramil.panaligan@watttipid.ph',
  phone: '0917 555 1109',
  password: PASSWORD,
};

// The new owner's establishment of the setup fill (PLAN.md Section 5.3). Hours: Monday to Saturday.
export const NEW_ESTABLISHMENT = {
  name: 'Panaligan Laundry Shop',
  barangay: 'Tinga Labac',
  purok: '1',
  businessType: 'laundry',
  hours: { days: [1, 2, 3, 4, 5, 6], open: '07:00', close: '18:00' },
  tariff: '13.20',
  budget: '4500',
};
// What the pairing fills type (PLAN.md Section 5.5): the free unit with its key, a unit that is already paired (with its real key),
// and a free unit with a wrong key.
export const UNIT_FILLS = {
  free: { id: FREE_UNIT.id, key: FREE_UNIT.key },
  used: { id: 'WT-0004', key: UNIT_KEYS['WT-0004'] },
  wrongKey: { id: FREE_UNIT.id, key: 'K000-0000-0000' },
};

// The note the gear types into the feedback field of an alert (PLAN.md Section 7).
export const FEEDBACK_NOTE = 'I checked the shop and switched off what was left on.';

// What the gear types into the Settings forms (PLAN.md Section 7): the effective rate copied from the latest bill, and a special day
// (today, closed, so the expected band for the day changes at once).
export const BILL_RATE = '13.40';
export const SPECIAL_DAY_FILL = { kind: 'closed' };

// What the gear types into the admin's label sheet (PLAN.md Section 7): a staged event carries a known load in watts.
export const LABEL_FILL = { staged_event: { knownLoadW: '480', note: 'A known load was switched on for this check.' }, true_loss: {}, false_alarm: {} };
