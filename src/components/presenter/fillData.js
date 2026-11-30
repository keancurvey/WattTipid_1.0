// What the gear types into forms (PLAN.md Section 5.3 and Section 7). Screens take their fill values from here, so no screen
// imports seed data. Nothing here is shown anywhere except by the gear.
import { PASSWORD } from '../../sim/seed.js';

export const ACCOUNT_PASSWORD = PASSWORD;
// The new owner of the sign-up fill. The language is left as the person chose it.
export const NEW_OWNER = {
  name: 'Ramil Panaligan',
  email: 'ramil.panaligan@watttipid.ph',
  phone: '0917 555 1109',
  password: PASSWORD,
};
